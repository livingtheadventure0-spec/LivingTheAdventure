"""Event data access and persistence helpers."""

from uuid import uuid4

from sqlalchemy import func, or_
from sqlalchemy.orm import Session, object_session

from event.model.model import Event
from favourite.model.model import Favourite
from schedule.model.model import EventSchedule
from event.schema.schema import EventCreate, EventOut, EventUpdate
from event.general_note import general_note_out, save_general_note
from event.title_art import save_title_art, title_art_out
from upload.s3 import private_media_url
from upload.card_photo import CARD_FIELDS, card_photo_path
from upload.banner_photo import banner_photo_path
from upload.webp import small_video_url, webp_url


_EVENT_URL_FIELDS = (
    "cover_image_url",
    "poster_horizontal_1_url",
    "poster_horizontal_2_url",
    "poster_vertical_3_url",
    "promo_video_url",
)


def _normalize_event_urls(data: dict) -> dict:
    """Convert Pydantic URL objects to strings without flattening URL lists."""
    for field in _EVENT_URL_FIELDS:
        if data.get(field) is not None:
            data[field] = str(data[field])

    gallery_urls = data.get("gallery_image_urls")
    if gallery_urls is not None:
        data["gallery_image_urls"] = [str(url) for url in gallery_urls]

    return data


def get_events(db: Session, skip: int = 0, limit: int = 100):
    return (
        db.query(Event)
        .filter(Event.status == "published")
        .offset(skip)
        .limit(limit)
        .all()
    )


def get_all_events_for_admin(db: Session, skip: int = 0, limit: int = 500):
    """Every event, whatever its status (published, draft, archived). Admin only."""
    return (
        db.query(Event)
        .order_by(Event.created_at.desc().nullslast(), Event.id.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )


def get_event_by_uuid_for_admin(db: Session, event_uuid):
    """One event by its UUID, including drafts and archived ones. Admin only."""
    return db.query(Event).filter(Event.event_id == event_uuid).first()


def search_events(db: Session, query: str, limit: int = 12):
    """Search published events by title, SEO metadata/tags and useful event details."""
    term = query.strip()
    if not term:
        return []

    pattern = f"%{term}%"
    searchable_fields = [
        Event.title.ilike(pattern),
        Event.seo_title.ilike(pattern),
        Event.seo_description.ilike(pattern),
        Event.short_description.ilike(pattern),
        Event.location.ilike(pattern),
        Event.event_type.ilike(pattern),
        Event.adventure_activity_category.ilike(pattern),
        Event.adventure_difficulty_level.ilike(pattern),
        Event.trek_difficulty_level.ilike(pattern),
        Event.peak_difficulty_level.ilike(pattern),
        Event.peak_group_type.ilike(pattern),
        func.array_to_string(Event.seo_tags, " ").ilike(pattern),
        func.array_to_string(Event.highlights, " ").ilike(pattern),
    ]

    return (
        db.query(Event)
        .filter(Event.status == "published", or_(*searchable_fields))
        .order_by(Event.updated_at.desc().nullslast(), Event.created_at.desc().nullslast(), Event.title.asc())
        .limit(limit)
        .all()
    )


def get_event_by_id(db: Session, event_id: int):
    return db.query(Event).filter(Event.id == event_id).first()


def get_event_by_uuid(db: Session, event_uuid):
    return (
        db.query(Event)
        .filter(Event.event_id == event_uuid, Event.status == "published")
        .first()
    )


def create_event(db: Session, event_in: EventCreate):
    event_data = _normalize_event_urls(event_in.model_dump(exclude_unset=True))

    if not event_data.get("event_id"):
        event_data["event_id"] = uuid4()

    title_art = event_data.pop("title_art", None)
    general_note = event_data.pop("general_note", None)
    db_obj = Event(**event_data)
    if title_art:
        save_title_art(db, db_obj, title_art)
    if general_note:
        save_general_note(db, db_obj, general_note)
    db.add(db_obj)
    db.commit()
    db.refresh(db_obj)
    return db_obj


def update_event(db: Session, db_obj: Event, event_in: EventUpdate):
    update_data = _normalize_event_urls(event_in.model_dump(exclude_unset=True))

    if "title_art" in update_data:
        save_title_art(db, db_obj, update_data.pop("title_art"))
    if "general_note" in update_data:
        save_general_note(db, db_obj, update_data.pop("general_note"))
    for field, value in update_data.items():
        if hasattr(db_obj, field):
            setattr(db_obj, field, value)

    db.add(db_obj)
    db.commit()
    db.refresh(db_obj)
    return db_obj


def delete_event(db: Session, db_obj: Event):
    # Clear every user's saved favourite for this event and remove its
    # schedules in the same transaction before deleting the event itself.
    # Deleting a schedule on its own does not affect favourites or its parent event.
    db.query(Favourite).filter(
        Favourite.event_id == db_obj.event_id
    ).delete(synchronize_session=False)
    db.query(EventSchedule).filter(
        EventSchedule.event_id == db_obj.event_id
    ).delete(synchronize_session=False)
    db.delete(db_obj)
    db.commit()


def get_events_by_type(db: Session, event_type: str):
    return (
        db.query(Event)
        .filter(Event.event_type == event_type, Event.status == "published")
        .all()
    )



_EVENT_MEDIA_FIELDS = (
    "cover_image_url",
    "poster_horizontal_1_url",
    "poster_horizontal_2_url",
    "poster_vertical_3_url",
    "promo_video_url",
)


def serialize_event_media(event: Event) -> dict:
    """Serialize an event with short-lived URLs for private S3 media."""
    data = EventOut.model_validate(event).model_dump()

    # Lighter WebP copies (same size), worked out from the stored, unsigned URLs.
    webp_urls = {}
    for field in _EVENT_MEDIA_FIELDS:
        copy = webp_url(data.get(field))
        if copy:
            webp_urls[field] = copy
    data["webp_urls"] = webp_urls
    data["gallery_webp_urls"] = [webp_url(url) for url in (data.get("gallery_image_urls") or [])]
    data["promo_video_small_url"] = small_video_url(data.get("promo_video_url"))

    data["general_note"] = general_note_out(object_session(event), event.event_id)
    data["title_art"] = title_art_out(object_session(event), event.event_id)

    # The photo behind the title, not the poster's when there is another; made on request and kept by the CDN.
    data["banner_url"] = banner_photo_path(event, "wide")
    data["photo_phone_url"] = banner_photo_path(event, "tall")
    # Small copies for the posters on the website; also made on request.
    small = {field: card_photo_path(event.id, which, data.get(field)) for which, field in CARD_FIELDS.items()}
    small["title_art"] = card_photo_path(event.id, "name", (data["title_art"] or {}).get("url"))
    data["card_urls"] = {field: link for field, link in small.items() if link}

    for field in _EVENT_MEDIA_FIELDS:
        data[field] = private_media_url(data.get(field))

    gallery_urls = data.get("gallery_image_urls")
    if gallery_urls:
        data["gallery_image_urls"] = [
            private_media_url(url) for url in gallery_urls
        ]

    return data
