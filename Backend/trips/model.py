from sqlalchemy import Boolean, Column, DateTime, Integer, JSON, String, Text
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.sql import func

from database.database import Base


class TripSheet(Base):
    """What the team needs on departure day, one per event date (schedule)."""

    __tablename__ = "trip_sheets"

    id = Column(Integer, primary_key=True, index=True)
    schedule_id = Column(PG_UUID(as_uuid=True), unique=True, nullable=False, index=True)

    coordinator_name = Column(String, nullable=True)
    coordinator_phone = Column(String, nullable=True)
    second_coordinator_name = Column(String, nullable=True)
    second_coordinator_phone = Column(String, nullable=True)

    vehicle_details = Column(String, nullable=True)  # e.g. "Tempo Traveller MH-04 AB 1234"
    driver_name = Column(String, nullable=True)
    driver_phone = Column(String, nullable=True)

    reporting_minutes = Column(Integer, nullable=True)  # reach the pickup this many minutes early
    emergency_contact = Column(String, nullable=True)
    things_to_carry = Column(Text, nullable=True)
    instructions = Column(Text, nullable=True)

    # {pickup_uuid: "Meet near the ticket counter, gate 2"}
    pickup_notes = Column(JSON, nullable=True)
    # booking_ids already sent the pre-departure message
    notified_booking_ids = Column(JSON, nullable=True)
    # {booking_id: "2026-12-20T10:15:00"}: when the reminder email went out
    emailed_booking_ids = Column(JSON, nullable=True)

    updated_by = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class TripCoordinator(Base):
    """Saved coordinators, suggested when filling a trip's details. Added automatically
    the first time someone is saved as a coordinator; admins can remove them."""

    __tablename__ = "trip_coordinators"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    phone = Column(String, nullable=False)
    phone_key = Column(String, unique=True, nullable=False, index=True)  # digits only, last 10

    # Guides page (guides/api.py): the full team roster builds on this list.
    role = Column(String, nullable=True)  # e.g. "Trek leader", "Guide", "Coordinator"
    email = Column(String, nullable=True)
    certifications = Column(Text, nullable=True)  # e.g. "BMC (HMI), Wilderness first aid"
    emergency_contact = Column(String, nullable=True)
    notes = Column(Text, nullable=True)
    is_active = Column(Boolean, nullable=True, default=True)  # None counts as active
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    last_used_at = Column(DateTime(timezone=True), server_default=func.now())
