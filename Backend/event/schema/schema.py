from datetime import datetime
from typing import Dict, List, Optional
from uuid import UUID

from pydantic import AnyUrl, BaseModel, ConfigDict, field_validator

from event.title_art import TitleArt


ACTIVITY_TYPES = ("water", "land", "air")


def _clean_activity_types(value):
    """Keep only known activity groups, lower-cased, without duplicates."""
    if value is None:
        return None
    if isinstance(value, str):
        value = [value]
    cleaned = []
    for item in value:
        key = str(item or "").strip().lower()
        if key not in ACTIVITY_TYPES:
            raise ValueError(f"activity_types must be any of: {', '.join(ACTIVITY_TYPES)}")
        if key not in cleaned:
            cleaned.append(key)
    return cleaned


def _clean_filter_tags(value):
    """Ids of website sub-filters (see event_filters); short strings, no duplicates."""
    if value is None:
        return None
    if isinstance(value, str):
        value = [value]
    cleaned = []
    for item in value:
        key = str(item or "").strip()
        if not key or len(key) > 40:
            continue
        if key not in cleaned:
            cleaned.append(key)
    return cleaned[:50]


class EventBase(BaseModel):
    title: str
    event_type: str
    adventure_activity_category: Optional[str] = None
    activity_types: Optional[List[str]] = None
    filter_tags: Optional[List[str]] = None
    adventure_difficulty_level: Optional[str] = None
    trek_difficulty_level: Optional[str] = None
    peak_difficulty_level: Optional[str] = None
    peak_group_type: Optional[str] = None

    age_requirement: Optional[int] = None
    fitness_requirement: Optional[str] = None
    location: Optional[str] = None

    duration_days: Optional[int] = None
    duration_nights: Optional[int] = None

    short_description: Optional[str] = None
    itinerary: Optional[str] = None
    highlights: Optional[List[str]] = None

    cover_image_url: Optional[AnyUrl] = None
    poster_horizontal_1_url: Optional[AnyUrl] = None
    poster_horizontal_2_url: Optional[AnyUrl] = None
    poster_vertical_3_url: Optional[AnyUrl] = None
    title_art: Optional[TitleArt] = None  # the name as a picture
    gallery_image_urls: Optional[List[AnyUrl]] = None
    promo_video_url: Optional[AnyUrl] = None

    max_participants_allowed: Optional[int] = None
    included_services: Optional[List[str]] = None
    excluded_services: Optional[List[str]] = None

    safety_guidelines_text: Optional[str] = None
    cancellation_policy_text: Optional[str] = None
    things_to_carry_text: Optional[str] = None
    general_note: Optional[str] = None

    seo_tags: Optional[List[str]] = None
    seo_title: Optional[str] = None
    seo_description: Optional[str] = None

    status: Optional[str] = None
    state: Optional[str] = None
    label: Optional[str] = None

    @field_validator("activity_types", mode="before")
    @classmethod
    def validate_activity_types(cls, value):
        return _clean_activity_types(value)

    @field_validator("filter_tags", mode="before")
    @classmethod
    def validate_filter_tags(cls, value):
        return _clean_filter_tags(value)


class EventCreate(EventBase):
    pass


class EventUpdate(BaseModel):
    title: Optional[str] = None
    event_type: Optional[str] = None
    adventure_activity_category: Optional[str] = None
    activity_types: Optional[List[str]] = None
    filter_tags: Optional[List[str]] = None
    adventure_difficulty_level: Optional[str] = None
    trek_difficulty_level: Optional[str] = None
    peak_difficulty_level: Optional[str] = None
    peak_group_type: Optional[str] = None
    age_requirement: Optional[int] = None
    fitness_requirement: Optional[str] = None
    location: Optional[str] = None
    duration_days: Optional[int] = None
    duration_nights: Optional[int] = None
    short_description: Optional[str] = None
    itinerary: Optional[str] = None
    highlights: Optional[List[str]] = None
    cover_image_url: Optional[AnyUrl] = None
    poster_horizontal_1_url: Optional[AnyUrl] = None
    poster_horizontal_2_url: Optional[AnyUrl] = None
    poster_vertical_3_url: Optional[AnyUrl] = None
    title_art: Optional[TitleArt] = None  # the name as a picture
    gallery_image_urls: Optional[List[AnyUrl]] = None
    promo_video_url: Optional[AnyUrl] = None
    max_participants_allowed: Optional[int] = None
    included_services: Optional[List[str]] = None
    excluded_services: Optional[List[str]] = None
    safety_guidelines_text: Optional[str] = None
    cancellation_policy_text: Optional[str] = None
    things_to_carry_text: Optional[str] = None
    general_note: Optional[str] = None
    seo_tags: Optional[List[str]] = None
    seo_title: Optional[str] = None
    seo_description: Optional[str] = None
    status: Optional[str] = None
    state: Optional[str] = None
    label: Optional[str] = None

    @field_validator("activity_types", mode="before")
    @classmethod
    def validate_activity_types(cls, value):
        return _clean_activity_types(value)

    @field_validator("filter_tags", mode="before")
    @classmethod
    def validate_filter_tags(cls, value):
        return _clean_filter_tags(value)


class EventOut(EventBase):
    id: int
    event_id: Optional[UUID] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    status: Optional[str] = None
    state: Optional[str] = None
    label: Optional[str] = None
    # Lighter WebP copies of the photos (same size). Field name -> link, and a
    # list lined up with gallery_image_urls (null where a photo has no copy).
    webp_urls: Optional[Dict[str, str]] = None
    gallery_webp_urls: Optional[List[Optional[str]]] = None
    # Light 720p copy of the promo video (2-5 MB), when one has been made.
    promo_video_small_url: Optional[str] = None
    # Link to, or address on this server of, the photo behind the title (upload/banner_photo.py): wide, and tall for phones.
    banner_url: Optional[str] = None
    photo_phone_url: Optional[str] = None
    # The same for small copies of the posters, cover and name picture: field name -> link.
    card_urls: Optional[Dict[str, str]] = None

    model_config = ConfigDict(from_attributes=True)
