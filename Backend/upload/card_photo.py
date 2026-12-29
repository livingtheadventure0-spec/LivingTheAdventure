"""Small copies of posters, covers and name pictures, for the event posters on the website.

A poster is shown 200-500 pixels wide, but the stored photo is 1600 or more and
600 KB or so. The small copy, about 100 KB, is made the first time it is asked
for and saved next to the original:
    poster/abc.png -> poster/abc_card.webp
From then on the photo CDN serves the saved copy. Originals are never changed.
"""
from __future__ import annotations

import hashlib
import logging
from io import BytesIO

from fastapi import HTTPException, Response

from upload.phone_photo import KEEP_FOREVER, MAX_BYTES, _save
from upload.s3 import bucket, client, key_from_url, private_media_url
from upload.webp import known_webp_keys

logger = logging.getLogger(__name__)

# The largest width and height: twice the size on the page, so it stays sharp on phones and Retina screens.
PHOTO_BOX = (960, 960)
NAME_BOX = (600, 400)
PHOTO_QUALITY = 78
NAME_QUALITY = 88

# The photos that get a small copy. "name" is the event's name as a picture (event/title_art.py).
CARD_FIELDS = {
    "tall": "poster_vertical_3_url",
    "wide": "poster_horizontal_1_url",
    "cover": "cover_image_url",
}


def card_key(key: str) -> str:
    """poster/abc.png -> poster/abc_card.webp"""
    return f"{key.rsplit('.', 1)[0]}_card.webp"


def card_photo_path(event_id: int, which: str, url: str | None) -> str | None:
    """The saved small copy's link, or until there is one the address on this server that
    makes it ("events/3/card/tall.webp?v=…"). None when the photo is not ours."""
    key = key_from_url(url)
    if not key or "." not in key:
        return None
    if card_key(key) in known_webp_keys():
        return private_media_url(f"{str(url).split('?', 1)[0].rsplit('.', 1)[0]}_card.webp")
    return f"events/{event_id}/card/{which}.webp?v={hashlib.sha256(key.encode()).hexdigest()[:10]}"


def make_card_photo(original: bytes, name: bool = False) -> bytes:
    from PIL import Image, ImageOps  # imported lazily: only this needs Pillow

    with Image.open(BytesIO(original)) as source:
        icc_profile = source.info.get("icc_profile")
        image = ImageOps.exif_transpose(source)
        see_through = image.mode in ("RGBA", "LA", "PA") or "transparency" in image.info
        image = image.convert("RGBA" if see_through else "RGB")
        image.thumbnail(NAME_BOX if name else PHOTO_BOX, Image.LANCZOS)  # never enlarges
        out = BytesIO()
        options = {"icc_profile": icc_profile} if icc_profile else {}
        image.save(out, format="WEBP", quality=NAME_QUALITY if name else PHOTO_QUALITY, method=4, **options)
        return out.getvalue()


def card_photo_response(url: str | None, name: bool = False) -> Response:
    key = key_from_url(url)
    if not key:
        raise HTTPException(status_code=404, detail="Photo not found", headers={"Cache-Control": "no-store"})
    try:
        obj = client().get_object(Bucket=bucket(), Key=key)
        try:
            if int(obj.get("ContentLength") or 0) > MAX_BYTES:
                raise ValueError("photo is too large")
            photo = make_card_photo(obj["Body"].read(), name)
        finally:
            obj["Body"].close()
    except Exception as exc:  # the website then shows the normal photo
        logger.warning("Could not make the small copy of %s: %s", key, exc)
        raise HTTPException(status_code=502, detail="Could not load the photo", headers={"Cache-Control": "no-store"}) from exc
    _save(card_key(key), photo)
    return Response(content=photo, media_type="image/webp", headers={
        "Cache-Control": KEEP_FOREVER, "X-Content-Type-Options": "nosniff"})
