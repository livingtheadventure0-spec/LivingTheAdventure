"""WebP copies of event photos: same width and height, far fewer bytes.

The original upload is never changed. A copy is saved next to it with the same
name and a .webp ending (poster/abc.png -> poster/abc.webp). The website shows
the copy and falls back to the original if it is missing.
"""

from __future__ import annotations

import logging
import time
from io import BytesIO
from urllib.parse import unquote, urlparse

logger = logging.getLogger(__name__)

# Folders whose photos get a WebP copy.
WEBP_FOLDERS = ("cover", "poster", "gallery_image")
# Already small or animated formats are left alone.
SKIP_ENDINGS = (".webp", ".gif")
WEBP_QUALITY = 90
# Only keep the copy when it really saves bytes.
MIN_SAVING = 0.20
CACHE_CONTROL = "public, max-age=31536000, immutable"
VIDEO_COPY_SUFFIX = "_m720.mp4"


def webp_key(key: str) -> str:
    """poster/abc.png -> poster/abc.webp"""
    return f"{key.rsplit('.', 1)[0]}.webp"


def wants_webp(key: str) -> bool:
    folder = key.split("/", 1)[0]
    return folder in WEBP_FOLDERS and not key.lower().endswith(SKIP_ENDINGS) and "." in key


def to_webp(original: bytes, method: int = 6) -> bytes | None:
    """The photo as WebP at its full size, or None if it would not be at least 20 % smaller."""
    from PIL import Image, ImageOps

    with Image.open(BytesIO(original)) as source:
        icc_profile = source.info.get("icc_profile")
        # Turn phone photos the right way up (the copy has no rotation tag).
        image = ImageOps.exif_transpose(source)
        has_alpha = image.mode in ("RGBA", "LA") or (image.mode == "P" and "transparency" in image.info)
        image = image.convert("RGBA" if has_alpha else "RGB")

        out = BytesIO()
        options = {"quality": WEBP_QUALITY, "method": method}
        if icc_profile:
            options["icc_profile"] = icc_profile
        image.save(out, "WEBP", **options)

    data = out.getvalue()
    if len(data) > len(original) * (1 - MIN_SAVING):
        return None
    return data


# Which WebP copies exist: one S3 listing per folder, kept for 10 minutes.
_LIST_TTL_SECONDS = 10 * 60
_known: dict = {"at": 0.0, "keys": set()}


def _plain_key(url: str | None) -> str | None:
    """The S3 key behind a stored (unsigned) bucket URL, or None for other links."""
    if not url:
        return None
    from upload.s3 import bucket

    parsed = urlparse(str(url).split("?", 1)[0])
    host = parsed.hostname or ""
    path = unquote(parsed.path.lstrip("/"))
    name = bucket()
    if host.startswith(f"{name}.s3."):
        return path or None
    if host.startswith("s3.") and path.startswith(f"{name}/"):
        return path[len(name) + 1:] or None
    return None


def known_webp_keys() -> set:
    now = time.time()
    if now - _known["at"] < _LIST_TTL_SECONDS:
        return _known["keys"]
    from upload.s3 import bucket, client

    from concurrent.futures import ThreadPoolExecutor

    s3, name = client(), bucket()

    def list_folder(prefix: str, ending: str) -> set:
        found = set()
        for page in s3.get_paginator("list_objects_v2").paginate(Bucket=name, Prefix=prefix):
            found.update(item["Key"] for item in page.get("Contents", []) if item["Key"].endswith(ending))
        return found

    # WebP photo copies, plus the small 720p promo video copies (scripts/make_mobile_media.py).
    jobs = [(f"{folder}/", ".webp") for folder in WEBP_FOLDERS] + [("promo_video/", VIDEO_COPY_SUFFIX)]
    keys: set = set()
    try:
        # The folders are listed at the same time instead of one after another.
        with ThreadPoolExecutor(max_workers=len(jobs)) as pool:
            for found in pool.map(lambda job: list_folder(*job), jobs):
                keys.update(found)
    except Exception as exc:  # noqa: BLE001 - no listing just means "use the originals"
        logger.warning("Could not list WebP copies: %s", exc)
        keys = _known["keys"]
    _known.update(at=now, keys=keys)
    return keys


def remember_webp(key: str) -> None:
    """A copy was just saved: use it without waiting for the next listing."""
    _known["keys"].add(key)


def webp_url(url: str | None) -> str | None:
    """Signed link to the WebP copy of this stored photo URL, or None if there is no copy."""
    key = _plain_key(url)
    if not key or not wants_webp(key):
        return None
    copy = webp_key(key)
    if copy not in known_webp_keys():
        return None
    from upload.s3 import private_media_url

    base = str(url).split("?", 1)[0]
    return private_media_url(f"{base.rsplit('.', 1)[0]}.webp")


def small_video_url(url: str | None) -> str | None:
    """Signed link to the light 720p copy of a promo video, or None if there is no copy."""
    key = _plain_key(url)
    if not key or not key.startswith("promo_video/") or "." not in key:
        return None
    if f"{key.rsplit('.', 1)[0]}{VIDEO_COPY_SUFFIX}" not in known_webp_keys():
        return None
    from upload.s3 import private_media_url

    base = str(url).split("?", 1)[0]
    return private_media_url(f"{base.rsplit('.', 1)[0]}{VIDEO_COPY_SUFFIX}")
