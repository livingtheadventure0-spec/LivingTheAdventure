from sqlalchemy import Column, DateTime, Integer, String, Text
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.sql import func

from database.database import Base


class CustomerNote(Base):
    """A private note the team keeps about a customer (allergies, likes, issues).

    Kept apart from the users table on purpose: the website returns the user
    row to the customer, and this note must never reach them.
    """

    __tablename__ = "customer_notes"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(PG_UUID(as_uuid=True), nullable=False, unique=True, index=True)
    note = Column(Text, nullable=True)
    updated_by = Column(String, nullable=True)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
