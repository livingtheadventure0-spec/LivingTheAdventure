from pydantic import BaseModel, UUID4, Field, ConfigDict
from datetime import datetime
from typing import Literal, Optional
from uuid import UUID


class CreateOrderRequest(BaseModel):
    event_id: UUID4
    schedule_id: UUID4
    pickup_uuid: str
    number_of_people: int = Field(gt=0, le=20)
    coupon_code: Optional[str] = Field(None, max_length=40)
    # FULL = pay everything now; PART = pay the advance now, the rest later.
    pay_mode: Literal["FULL", "PART"] = "FULL"
    # Only used when a travel partner books: the main person who is really going.
    traveller_name: Optional[str] = Field(None, max_length=120)
    traveller_phone: Optional[str] = Field(None, max_length=30)
    traveller_self: bool = False  # the partner is travelling


class CreateOrderResponse(BaseModel):
    booking_id: UUID4
    razorpay_order_id: str
    razorpay_key: str
    amount: int
    currency: str
    number_of_people: int
    final_amount: float
    payment_plan: Optional[str] = None
    pay_now: Optional[float] = None


class VerifyPaymentRequest(BaseModel):
    booking_id: UUID4
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


class PaymentDetailsResponse(BaseModel):
    booking_id: UUID4
    event_id: UUID4
    payment_status: str
    booking_status: str
    amount: float
    number_of_people: int


class AdminBookingOut(BaseModel):
    booking_id: UUID

    user_id: UUID
    user_name: Optional[str] = None
    user_phone: Optional[str] = None
    user_email: Optional[str] = None
    event_id: UUID
    event_internal_id: Optional[int] = None
    event_title: Optional[str] = None
    event_state: Optional[str] = None
    event_status: Optional[str] = None
    event_start_datetime: Optional[str] = None
    event_end_datetime: Optional[str] = None
    event_location: Optional[str] = None
    schedule_id: UUID

    pickup_uuid: str
    pickup_point: Optional[str] = None
    pickup_city: Optional[str] = None
    pickup_datetime: Optional[str] = None

    number_of_people: int

    price_per_person: float
    subtotal: float

    discount_label: Optional[str] = None
    discount_type: Optional[str] = None
    discount_scope: Optional[str] = None
    discount_value: Optional[float] = None
    discount_amount: Optional[float] = None
    coupon_code: Optional[str] = None
    coupon_discount: Optional[float] = None

    # A travel partner's booking: the main person going, and who booked it
    traveller_name: Optional[str] = None
    traveller_phone: Optional[str] = None

    final_amount: float
    amount_paid: Optional[float] = None
    currency: str

    booking_status: str

    payment_status: Optional[str] = None
    payment_method: Optional[str] = None
    razorpay_order_id: Optional[str] = None
    razorpay_payment_id: Optional[str] = None
    paid_at: Optional[datetime] = None

    refund_id: Optional[str] = None
    refunded_amount: Optional[float] = None
    refunded_at: Optional[datetime] = None

    # Paid in parts: what is still to pay (see part_payment/service.py balance_info)
    payment_plan: Optional[str] = None
    advance_amount: Optional[float] = None
    balance_due: float = 0
    balance_due_by: Optional[str] = None
    balance_overdue: bool = False
    balance_paid_at: Optional[str] = None
    balance_method: Optional[str] = None

    # Unpaid follow-up: the email, and who contacted or hid them
    finish_reminded_at: Optional[datetime] = None
    followup_status: Optional[str] = None
    followup_at: Optional[datetime] = None
    followup_by: Optional[str] = None

    source: Optional[str] = None
    admin_note: Optional[str] = None
    attended: Optional[bool] = None
    cancelled_at: Optional[datetime] = None
    cancel_reason: Optional[str] = None
    cancelled_by: Optional[str] = None

    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class AdminCancelRequest(BaseModel):
    reason: Optional[str] = None
    refund_amount: float = 0


class AdminAttendanceRequest(BaseModel):
    attended: Optional[bool] = None


class AdminOfflineBookingRequest(BaseModel):
    event_id: UUID
    schedule_id: UUID
    pickup_uuid: str
    number_of_people: int
    name: str
    phone: str
    email: Optional[str] = None
    amount_paid: float
    payment_method: str
    note: Optional[str] = None
    send_email: bool = False


class AdminBookingListResponse(BaseModel):
    total: int
    page: int
    limit: int
    bookings: list[AdminBookingOut]
