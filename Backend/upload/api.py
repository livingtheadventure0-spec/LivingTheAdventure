"""Authenticated upload endpoints for the S3-backed media library."""

import hashlib
import logging
import time
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from admin.service.access import require_area
from database.database import get_db
from upload.model import MediaAsset
from upload.s3 import bucket, client, media_cdn_url, private_media_url, public_url, read_url
from upload.webp import CACHE_CONTROL as WEBP_CACHE_CONTROL, _plain_key, known_webp_keys, remember_webp, to_webp, wants_webp, webp_key

logger = logging.getLogger(__name__)

# Photos up to this size also get a lighter WebP copy when uploaded.
WEBP_MAX_SOURCE_BYTES = 40 * 1024 * 1024


def save_webp_copy(key: str, original: bytes) -> None:
    """Save <name>.webp next to a newly uploaded photo. Never fails the upload."""
    try:
        copy = to_webp(original, method=4)  # quicker setting so the upload stays fast
        if copy is None:
            return
        new_key = webp_key(key)
        client().put_object(
            Bucket=bucket(), Key=new_key, Body=copy,
            ContentType="image/webp", CacheControl=WEBP_CACHE_CONTROL,
        )
        remember_webp(new_key)
    except Exception:  # noqa: BLE001 - the site simply uses the original
        logger.exception("Could not make a WebP copy of %s", key)


router = APIRouter(tags=["Media Upload"])

ALLOWED_FOLDERS = {
    "cover",
    "poster",
    "gallery_image",
    "promo_video",
    "hero",
    "document",
}
ALLOWED_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "video/mp4": ".mp4",
    "video/webm": ".webm",
    "application/pdf": ".pdf",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx",
}
MAX_BYTES = 100 * 1024 * 1024
PRESIGNED_URL_TTL_SECONDS = 900


def serialize_asset(asset: MediaAsset) -> dict:
    """Convert a database media record into the API response shape."""
    url = public_url(asset.s3_key)
    return {
        "id": asset.id,
        "name": asset.name,
        "tags": asset.tags.split(",") if asset.tags else [],
        "folder": asset.folder,
        "content_type": asset.content_type,
        "size_bytes": asset.size_bytes,
        "filename": asset.s3_key,
        # The bucket is private: the CloudFront address is the one the admin can preview.
        "url": private_media_url(url) if media_cdn_url() else url,
        "preview_url": read_url(asset.s3_key),
    }


def validate_media(folder: str, content_type: str, size_bytes: int) -> None:
    if folder not in ALLOWED_FOLDERS:
        raise HTTPException(status_code=400, detail="Invalid media category.")

    if content_type not in ALLOWED_TYPES:
        raise HTTPException(status_code=415, detail="Unsupported file type.")

    if not 0 < size_bytes <= MAX_BYTES:
        raise HTTPException(
            status_code=413,
            detail="Files must be smaller than 100 MB.",
        )

    if folder == "promo_video" and not content_type.startswith("video/"):
        raise HTTPException(
            status_code=400,
            detail="Choose an MP4 or WebM video.",
        )

    if folder == "document" and ALLOWED_TYPES[content_type] not in {".pdf", ".pptx"}:
        raise HTTPException(
            status_code=400,
            detail="Documents must be PDF or PowerPoint files.",
        )


def normalize_tags(tags: str) -> str:
    normalized = [tag.strip().lower() for tag in tags.split(",") if tag.strip()]
    if len(normalized) > 20 or any(len(tag) > 40 for tag in normalized):
        raise HTTPException(status_code=400, detail="Invalid media tags.")
    return ",".join(normalized)


