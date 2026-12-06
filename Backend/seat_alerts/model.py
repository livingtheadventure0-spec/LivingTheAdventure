from sqlalchemy import Column, DateTime, Integer, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.sql import func

from database.database import Base


class SeatAlert(Base):
    """A customer waiting for a seat on a full trip date.

    One per customer per date. When the team opens seats again (or presses
    "Email them now" in admin), everyone still waiting gets one email and
    notified_at is set. Turning the alert off sets cancelled_at.
    """

    __tablename__ = "seat_alerts"
    __table_args__ = (UniqueConstraint("user_id", "schedule_id", name="uq_seat_alert_user_schedule"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(PG_UUID(as_uuid=True), nullable=False, index=True)
    schedule_id = Column(PG_UUID(as_uuid=True), nullable=False, index=True)
    event_id = Column(PG_UUID(as_uuid=True), nullable=False, index=True)

    email = Column(String, nullable=False)
    people = Column(Integer, nullable=False, default=1)

    notified_at = Column(DateTime(timezone=True), nullable=True)
    cancelled_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
