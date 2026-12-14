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
    # Vendors: where the team pays them (Vendor trips). Never written to the action log.
    upi_id = Column(String, nullable=True)
    bank_holder = Column(String, nullable=True)
    bank_account = Column(String, nullable=True)
    bank_ifsc = Column(String, nullable=True)
    notes = Column(Text, nullable=True)
    is_active = Column(Boolean, nullable=False, default=True, server_default="true")
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class VendorEvent(Base):
    """Which events a vendor works on. One event can have many vendors."""

    __tablename__ = "vendor_events"

    vendor_id = Column(Integer, ForeignKey("vendors.id", ondelete="CASCADE"), primary_key=True)
    event_id = Column(PG_UUID(as_uuid=True), primary_key=True, index=True)


class VendorTrip(Base):
    """A trip date run by a vendor, and what we pay them per person. See vendors/vendor_trips.py."""

    __tablename__ = "vendor_trips"

    id = Column(Integer, primary_key=True, index=True)
    schedule_id = Column(PG_UUID(as_uuid=True), nullable=False, unique=True, index=True)
    event_id = Column(PG_UUID(as_uuid=True), nullable=False, index=True)
    vendor_id = Column(Integer, ForeignKey("vendors.id"), nullable=False, index=True)
    rate = Column(Float, nullable=False)  # rupees per person
    note = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class VendorPayment(Base):
    """Money the team paid a vendor for one trip date (a record only).

    One payment for many dates is saved as a row on each date with the same batch_id. A minus
    amount there is money paid ahead on that date, used for the other dates."""

    __tablename__ = "vendor_payments"

    id = Column(Integer, primary_key=True, index=True)
    trip_id = Column(Integer, ForeignKey("vendor_trips.id"), nullable=False, index=True)
    amount = Column(Float, nullable=False)
    paid_on = Column(Date, nullable=False)
    method = Column(String, nullable=False)
    batch_id = Column(String, nullable=True, index=True)
    note = Column(String, nullable=True)
    added_by = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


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