@router.post("/upload/presign")
def create_upload_url(
    folder: str = Form(...),
    name: str = Form(...),
    content_type: str = Form(...),
    size_bytes: int = Form(...),
    tags: str = Form(""),
    admin_id: str = Depends(require_area("events", "heroes")),
):
    """Create a short-lived URL for a browser-to-S3 PUT request."""
    validate_media(folder, content_type, size_bytes)

    display_name = name.strip()
    if not display_name or len(display_name) > 255:
        raise HTTPException(
            status_code=400,
            detail="Media name is required and must be under 256 characters.",
        )

    key = f"{folder}/{uuid.uuid4().hex}{ALLOWED_TYPES[content_type]}"

    try:
        upload_url = client().generate_presigned_url(
            "put_object",
            Params={
                "Bucket": bucket(),
                "Key": key,
                "ContentType": content_type,
            },
            ExpiresIn=PRESIGNED_URL_TTL_SECONDS,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail="Could not prepare the S3 upload. Check AWS configuration.",
        ) from exc

    return {
        "success": True,
        "upload_url": upload_url,
        "key": key,
        "name": display_name,
        "tags": normalize_tags(tags),
        "folder": folder,
        "content_type": content_type,
        "size_bytes": size_bytes,
    }


@router.post("/upload/register")
def register_uploaded_asset(
    key: str = Form(...),
    name: str = Form(...),
    tags: str = Form(""),
    folder: str = Form(...),
    content_type: str = Form(...),
    size_bytes: int = Form(...),
    admin_id: str = Depends(require_area("events", "heroes")),
    db: Session = Depends(get_db),
):
    """Verify the uploaded object and persist its metadata in PostgreSQL."""
    validate_media(folder, content_type, size_bytes)

    if not key.startswith(f"{folder}/") or "/" in key[len(folder) + 1 :]:
        raise HTTPException(status_code=400, detail="Invalid S3 object key.")

    display_name = name.strip()
    if not display_name or len(display_name) > 255:
        raise HTTPException(status_code=400, detail="Invalid media name.")

    try:
        head = client().head_object(Bucket=bucket(), Key=key)
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail="S3 object not found. The upload may have failed.",
        ) from exc

    if (
        int(head.get("ContentLength", 0)) != size_bytes
        or head.get("ContentType") != content_type
    ):
        client().delete_object(Bucket=bucket(), Key=key)
        raise HTTPException(
            status_code=400,
            detail="Uploaded file metadata does not match the request.",
        )

    try:
        digest = hashlib.sha256()
        response = client().get_object(Bucket=bucket(), Key=key)
        # Keep the bytes of photos that will get a WebP copy (read once).
        keep_bytes = (
            content_type.startswith("image/") and wants_webp(key)
            and size_bytes <= WEBP_MAX_SOURCE_BYTES
        )
        photo_parts = []

        # HTTPResponse and botocore StreamingBody do not expose the same
        # chunking API. Read fixed-size chunks for compatibility and to avoid
        # loading the entire object into memory.
        with response["Body"] as body:
            while True:
                chunk = body.read(1024 * 1024)
                if not chunk:
                    break
                digest.update(chunk)
                if keep_bytes:
                    photo_parts.append(chunk)

        sha256 = digest.hexdigest()
    except Exception as exc:
        logger.exception(
            "S3 object hashing failed: bucket=%s key=%s",
            bucket(),
            key,
        )
        try:
            client().delete_object(Bucket=bucket(), Key=key)
        except Exception:
            logger.exception(
                "Failed to clean up unregistered S3 object: bucket=%s key=%s",
                bucket(),
                key,
            )
        raise HTTPException(
            status_code=502,
            detail="Could not verify the uploaded S3 object. Check backend logs.",
        ) from exc

    existing = db.query(MediaAsset).filter_by(sha256=sha256).first()
    if existing:
        client().delete_object(Bucket=bucket(), Key=key)
        return {"success": True, "reused": True, **serialize_asset(existing)}

    asset = MediaAsset(
        name=display_name,
        tags=normalize_tags(tags),
        folder=folder,
        content_type=content_type,
        sha256=sha256,
        s3_key=key,
        size_bytes=size_bytes,
    )

    try:
        db.add(asset)
        db.commit()
        db.refresh(asset)
    except Exception as exc:
        db.rollback()
        client().delete_object(Bucket=bucket(), Key=key)
        raise HTTPException(
            status_code=500,
            detail="Could not save media metadata.",
        ) from exc

    if keep_bytes:
        save_webp_copy(key, b"".join(photo_parts))

    return {"success": True, "reused": False, **serialize_asset(asset)}


