from sqlalchemy.orm import Session, object_session
from sqlalchemy import func
from uuid import uuid4
from typing import List, Optional
from fastapi import HTTPException, status

from hero.model.model import Hero
from hero.schema.schema import HeroCreate, HeroOut, HeroUpdate
import logging
import time

from event.title_art import title_art_out
from event.model.model import Event
from upload.banner_photo import banner_photo_path, is_trip_photo
from upload.phone_photo import phone_photo_path
from upload.s3 import bucket, client, key_from_url, private_media_url

def get_heroes(db: Session, skip: int = 0, limit: int = 100) -> List[Hero]:
    return db.query(Hero).offset(skip).limit(limit).all()

def get_hero_by_id(db: Session, hero_id: int) -> Optional[Hero]:
    return db.query(Hero).filter(Hero.id == hero_id).first()

def get_hero_by_uuid(db: Session, hero_uuid):
    return db.query(Hero).filter(Hero.hero_id == hero_uuid).first()

def create_hero(db: Session, hero_in: HeroCreate) -> Hero:
    # FIX: Check if a hero with the provided UUID already exists
    if hero_in.hero_id:
        existing_hero = get_hero_by_uuid(db, hero_in.hero_id)
        if existing_hero:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Hero with hero_id '{hero_in.hero_id}' already exists."
            )

    hero_data = hero_in.model_dump(exclude_unset=True)

    # Convert AnyUrl to str
    if "video_url" in hero_data and hero_data["video_url"] is not None:
        hero_data["video_url"] = str(hero_data["video_url"])
    if "thumbnail_image_url" in hero_data and hero_data["thumbnail_image_url"] is not None:
        hero_data["thumbnail_image_url"] = str(hero_data["thumbnail_image_url"])

    # Convert 'active' from boolean to string if necessary
    if "active" in hero_data and isinstance(hero_data["active"], bool):
        hero_data["active"] = str(hero_data["active"])

    # ensure hero_id exists if not provided
    if not hero_data.get("hero_id"):
        hero_data["hero_id"] = uuid4()

    db_obj = Hero(**hero_data)
    db.add(db_obj)
    db.commit()
    db.refresh(db_obj)
    return db_obj

def update_hero(db: Session, db_obj: Hero, hero_in: HeroUpdate) -> Hero:
    update_data = hero_in.model_dump(exclude_unset=True)
    if update_data.get("event_id") is None:  # a banner always belongs to an event
        update_data.pop("event_id", None)

    # Handle URL conversion for updates as well
    if "video_url" in update_data and update_data["video_url"] is not None:
        update_data["video_url"] = str(update_data["video_url"])
    if "thumbnail_image_url" in update_data and update_data["thumbnail_image_url"] is not None:
        update_data["thumbnail_image_url"] = str(update_data["thumbnail_image_url"])
        
    # Convert 'active' from boolean to string if necessary
    if "active" in update_data and isinstance(update_data["active"], bool):
        update_data["active"] = str(update_data["active"])

    for field, value in update_data.items():
        setattr(db_obj, field, value)

    db.add(db_obj)
    db.commit()
    db.refresh(db_obj)
    return db_obj

def order_heroes(db: Session, ids: List[int]) -> None:
    """Rank 1, 2, 3… in this order. Banners deleted meanwhile are skipped."""
    heroes = {hero.id: hero for hero in db.query(Hero).filter(Hero.id.in_(ids)).all()}
    for rank, hero_id in enumerate((i for i in dict.fromkeys(ids) if i in heroes), start=1):
        heroes[hero_id].rank = rank
    db.commit()


def delete_hero(db: Session, db_obj: Hero):
    db.delete(db_obj)
    db.commit()
    return

def get_heroes_by_type(db: Session, hero_type: str) -> List[Hero]:
    """Return active heroes matching a type, case-insensitively.

    The admin form may save values such as "Home", while the public
    frontend requests the same category as "home". The active field is
    stored as text, so accept common enabled values consistently.
    """
    normalized_type = hero_type.strip()

    if not normalized_type:
        return []

    return (
        db.query(Hero)
        .filter(
            Hero.hero_type.ilike(normalized_type),
            func.lower(func.trim(Hero.active)).in_(("true", "active", "1", "yes")),
        )
        .order_by(Hero.rank.asc().nullslast(), Hero.id.asc())
        .all()
    )


# Phone-friendly copies sit next to the originals in S3 (same name + suffix).
# They are made by scripts/make_mobile_media.py; the originals are never changed.
MOBILE_VIDEO_SUFFIX = "_m720.mp4"
SMALL_POSTER_SUFFIX = "_small.jpg"
_EXISTS_TTL_SECONDS = 30 * 60
_exists_cache: dict = {}
logger = logging.getLogger(__name__)


def variant_url(url: Optional[str], suffix: str) -> Optional[str]:
    """https://.../promo_video/abc.mp4 -> https://.../promo_video/abc_m720.mp4"""
    if not url:
        return None
    base = str(url).split("?", 1)[0]
    stem, dot, _ = base.rpartition(".")
    return f"{stem}{suffix}" if dot else None


def _s3_key(url: str) -> Optional[str]:
    return key_from_url(url)


def _exists_in_s3(url: Optional[str]) -> bool:
    """True if the S3 object behind this URL exists (cached for 30 minutes)."""
    if not url:
        return False
    now = time.time()
    cached = _exists_cache.get(url)
    if cached and now - cached[0] < _EXISTS_TTL_SECONDS:
        return cached[1]
    exists = False
    try:
        key = _s3_key(url)
        if key:
            client().head_object(Bucket=bucket(), Key=key)
            exists = True
    except Exception as exc:  # noqa: BLE001 - a missing copy just means "use the original"
        if "404" not in str(exc) and "Not Found" not in str(exc):
            logger.warning("Could not check %s: %s", url, exc)
    _exists_cache[url] = (now, exists)
    return exists


def serialize_hero_media(hero: Hero) -> dict:
    """Serialize a hero with short-lived URLs for private S3 media."""
    data = HeroOut.from_orm(hero).dict()

    mobile_video = variant_url(hero.video_url, MOBILE_VIDEO_SUFFIX)
    small_poster = variant_url(hero.thumbnail_image_url, SMALL_POSTER_SUFFIX)
    data["video_mobile_url"] = private_media_url(mobile_video) if _exists_in_s3(mobile_video) else None
    data["thumbnail_small_url"] = private_media_url(small_poster) if _exists_in_s3(small_poster) else None

    data["title_art"] = title_art_out(object_session(hero), hero.event_id)

    # The banner sized for phones; made on request and kept by the CDN.
    data["photo_phone_url"] = phone_photo_path(f"heroes/{hero.id}", hero.thumbnail_image_url)
    # A banner with one of the trip's own photos shows the one the trip's posters do not; a photo uploaded for the banner stays.
    trip = object_session(hero).query(Event).filter(Event.event_id == hero.event_id).first() if hero.event_id else None
    if trip and trip.status == "published" and is_trip_photo(trip, hero.thumbnail_image_url):
        data["banner_url"] = banner_photo_path(trip, "wide")
        data["photo_phone_url"] = banner_photo_path(trip, "tall")

    for field in ("video_url", "thumbnail_image_url"):
        data[field] = private_media_url(data.get(field))

    return data
