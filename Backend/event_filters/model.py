from sqlalchemy import Boolean, Column, DateTime, Integer, JSON, String
from sqlalchemy.sql import func

from database.database import Base


class EventFilter(Base):
    """A filter shown on one website page (e.g. Tours -> "Trip type"), with its
    sub-filters in `options` as [{"id": "k3x9q2", "label": "Weekend trip"}]."""

    __tablename__ = "event_filters"

    id = Column(Integer, primary_key=True, index=True)
    event_type = Column(String, nullable=False, index=True)  # trek | trip | adventure | peak | special_event | a website tab's key
    name = Column(String, nullable=False)
    position = Column(Integer, nullable=False, default=0)
    visible = Column(Boolean, nullable=False, default=True)
    # Sub-filters also match events with an upcoming pickup in a city of the same name.
    match_pickup_city = Column(Boolean, nullable=False, default=False)
    options = Column(JSON, nullable=False, default=list)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
