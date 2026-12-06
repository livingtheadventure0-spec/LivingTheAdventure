from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from database.database import get_db
from authentication.service.service import firebase_auth_dep
from admin.service.access import require_area

from payment.schema.schema import (
    CreateOrderRequest,
    CreateOrderResponse,
    VerifyPaymentRequest,
    PaymentDetailsResponse,
    AdminBookingListResponse,
    AdminCancelRequest,
    AdminAttendanceRequest,
    AdminOfflineBookingRequest,
)
from payment.service.admin_actions import (
    cancel_booking,
    set_attendance,
    create_offline_booking,
)

from payment.service.service import (
    create_payment_order,
    verify_payment,
    get_payment_details,
    get_all_bookings,
    get_my_bookings,
)

from logs.service.service import create_user_action_log

router = APIRouter(
    prefix="/payments",
    tags=["payments"],
)


# ============================================================
# CREATE PAYMENT ORDER
# ============================================================


@router.post(
    "/create-order",
    response_model=CreateOrderResponse,
)
def create_order(
    payload: CreateOrderRequest,
    decoded=Depends(firebase_auth_dep),
    db: Session = Depends(get_db),
):
    try:
        result = create_payment_order(
            payload=payload,
            decoded=decoded,
            db=db,
        )

        phone = decoded.get("phone_number")

        if phone:
            from authentication.model.model import User

            user = db.query(User).filter(User.phone == phone).first()

            if user:
                create_user_action_log(
                    db=db,
                    user_id=user.user_id,
                    action="PAYMENT_ORDER_CREATED",
                    entity="PAYMENT",
                    description="Payment order was created successfully",
                )

        return result

    except Exception:
        db.rollback()

        phone = decoded.get("phone_number")

        if phone:
            from authentication.model.model import User

            user = db.query(User).filter(User.phone == phone).first()

            if user:
                create_user_action_log(
                    db=db,
                    user_id=user.user_id,
                    action="PAYMENT_ORDER_CREATED",
                    entity="PAYMENT",
                    description="Failed to create payment order",
                )

        raise


# ============================================================
# VERIFY PAYMENT
# ============================================================


@router.post(
    "/verify",
)
def verify(
    payload: VerifyPaymentRequest,
    decoded=Depends(firebase_auth_dep),
    db: Session = Depends(get_db),
):
    try:
        result = verify_payment(
            payload=payload,
            decoded=decoded,
            db=db,
        )

        phone = decoded.get("phone_number")

        if phone:
            from authentication.model.model import User

            user = db.query(User).filter(User.phone == phone).first()

            if user:
                create_user_action_log(
                    db=db,
                    user_id=user.user_id,
                    action="PAYMENT_VERIFIED",
                    entity="PAYMENT",
                    description="Payment was verified successfully",
                )

        return result

    except Exception:
        db.rollback()

        phone = decoded.get("phone_number")

        if phone:
            from authentication.model.model import User

            user = db.query(User).filter(User.phone == phone).first()

            if user:
                create_user_action_log(
                    db=db,
                    user_id=user.user_id,
                    action="PAYMENT_VERIFIED",
                    entity="PAYMENT",
                    description="Payment verification failed",
                )

        raise


# ============================================================
# ADMIN - GET ALL BOOKINGS
# ============================================================


@router.get(
    "/get-all-bookings",
    response_model=AdminBookingListResponse,
)
def list_all_bookings(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    booking_status: str | None = Query(
        None,
        description="Filter by booking status",
    ),
    payment_status: str | None = Query(
        None,
        description="Filter by payment status",
    ),
    event_date: str | None = Query(
        None,
        pattern=r"^\d{4}-\d{2}-\d{2}$",
        description="Filter by the event schedule start date (YYYY-MM-DD)",
    ),
    db: Session = Depends(get_db),
    admin_id: str = Depends(require_area("bookings", "insights")),
):
    return get_all_bookings(
        db=db,
        page=page,
        limit=limit,
        booking_status=booking_status,
        payment_status=payment_status,
        event_date=event_date,
    )


# ============================================================
# ADMIN - BOOKING ACTIONS
# ============================================================


@router.post("/admin/offline-booking")
def admin_offline_booking(
    payload: AdminOfflineBookingRequest,
    db: Session = Depends(get_db),
    admin_id: str = Depends(require_area("bookings")),
):
    """Add a booking the customer paid for by cash, UPI or bank transfer."""
    return create_offline_booking(db=db, payload=payload, admin_id=admin_id)


@router.post("/admin/{booking_id}/cancel")
def admin_cancel_booking(
    booking_id: UUID,
    payload: AdminCancelRequest,
    db: Session = Depends(get_db),
    admin_id: str = Depends(require_area("bookings")),
):
    """Cancel a booking, optionally refunding (part of) a Razorpay payment."""
    return cancel_booking(
        db=db,
        booking_id=str(booking_id),
        admin_id=admin_id,
        reason=payload.reason,
        refund_amount=payload.refund_amount,
    )


@router.post("/admin/{booking_id}/attendance")
def admin_set_attendance(
    booking_id: UUID,
    payload: AdminAttendanceRequest,
    db: Session = Depends(get_db),
    admin_id: str = Depends(require_area("bookings")),
):
    """Mark whether the traveller turned up (null clears the mark)."""
    return set_attendance(db=db, booking_id=str(booking_id), attended=payload.attended)


# ============================================================
# USER - GET MY BOOKINGS
# ============================================================


@router.get("/my-bookings")
def list_my_bookings(
    decoded=Depends(firebase_auth_dep),
    db: Session = Depends(get_db),
):
    return get_my_bookings(decoded=decoded, db=db)


# ============================================================
# USER - GET PAYMENT DETAILS
# ============================================================


@router.get(
    "/{booking_id}",
    response_model=PaymentDetailsResponse,
)
def payment_details(
    booking_id: str,
    decoded=Depends(firebase_auth_dep),
    db: Session = Depends(get_db),
):
    return get_payment_details(
        booking_id=booking_id,
        decoded=decoded,
        db=db,
    )
