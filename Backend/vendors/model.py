from sqlalchemy import JSON, Boolean, Column, Date, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.sql import func

from database.database import Base


class Vendor(Base):
    """A business or driver the team works with on trips, or a travel partner who sells them."""

    __tablename__ = "vendors"
    __table_args__ = (UniqueConstraint("kind", "phone_key", name="uq_vendors_kind_phone"),)

    id = Column(Integer, primary_key=True, index=True)
    kind = Column(String, nullable=False, default="vendor")  # "vendor", "driver" or "b2b"
    name = Column(String, nullable=False)  # business name, or the driver's name
    contact_name = Column(String, nullable=True)  # who to talk to at the business
    phone = Column(String, nullable=False)
    phone_key = Column(String, nullable=False, index=True)  # digits only, last 10
    email = Column(String, nullable=True)
    service = Column(String, nullable=True)  # vendors: "Stay / hotel", "Food", …
    area = Column(String, nullable=True)  # town or area they work in
    vehicle_details = Column(String, nullable=True)  # drivers: "Tempo Traveller · MH-04 AB 1234"
    seats = Column(Integer, nullable=True)  # drivers: passenger seats
    # Travel partners: what they earn for each person they book.
    commission_type = Column(String, nullable=True)  # "percent" of the price, or "fixed" rupees
    commission_value = Column(Float, nullable=True)
    notes = Column(Text, nullable=True)
    is_active = Column(Boolean, nullable=False, default=True, server_default="true")
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class VendorEvent(Base):
    """Which events a vendor works on. One event can have many vendors."""

    __tablename__ = "vendor_events"

    vendor_id = Column(Integer, ForeignKey("vendors.id", ondelete="CASCADE"), primary_key=True)
    event_id = Column(PG_UUID(as_uuid=True), primary_key=True, index=True)


class PartnerDeal(Base):
    """One event's deal for ALL travel partners. Each partner still gets their own coupon
    (coupons.partner_deal_id points here). See vendors/deals.py."""

    __tablename__ = "partner_deals"

    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(PG_UUID(as_uuid=True), nullable=False, unique=True, index=True)
    # Same names and meaning as on a coupon.
    discount_type = Column(String, nullable=False)  # percentage | fixed (rupees per person)
    value = Column(Float, nullable=False)
    ends_on = Column(Date, nullable=False)
    part_advance = Column(Integer, nullable=True)
    part_due_days = Column(Integer, nullable=True)
    excluded_vendor_ids = Column(JSON, nullable=True)  # partners left out of this deal
    is_active = Column(Boolean, nullable=False, default=True, server_default="true")
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class PartnerMessage(Base):
    """One message in the chat between a travel partner and the team."""

    __tablename__ = "partner_messages"

    id = Column(Integer, primary_key=True, index=True)
    vendor_id = Column(Integer, ForeignKey("vendors.id", ondelete="CASCADE"), nullable=False, index=True)
    from_partner = Column(Boolean, nullable=False)
    admin_name = Column(String, nullable=True)  # who on the team wrote it (only the team sees this)
    body = Column(Text, nullable=False)
    booking_id = Column(PG_UUID(as_uuid=True), nullable=True)  # "About booking #…"
    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)
    read_at = Column(DateTime(timezone=True), nullable=True)  # when the other side opened it
