from sqlalchemy import Column, Date, DateTime, String, Text
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.sql import func

from database.database import Base


class TripOutcome(Base):
    """What the team said about a trip date.

    CANCELLED: we cancelled it, and why. HAPPENED: only for dates that were
    deleted, because the day is lost with them. Every other date needs no row:
    once its end time passes without being cancelled, the trip happened.
    """

    __tablename__ = "trip_outcomes"

    schedule_id = Column(PG_UUID(as_uuid=True), primary_key=True)
    outcome = Column(String, nullable=False)     # CANCELLED | HAPPENED
    reason = Column(Text, nullable=True)         # why we cancelled
    trip_day = Column(Date, nullable=True)       # typed by the admin when the date was deleted
    decided_by = Column(String, nullable=True)
    decided_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
