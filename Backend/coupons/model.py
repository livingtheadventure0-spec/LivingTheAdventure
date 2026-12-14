from sqlalchemy import Boolean, Column, Date, DateTime, Float, Integer, JSON, String, Text
from sqlalchemy.sql import func

from database.database import Base


class Coupon(Base):
    """A discount code customers type at checkout (e.g. MONSOON10).

    Used on a booking = the booking was paid (CONFIRMED) with this code.
    Bookings keep their own copy of the code and the amount taken off.
    """

    __tablename__ = "coupons"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(40), nullable=False, unique=True, index=True)  # always UPPERCASE
    description = Column(Text, nullable=True)  # team note, e.g. "Instagram Diwali offer"

    discount_type = Column(String, nullable=False, default="percentage")  # percentage | fixed
    value = Column(Float, nullable=False)
    max_discount = Column(Float, nullable=True)  # cap for percentage codes (₹)

    min_people = Column(Integer, nullable=True)
    min_amount = Column(Float, nullable=True)
    event_ids = Column(JSON, nullable=True)  # list of event_id strings; empty/None = every trip

    starts_on = Column(Date, nullable=True)  # India dates, both days included
    ends_on = Column(Date, nullable=True)

    max_uses = Column(Integer, nullable=True)  # total paid bookings allowed; None = no limit
    # None = no limit. No default here: it would turn "no limit" on a new code into 1.
    per_customer = Column(Integer, nullable=True)

    # Who can use it (and sees it in their Profile / at checkout when show_to_customers):
    #   everyone | booked_events (paid for one of audience_event_ids) | reviewed (wrote a review)
    #   | past_customers (any paid trip) | new_customers (no paid trip yet) | selected (audience_user_ids)
    audience = Column(String, nullable=True, default="everyone")
    audience_event_ids = Column(JSON, nullable=True)
    audience_user_ids = Column(JSON, nullable=True)
    show_to_customers = Column(Boolean, nullable=True, default=False)

    # Set = this is a travel partner's own code (made on the Vendors page). Only the account with
    # the client's phone number can use it, and a fixed value is taken off for each person.
    # audience is saved as "selected" with no one chosen, so nothing else can open it up.
    vendor_id = Column(Integer, nullable=True, index=True)
    # Travel partners only: pay this much per person now and the rest this many days before
    # the trip, even when part payment is off for customers. None = the event's own setting.
    part_advance = Column(Integer, nullable=True)
    part_due_days = Column(Integer, nullable=True)
    # Set = this code comes from an event's deal for all partners (see vendors/deals.py).
    partner_deal_id = Column(Integer, nullable=True, index=True)

    is_active = Column(Boolean, nullable=False, default=True)
    created_by = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
