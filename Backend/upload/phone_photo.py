"""Main photos cropped and sized for phones.

The big photo at the top of a page decides how fast the page feels, and how
Google scores it on phones. Stored photos are 300-700 KB and wide, while a phone
shows only the middle of them. This makes that middle part, about 100 KB, the
first time it is asked for and saves it next to the original:
    cover/abc.jpg -> cover/abc_phone.webp
From then on the photo CDN serves the saved copy. Originals are never changed.
"""
from __future__ import annotations

import hashlib
import logging
from io import BytesIO

from fastapi import HTTPException, Response

from upload.s3 import bucket, client, key_from_url, private_media_url
from upload.webp import CACHE_CONTROL, known_webp_keys, remember_webp

logger = logging.getLogger(__name__)

# Taller than it is wide, like the photo area on a phone. The website centres the
# photo in that area, so the parts cut off here were never visible there.
SIZE = (800, 1000)
QUALITY = 64
MAX_BYTES = 25 * 1024 * 1024
KEEP_FOREVER = "public, max-age=31536000, s-maxage=31536000, immutable"


def phone_key(key: str) -> str:
    """cover/abc.jpg -> cover/abc_phone.webp"""
    return f"{key.rsplit('.', 1)[0]}_phone.webp"


def phone_photo_path(page: str, url: str | None) -> str | None:
    """Where a phone gets this photo: the saved copy's link, or until there is one the address
    on this server that makes it ("heroes/3/phone.webp?v=…"). None when the photo is not ours."""
    key = key_from_url(url)
    if not key:
        return None
    if phone_key(key) in known_webp_keys():
        return private_media_url(f"{str(url).split('?', 1)[0].rsplit('.', 1)[0]}_phone.webp")
    return f"{page}/phone.webp?v={hashlib.sha256(key.encode()).hexdigest()[:10]}"


def make_phone_photo(original: bytes) -> bytes:
    from PIL import Image, ImageOps  # imported lazily: only this needs Pillow

    with Image.open(BytesIO(original)) as source:
        image = ImageOps.exif_transpose(source)
        if image.mode not in ("RGB", "L"):
            rgba = image.convert("RGBA")
            image = Image.new("RGB", rgba.size, (0, 0, 0))
            image.paste(rgba, mask=rgba.split()[-1])
        image = image.convert("RGB")
        # Crop to the phone shape, but never enlarge a small photo.
        scale = min(1.0, image.width / SIZE[0], image.height / SIZE[1])
        size = (max(1, round(SIZE[0] * scale)), max(1, round(SIZE[1] * scale)))
        image = ImageOps.fit(image, size, method=Image.LANCZOS)
        out = BytesIO()
        image.save(out, format="WEBP", quality=QUALITY, method=4)
        return out.getvalue()


def _save(key: str, photo: bytes) -> None:
    """Keep the copy for next time. A failure only means it is made again."""
    try:
        client().put_object(Bucket=bucket(), Key=key, Body=photo, ContentType="image/webp", CacheControl=CACHE_CONTROL)
        remember_webp(key)
    except Exception as exc:  # noqa: BLE001
        logger.warning("Could not save %s: %s", key, exc)


def phone_photo_response(url: str | None) -> Response:
    key = key_from_url(url)
    if not key:
        raise HTTPException(status_code=404, detail="Photo not found", headers={"Cache-Control": "no-store"})
    try:
        obj = client().get_object(Bucket=bucket(), Key=key)
        try:
            if int(obj.get("ContentLength") or 0) > MAX_BYTES:
                raise ValueError("photo is too large")
            photo = make_phone_photo(obj["Body"].read())
        finally:
            obj["Body"].close()
    except Exception as exc:  # the website then shows the normal photo
        logger.warning("Could not make the phone photo for %s: %s", key, exc)
        raise HTTPException(status_code=502, detail="Could not load the photo", headers={"Cache-Control": "no-store"}) from exc
    _save(phone_key(key), photo)
    return Response(content=photo, media_type="image/webp", headers={
        "Cache-Control": KEEP_FOREVER, "X-Content-Type-Options": "nosniff"})
