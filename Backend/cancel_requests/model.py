from sqlalchemy import Column, DateTime, Float, Integer, String, Text
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.sql import func

from database.database import Base


class CancelRequest(Base):
    """A customer asking to cancel a paid booking from their Profile.

    PENDING until the team decides: APPROVED (the booking is cancelled and
    refunded through the normal admin cancel), DECLINED (with a note to the
    customer) or WITHDRAWN (the customer changed their mind).
    The refund the policy suggests is saved when the request is made, because
    it depends on how many days were left before the trip.
    """

    __tablename__ = "cancel_requests"

    id = Column(Integer, primary_key=True, index=True)
    booking_id = Column(PG_UUID(as_uuid=True), nullable=False, index=True)
    user_id = Column(PG_UUID(as_uuid=True), nullable=False, index=True)

    reason = Column(String, nullable=False)        # "Plans changed", "Health", ...
    details = Column(Text, nullable=True)          # the customer's own words
    status = Column(String, nullable=False, default="PENDING", index=True)

    days_before = Column(Integer, nullable=True)
    policy_percent = Column(Integer, nullable=True)
    policy_refund = Column(Float, nullable=True)
    amount_paid = Column(Float, nullable=True)

    refund_amount = Column(Float, nullable=True)   # what the team actually refunded
    team_note = Column(Text, nullable=True)        # shown to the customer
    handled_by = Column(String, nullable=True)
    handled_at = Column(DateTime(timezone=True), nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
