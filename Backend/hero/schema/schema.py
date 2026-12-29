from typing import List, Optional, Union
from uuid import UUID
from datetime import datetime
from pydantic import BaseModel, AnyUrl

from event.title_art import TitleArt


class HeroBase(BaseModel):
    title: Optional[str] = None
    rank: Optional[int] = None
    video_url: Optional[AnyUrl] = None
    thumbnail_image_url: Optional[AnyUrl] = None
    description: Optional[str] = None
    details: Optional[List[str]] = None
    genres: Optional[List[str]] = None
    status: Optional[str] = None
    hero_type: Optional[str] = None  # ✅ Added
    active: Optional[Union[str, bool]] = None


class HeroCreate(HeroBase):
    hero_id: Optional[UUID] = None
    event_id: UUID


class HeroOrder(BaseModel):
    ids: List[int]  # the banners of one page, in their new order


class HeroUpdate(BaseModel):
    event_id: Optional[UUID] = None
    title: Optional[str] = None
    rank: Optional[int] = None
    video_url: Optional[AnyUrl] = None
    thumbnail_image_url: Optional[AnyUrl] = None
    description: Optional[str] = None
    details: Optional[List[str]] = None
    genres: Optional[List[str]] = None
    status: Optional[str] = None
    hero_type: Optional[str] = None  # ✅ Added
    active: Optional[Union[str, bool]] = None


class HeroOut(HeroBase):
    id: int
    # Small copies made by scripts/make_mobile_media.py (None until they exist).
    video_mobile_url: Optional[str] = None
    thumbnail_small_url: Optional[str] = None
    # The trip's banner photo, when this banner uses one of the trip's own photos (upload/banner_photo.py).
    banner_url: Optional[str] = None
    # Link to, or address on this server of, the banner cropped and sized for phones.
    photo_phone_url: Optional[str] = None
    title_art: Optional[TitleArt] = None  # the event's name as a picture, chosen on the event
    hero_id: Optional[UUID] = None
    event_id: UUID
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True
