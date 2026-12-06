from sqlalchemy import Column, DateTime, Integer, JSON, String, Text
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.sql import func

from database.database import Base


class TripReview(Base):
    """A traveller's stars, words and photos for a trip they went on.

    One per booking. New and edited reviews wait for the team (PENDING) and
    show on the trip page once APPROVED. HIDDEN = the team chose not to show it.
    """

    __tablename__ = "trip_reviews"

    id = Column(Integer, primary_key=True, index=True)
    booking_id = Column(PG_UUID(as_uuid=True), nullable=False, unique=True, index=True)
    user_id = Column(PG_UUID(as_uuid=True), nullable=False, index=True)
    event_id = Column(PG_UUID(as_uuid=True), nullable=False, index=True)
    schedule_id = Column(PG_UUID(as_uuid=True), nullable=True)

    rating = Column(Integer, nullable=False)
    text = Column(Text, nullable=True)
    photos = Column(JSON, nullable=True)  # [{"url": stored S3 URL, "webp": lighter copy or None}]
    display_name = Column(String, nullable=True)  # "Priya K." (no full surname on the website)
    trip_start = Column(String, nullable=True)  # the departure date, for "Travelled Dec 2026"

    status = Column(String, nullable=False, default="PENDING")  # PENDING | APPROVED | HIDDEN
    reply = Column(Text, nullable=True)  # the team's public answer
    replied_by = Column(String, nullable=True)
    reviewed_by = Column(String, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
