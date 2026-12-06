from sqlalchemy import JSON, Column, DateTime, String
from sqlalchemy.sql import func

from database.database import Base


class SiteSetting(Base):
    """Small switches the team changes in admin, one row per key
    (for example "part_payment" -> {"enabled": true, "advance_per_person": 1000, ...})."""

    __tablename__ = "site_settings"

    key = Column(String, primary_key=True)
    value = Column(JSON, nullable=True)
    updated_by = Column(String, nullable=True)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
