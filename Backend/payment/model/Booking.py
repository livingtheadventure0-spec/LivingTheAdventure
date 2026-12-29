import uuid

from sqlalchemy import (
    Column,
    Integer,
    String,
    Float,
    DateTime,
    Boolean,
    Date,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.sql import func

from database.database import Base


class Booking(Base):
    __tablename__ = "bookings"

    id = Column(Integer, primary_key=True, index=True)

    booking_id = Column(
        PG_UUID(as_uuid=True),
        default=uuid.uuid4,
        unique=True,
        nullable=False,
    )

    user_id = Column(
        PG_UUID(as_uuid=True),
        nullable=False,
    )

    event_id = Column(
        PG_UUID(as_uuid=True),
        nullable=False,
    )

    schedule_id = Column(
        PG_UUID(as_uuid=True),
        nullable=False,
    )

    # This comes from your schedule JSON
    pickup_uuid = Column(
        String,
        nullable=False,
    )

    number_of_people = Column(
        Integer,
        nullable=False,
    )

    price_per_person = Column(
        Float,
        nullable=False,
    )

    subtotal = Column(
        Float,
        nullable=False,
    )

    # Discount Information
    discount_label = Column(
        String,
        nullable=True,
    )

    discount_type = Column(
        String,
        nullable=True,
    )

    discount_scope = Column(
        String,
        nullable=True,
    )

    discount_value = Column(
        Float,
        nullable=True,
    )

    discount_amount = Column(
        Float,
        nullable=True,
    )

    # Coupon code typed at checkout (see coupons/), taken off after the group discount.
    coupon_code = Column(String, nullable=True, index=True)
    coupon_discount = Column(Float, nullable=True)

    # Pay part now, rest later (see part_payment/). FULL (or empty) = paid in one go.
    payment_plan = Column(String, nullable=True)
    advance_amount = Column(Float, nullable=True)
    balance_due_by = Column(Date, nullable=True)

    final_amount = Column(
        Float,
        nullable=False,
    )

    currency = Column(
        String,
        default="INR",
        nullable=False,
    )

    booking_status = Column(
        String,
        default="PENDING",
        nullable=False,
    )

    # Admin actions (see payment/service/admin_actions.py)
    source = Column(String, nullable=True)  # None/ONLINE = website, OFFLINE = added by an admin
    admin_note = Column(String, nullable=True)
    attended = Column(Boolean, nullable=True)  # None = not marked yet
    cancelled_at = Column(DateTime(timezone=False), nullable=True)
    cancel_reason = Column(String, nullable=True)
    cancelled_by = Column(String, nullable=True)
    seats_held = Column(Integer, nullable=True)  # seats taken off the date (see schedule/seats.py)
    # "Rate your trip" email (see review_requests/): when it went out
    review_requested_at = Column(DateTime(timezone=False), nullable=True)
    # "Finish your booking" email (see finish_booking/): when it went out
    finish_reminded_at = Column(DateTime(timezone=False), nullable=True)
    # Unpaid follow-up page: "CONTACTED" / "HIDDEN", when and by whom
    followup_status = Column(String, nullable=True)
    followup_at = Column(DateTime(timezone=False), nullable=True)
    followup_by = Column(String, nullable=True)
    # WhatsApp confirmation (see whatsapp/): when tried, and "SENT" or the problem
    whatsapp_sent_at = Column(DateTime(timezone=False), nullable=True)
    whatsapp_status = Column(String, nullable=True)

    # A travel partner's booking: the main person who is really going (see vendors/partner_api.py)
    traveller_name = Column(String, nullable=True)
    traveller_phone = Column(String, nullable=True)
    partner_reminded_at = Column(DateTime(timezone=False), nullable=True)  # partner opened the pickup reminder

    created_at = Column(
        DateTime(timezone=False),
        server_default=func.now(),
    )

    updated_at = Column(
        DateTime(timezone=False),
        server_default=func.now(),
        onupdate=func.now(),
    )
