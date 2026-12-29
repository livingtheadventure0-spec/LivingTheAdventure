"""The photo behind the title on a trip's page and on page banners.

Posters show the trip's vertical poster, or its first horizontal one. A banner
should not repeat that photo when the trip has another, so this looks at the
trip's photos themselves:
  wide (computers): a landscape photo that is not the horizontal poster
  tall (phones):    a portrait photo that is not the vertical poster
With no other photo, the banner shows the same one as the poster. The same
picture saved twice, or with a name printed on it, does not count as another.

The result is made the first time it is asked for and saved for the photo CDN.
Originals are never changed.
"""
from __future__ import annotations

import hashlib
import logging
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO

from fastapi import HTTPException, Response

from upload.phone_photo import KEEP_FOREVER, MAX_BYTES, SIZE as TALL_SIZE, _save
from upload.s3 import bucket, client, key_from_url, media_cdn_url
from upload.webp import known_webp_keys

logger = logging.getLogger(__name__)

FIELDS = ("cover_image_url", "poster_horizontal_1_url", "poster_horizontal_2_url", "poster_vertical_3_url")
SHAPES = ("wide", "tall")
WIDE_BOX = (1920, 1920)
QUALITY = {"wide": 80, "tall": 70}
# A smaller photo looks blurred behind a title: rather repeat the poster's photo.
MIN_WIDTH = {"wide": 700, "tall": 600}
# 1 is the same picture. Live trips: the same one saved twice 0.90 or more, different ones 0.74 or less.
SAME_PICTURE = 0.85


def _keys(trip) -> list[str | None]:
    return [key_from_url(getattr(trip, field)) for field in FIELDS]


def _saved_key(keys: list[str | None], shape: str) -> str:
    return f"poster/banner_{hashlib.sha256('|'.join(k or '' for k in keys).encode()).hexdigest()[:20]}_{shape}.webp"


def banner_photo_path(trip, shape: str) -> str | None:
    """The saved banner's link, or until there is one the address on this server that
    makes it ("events/3/banner/wide.webp?v=…"). None when the trip has no photo of ours."""
    keys = _keys(trip)
    if not any(keys):
        return None
    saved = _saved_key(keys, shape)
    if media_cdn_url() and saved in known_webp_keys():
        return f"{media_cdn_url()}/{saved}"
    return f"events/{trip.id}/banner/{shape}.webp?v={saved.split('_')[1][:10]}"


def is_trip_photo(trip, url: str | None) -> bool:
    """Is this one of the trip's own photos (and not one uploaded for a banner)?"""
    key = key_from_url(url)
    return bool(key) and key in _keys(trip)


class _Photo:
    """One stored photo: its size, and a tiny copy to compare it with others."""

    def __init__(self, data: bytes):
        from PIL import Image, ImageOps  # imported lazily: only this needs Pillow

        self.data = data
        with Image.open(BytesIO(data)) as source:
            source.draft("RGB", (256, 256))  # a JPEG is read small: much faster
            quarter_turn = source.getexif().get(0x0112) in (5, 6, 7, 8)
            small = ImageOps.exif_transpose(source).convert("RGB")
        with Image.open(BytesIO(data)) as source:
            self.width, self.height = source.size[::-1] if quarter_turn else source.size
        pixels = [value for pixel in small.resize((16, 16), Image.BOX).getdata() for value in pixel]
        middle = [sum(pixels[i::3]) / 256 for i in range(3)]
        self.tiny = [value - middle[i % 3] for i, value in enumerate(pixels)]

    def shape(self) -> str:
        ratio = self.width / self.height
        return "wide" if ratio > 1.1 else "tall" if ratio < 0.9 else "square"

    def same_picture(self, other: "_Photo") -> bool:
        size = (sum(v * v for v in self.tiny) * sum(v * v for v in other.tiny)) ** 0.5
        return not size or sum(a * b for a, b in zip(self.tiny, other.tiny)) / size > SAME_PICTURE


def choose(photos: list[_Photo | None], shape: str) -> _Photo | None:
    """`photos` in the order of FIELDS."""
    cover, wide_1, wide_2, tall = photos
    poster = tall if shape == "tall" else wide_1
    others = [cover, wide_2, wide_1]
    for photo in others:
        if (photo and photo is not poster and photo.shape() == shape and photo.width >= MIN_WIDTH[shape]
                and not (poster and photo.same_picture(poster))):
            return photo
    if shape == "wide":
        return wide_1 or cover or wide_2 or tall
    if tall and tall.width >= MIN_WIDTH["tall"]:
        return tall
    # A small tall poster, or none: the middle of the wide photo when that is sharper.
    wide = choose(photos, "wide")
    middle = min(wide.width, wide.height * TALL_SIZE[0] / TALL_SIZE[1]) if wide else 0
    return tall if tall and tall.width >= middle else wide


def make_banner(photo: _Photo, shape: str) -> bytes:
    from PIL import Image, ImageOps

    with Image.open(BytesIO(photo.data)) as source:
        icc_profile = source.info.get("icc_profile")
        image = ImageOps.exif_transpose(source).convert("RGB")
    if shape == "tall":
        scale = min(1.0, image.width / TALL_SIZE[0], image.height / TALL_SIZE[1])  # never enlarges
        image = ImageOps.fit(image, tuple(max(1, round(side * scale)) for side in TALL_SIZE), method=Image.LANCZOS)
    else:
        image.thumbnail(WIDE_BOX, Image.LANCZOS)
    out = BytesIO()
    options = {"icc_profile": icc_profile} if icc_profile else {}
    image.save(out, format="WEBP", quality=QUALITY[shape], method=4, **options)
    return out.getvalue()


def _load(key: str) -> _Photo | None:
    try:
        obj = client().get_object(Bucket=bucket(), Key=key)
        try:
            if int(obj.get("ContentLength") or 0) > MAX_BYTES:
                raise ValueError("photo is too large")
            return _Photo(obj["Body"].read())
        finally:
            obj["Body"].close()
    except Exception as exc:  # noqa: BLE001 - the trip's other photos still work
        logger.warning("Could not read %s for a banner: %s", key, exc)
        return None


def banner_photo_response(trip, shape: str) -> Response:
    keys = _keys(trip)
    different = list(dict.fromkeys(key for key in keys if key))
    if not different:
        raise HTTPException(status_code=404, detail="Photo not found", headers={"Cache-Control": "no-store"})
    with ThreadPoolExecutor(max_workers=len(different)) as pool:
        loaded = dict(zip(different, pool.map(_load, different)))
    try:
        photo = make_banner(choose([loaded.get(key) for key in keys], shape), shape)
    except Exception as exc:  # the website then shows the normal photo
        logger.warning("Could not make the %s banner of trip %s: %s", shape, trip.id, exc)
        raise HTTPException(status_code=502, detail="Could not load the photo", headers={"Cache-Control": "no-store"}) from exc
    if all(loaded.values()):
        _save(_saved_key(keys, shape), photo)
    # With a photo missing the choice may be wrong: do not keep it for long.
    return Response(content=photo, media_type="image/webp", headers={
        "Cache-Control": KEEP_FOREVER if all(loaded.values()) else "public, max-age=300", "X-Content-Type-Options": "nosniff"})