@router.post("/upload/image")
async def upload_image(
    file: UploadFile = File(...),
    folder: str = Form(...),
    name: str = Form(""),
    tags: str = Form(""),
    admin_id: str = Depends(require_area("events", "heroes")),
    db: Session = Depends(get_db),
):
    """Compatibility endpoint for integrations that still send multipart files."""
    if folder not in ALLOWED_FOLDERS or file.content_type not in ALLOWED_TYPES:
        raise HTTPException(
            status_code=415,
            detail="Unsupported media category or file type.",
        )

    data = await file.read(MAX_BYTES + 1)
    if not data or len(data) > MAX_BYTES:
        raise HTTPException(
            status_code=413,
            detail="File must be non-empty and smaller than 100 MB.",
        )

    display_name = (name or Path(file.filename or "").stem).strip()
    if not display_name or len(display_name) > 255:
        raise HTTPException(status_code=400, detail="Invalid media name.")

    sha256 = hashlib.sha256(data).hexdigest()
    existing = db.query(MediaAsset).filter_by(sha256=sha256).first()
    if existing:
        return {"success": True, "reused": True, **serialize_asset(existing)}

    key = f"{folder}/{uuid.uuid4().hex}{ALLOWED_TYPES[file.content_type]}"
    try:
        client().put_object(
            Bucket=bucket(),
            Key=key,
            Body=data,
            ContentType=file.content_type,
        )
        asset = MediaAsset(
            name=display_name,
            tags=normalize_tags(tags),
            folder=folder,
            content_type=file.content_type,
            sha256=sha256,
            s3_key=key,
            size_bytes=len(data),
        )
        db.add(asset)
        db.commit()
        db.refresh(asset)
    except Exception as exc:
        db.rollback()
        try:
            client().delete_object(Bucket=bucket(), Key=key)
        except Exception:
            pass
        raise HTTPException(
            status_code=502,
            detail="Upload or media metadata save failed.",
        ) from exc

    return {"success": True, "reused": False, **serialize_asset(asset)}


# --- One-off: WebP copies for photos uploaded before copies were made -------

_CARD_PHOTO_FIELDS = ("cover_image_url", "poster_vertical_3_url", "poster_horizontal_1_url", "poster_horizontal_2_url")
# Stop starting new photos after this long, so each call stays well inside the server's time limit.
_BACKFILL_SECONDS = 8


def _photo_keys(db: Session) -> list:
    """Every event photo key: card photos first (they show on most pages), then galleries."""
    from event.model.model import Event

    events = db.query(Event).order_by(Event.id).all()
    keys, seen = [], set()
    for group in (
        [getattr(e, f) for e in events for f in _CARD_PHOTO_FIELDS],
        [url for e in events for url in (e.gallery_image_urls or [])],
    ):
        for url in group:
            key = _plain_key(url)
            if key and key not in seen and wants_webp(key):
                seen.add(key)
                keys.append(key)
    return keys


@router.post("/upload/webp-backfill")
def webp_backfill(
    start: int = 0,
    admin_id: str = Depends(require_area("events")),
    db: Session = Depends(get_db),
):
    """Make WebP copies of existing event photos, a few per call.

    Call again with start=next until done is true. Originals are never changed.
    """
    keys = _photo_keys(db)
    have = known_webp_keys()
    began = time.monotonic()
    results = []
    index = max(start, 0)
    while index < len(keys) and (not results or time.monotonic() - began < _BACKFILL_SECONDS):
        key = keys[index]
        index += 1
        if webp_key(key) in have:
            continue
        try:
            original = client().get_object(Bucket=bucket(), Key=key)["Body"].read()
            copy = to_webp(original, method=4)
            if copy is None:
                results.append({"key": key, "original_kb": len(original) // 1024, "skipped": "not 20% smaller"})
                continue
            client().put_object(
                Bucket=bucket(), Key=webp_key(key), Body=copy,
                ContentType="image/webp", CacheControl=WEBP_CACHE_CONTROL,
            )
            remember_webp(webp_key(key))
            results.append({"key": key, "original_kb": len(original) // 1024, "webp_kb": len(copy) // 1024})
        except Exception as exc:  # noqa: BLE001 - one bad photo should not stop the rest
            logger.exception("WebP backfill failed for %s", key)
            results.append({"key": key, "error": str(exc)[:200]})
    return {"total": len(keys), "next": index, "done": index >= len(keys), "results": results}
