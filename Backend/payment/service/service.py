import logging
import re

from fastapi import HTTPException
from sqlalchemy.orm import Session

from authentication.model.model import User
from event.model.model import Event
from schedule.model.model import EventSchedule

from payment.model.Booking import Booking
from payment.model.Payment import Payment
from sqlalchemy.sql import func
from sqlalchemy import case

from payment.razorpay_client import get_razorpay_client, get_razorpay_key_id

from upload.s3 import private_media_url

from payment.service.booking_email import send_booking_confirmation
from coupons.service import check_coupon
from part_payment.service import balance_info, partner_terms, plan_for, settings_for_event as part_settings_for_event
from datetime import date

from schedule.booking_window import CLOSED_MESSAGE, PICKUP_CLOSED_MESSAGE, booking_closed, pickup_closed
from schedule.seats import take_seats
from vendors.partner import clean_traveller, partner_for_phone
from payment.utils.utils import (
    find_pickup,
    validate_capacity,
    calculate_subtotal,
    find_best_discount,
    calculate_discount,
    calculate_final_amount,
)

logger = logging.getLogger(__name__)


def get_current_user(
    decoded: dict,
    db: Session,
) -> User:
    """
    Get authenticated user from Firebase decoded token.
    """

    phone = decoded.get("phone_number")

    if not phone:
        raise HTTPException(
            status_code=401,
            detail="Authenticated phone number not found.",
        )

    user = db.query(User).filter(User.phone == phone).first()

    if not user:
        raise HTTPException(
            status_code=404,
            detail="User not found.",
        )

    return user


def create_payment_order(
    payload,
    decoded: dict,
    db: Session,
):
    user = get_current_user(decoded, db)
    razorpay_client = get_razorpay_client()
    razorpay_key_id = get_razorpay_key_id()

    # ---------------------------------------------------------
    # 1. Find Event
    # ---------------------------------------------------------

    event = db.query(Event).filter(Event.event_id == payload.event_id).first()

    if not event:
        raise HTTPException(
            status_code=404,
            detail="Event not found.",
        )

    # ---------------------------------------------------------
    # 2. Find Schedule
    # ---------------------------------------------------------

    schedule = (
        db.query(EventSchedule)
        .filter(
            EventSchedule.schedule_id == payload.schedule_id,
            EventSchedule.event_id == payload.event_id,
        )
        .first()
    )

    if not schedule:
        raise HTTPException(
            status_code=404,
            detail="Schedule not found for this event.",
        )

    # ---------------------------------------------------------
    # 3. Check schedule status
    # ---------------------------------------------------------

    if schedule.status and schedule.status.lower() != "active":
        raise HTTPException(
            status_code=400,
            detail="This schedule is not available for booking.",
        )

    schedule_data = schedule.schedule_data or {}

    if booking_closed(schedule_data):
        raise HTTPException(status_code=400, detail=CLOSED_MESSAGE)

    # ---------------------------------------------------------
    # 4. Find selected pickup
    # ---------------------------------------------------------

    pickup = find_pickup(
        schedule_data,
        payload.pickup_uuid,
    )

    if pickup_closed(schedule_data, pickup):
        raise HTTPException(status_code=400, detail=PICKUP_CLOSED_MESSAGE)

    # ---------------------------------------------------------
    # 5. Validate capacity
    # ---------------------------------------------------------

    validate_capacity(
        schedule_data,
        payload.number_of_people,
        pickup,
    )

    # ---------------------------------------------------------
    # 6. Get price
    # ---------------------------------------------------------

    price_per_person = float(pickup.get("price_per_person", 0))

    if price_per_person <= 0:
        raise HTTPException(
            status_code=400,
            detail="Invalid price configured for this pickup.",
        )

    # ---------------------------------------------------------
    # 7. Calculate subtotal
    # ---------------------------------------------------------

    subtotal = calculate_subtotal(
        price_per_person,
        payload.number_of_people,
    )

    # ---------------------------------------------------------
    # 8. Find applicable discount
    # ---------------------------------------------------------

    discount = find_best_discount(
        pickup.get("discounts", []),
        payload.number_of_people,
    )

    # ---------------------------------------------------------
    # 9. Calculate discount
    # ---------------------------------------------------------

    discount_amount = calculate_discount(
        subtotal=subtotal,
        price_per_person=price_per_person,
        people=payload.number_of_people,
        discount=discount,
    )

    # ---------------------------------------------------------
    # 10. Calculate final amount
    # ---------------------------------------------------------

    final_amount = calculate_final_amount(
        subtotal,
        discount_amount,
    )

    # ---------------------------------------------------------
    # 10b. Coupon code (taken off after the group discount)
    # ---------------------------------------------------------

    coupon = None
    coupon_code = None
    coupon_discount = None

    if (getattr(payload, "coupon_code", None) or "").strip():
        coupon, coupon_discount = check_coupon(
            db,
            payload.coupon_code,
            event_id=payload.event_id,
            people=payload.number_of_people,
            amount=final_amount,
            user_id=user.user_id,
        )
        coupon_code = coupon.code
        final_amount = round(final_amount - coupon_discount, 2)

    # ---------------------------------------------------------
    # 10c. Pay part now, rest later
    # ---------------------------------------------------------

    plan = None
    if getattr(payload, "pay_mode", "FULL") == "PART":
        plan = plan_for(
            # A travel partner's coupon can allow it when customers must pay in full.
            partner_terms(coupon) or part_settings_for_event(db, payload.event_id),
            (schedule_data.get("basic_details") or {}).get("start_datetime"),
            final_amount,
            payload.number_of_people,
        )
        if not plan:
            raise HTTPException(
                status_code=400,
                detail="Paying part now isn't available for this booking. Please pay in full.",
            )
    pay_now = plan["advance"] if plan else final_amount

    # ---------------------------------------------------------
    # 10d. A travel partner's booking: who is really going
    # ---------------------------------------------------------

    traveller = (None, None)
    if partner_for_phone(db, user.phone):
        if getattr(payload, "traveller_self", False):
            own_name = " ".join(p.strip() for p in (user.first_name, user.last_name) if p and p.strip())
            traveller = (own_name or None, user.phone)
        elif getattr(payload, "traveller_name", None) or getattr(payload, "traveller_phone", None):
            traveller = clean_traveller(payload.traveller_name, payload.traveller_phone)

    # ---------------------------------------------------------
    # 11. Create Booking
    # ---------------------------------------------------------

    booking = Booking(
        user_id=user.user_id,
        event_id=payload.event_id,
        schedule_id=payload.schedule_id,
        pickup_uuid=payload.pickup_uuid,
        number_of_people=payload.number_of_people,
        price_per_person=price_per_person,
        subtotal=subtotal,
        discount_label=(discount.get("label") if discount else None),
        discount_type=(discount.get("type") if discount else None),
        discount_scope=(discount.get("scope") if discount else None),
        discount_value=(float(discount.get("value", 0)) if discount else None),
        discount_amount=discount_amount,
        coupon_code=coupon_code,
        coupon_discount=coupon_discount,
        final_amount=final_amount,
        currency="INR",
        booking_status="PENDING",
        payment_plan="PART" if plan else "FULL",
        advance_amount=plan["advance"] if plan else None,
        balance_due_by=date.fromisoformat(plan["due_by"]) if plan else None,
        traveller_name=traveller[0],
        traveller_phone=traveller[1],
    )

    db.add(booking)
    db.flush()

    # ---------------------------------------------------------
    # 12. Create Razorpay order
    # ---------------------------------------------------------

    amount_in_paise = int(round(pay_now * 100))

    if amount_in_paise < 100:
        db.rollback()

        raise HTTPException(
            status_code=400,
            detail="Payment amount must be at least ₹1.00.",
        )

    try:

        razorpay_order = razorpay_client.order.create(
            {
                "amount": amount_in_paise,
                "currency": "INR",
                "receipt": str(booking.booking_id),
            }
        )

    except Exception as exc:

        db.rollback()

        raise HTTPException(
            status_code=502,
            detail="Unable to create Razorpay order.",
        ) from exc

    # ---------------------------------------------------------
    # 13. Create Payment
    # ---------------------------------------------------------

    payment = Payment(
        booking_id=booking.booking_id,
        razorpay_order_id=razorpay_order["id"],
        amount_paid=pay_now,
        payment_status="PENDING",
    )

    db.add(payment)

    # ---------------------------------------------------------
    # 14. Commit
    # ---------------------------------------------------------

    try:

        db.commit()

        db.refresh(booking)
        db.refresh(payment)

    except Exception as exc:

        db.rollback()

        raise HTTPException(
            status_code=500,
            detail="Unable to save payment information.",
        ) from exc

    # ---------------------------------------------------------
    # 15. Return checkout information
    # ---------------------------------------------------------

    return {
        "booking_id": booking.booking_id,
        "razorpay_order_id": razorpay_order["id"],
        "razorpay_key": razorpay_key_id,
        "amount": amount_in_paise,
        "currency": "INR",
        "number_of_people": booking.number_of_people,
        "final_amount": booking.final_amount,
        "payment_plan": booking.payment_plan,
        "pay_now": pay_now,
    }


def verify_payment(
    payload,
    decoded: dict,
    db: Session,
):
    user = get_current_user(decoded, db)
    razorpay_client = get_razorpay_client()

    # ---------------------------------------------------------
    # 1. Find booking owned by current user
    # ---------------------------------------------------------

    booking = (
        db.query(Booking)
        .filter(
            Booking.booking_id == payload.booking_id,
            Booking.user_id == user.user_id,
        )
        .first()
    )

    if not booking:
        raise HTTPException(
            status_code=404,
            detail="Booking not found.",
        )

    # ---------------------------------------------------------
    # 2. Find payment
    # ---------------------------------------------------------

    # Locked, so the settle job (payment/service/settle.py) can't confirm it at the same moment.
    payment = (
        db.query(Payment)
        .filter(Payment.booking_id == booking.booking_id)
        .populate_existing()
        .with_for_update()
        .first()
    )

    if not payment:
        raise HTTPException(
            status_code=404,
            detail="Payment record not found.",
        )

    # ---------------------------------------------------------
    # 3. Make sure Razorpay order matches
    # ---------------------------------------------------------

    if payment.razorpay_order_id != payload.razorpay_order_id:
        raise HTTPException(
            status_code=400,
            detail="Razorpay order does not match booking.",
        )

    # ---------------------------------------------------------
    # 4. Prevent duplicate verification
    # ---------------------------------------------------------

    if payment.payment_status == "SUCCESS":

        return {
            "success": True,
            "booking_id": booking.booking_id,
            "payment_status": "SUCCESS",
            "booking_status": booking.booking_status,
        }

    # ---------------------------------------------------------
    # 5. Verify Razorpay signature
    # ---------------------------------------------------------

    # The ID goes into the address we ask Razorpay below.
    if not re.fullmatch(r"pay_[A-Za-z0-9]+", payload.razorpay_payment_id or ""):
        raise HTTPException(status_code=400, detail="Payment signature verification failed.")

    signature = payload.razorpay_signature
    try:
        # Use the order ID stored on the server, not a client-supplied
        # order ID, as the trusted value for signature verification.
        razorpay_client.utility.verify_payment_signature(
            {
                "razorpay_order_id": payment.razorpay_order_id,
                "razorpay_payment_id": payload.razorpay_payment_id,
                "razorpay_signature": signature,
            }
        )

    except Exception as exc:  # noqa: BLE001
        # Someone who really paid must not lose their booking over this. Step 6 asks
        # Razorpay itself, which is the final word: it must know this payment, for this
        # booking's own order, for the full amount, with the money received.
        logger.warning("Booking %s: signature check failed (%s), asking Razorpay", booking.booking_id, type(exc).__name__)
        signature = None

    # ---------------------------------------------------------
    # 6. Confirm Razorpay's payment status and amount
    # ---------------------------------------------------------

    try:
        razorpay_payment = razorpay_client.payment.fetch(
            payload.razorpay_payment_id
        )
    except Exception as exc:
        # Do not mark a payment as failed or successful when Razorpay's
        # status cannot be checked. The user can retry verification.
        raise HTTPException(
            status_code=502,
            detail="Unable to confirm payment status with Razorpay. Please retry.",
        ) from exc

    expected_amount_paise = first_amount_paise(booking)

    if (
        razorpay_payment.get("order_id") != payment.razorpay_order_id
        or int(razorpay_payment.get("amount", -1)) != expected_amount_paise
    ):
        raise HTTPException(
            status_code=400,
            detail="Razorpay payment does not match this booking amount or order.",
        )

    if razorpay_payment.get("status") != "captured":
        raise HTTPException(
            status_code=409,
            detail="Payment is not captured yet. Booking remains pending until payment is captured.",
        )

    # ---------------------------------------------------------
    # 7. Payment successful
    # ---------------------------------------------------------

    confirm_paid_booking(db, booking, payment, user, payload.razorpay_payment_id, signature)

    return {
        "success": True,
        "booking_id": booking.booking_id,
        "payment_status": payment.payment_status,
        "booking_status": booking.booking_status,
    }


def first_amount_paise(booking) -> int:
    """What the first payment must be. A part-paid booking pays only the advance; the rest comes later."""
    amount = booking.advance_amount if booking.payment_plan == "PART" and booking.advance_amount else booking.final_amount
    return int(round(float(amount) * 100))


def confirm_paid_booking(db: Session, booking, payment, user, razorpay_payment_id: str, signature: str | None) -> None:
    """Razorpay has the money: confirm the booking, take its seats, and tell the customer."""
    payment.razorpay_payment_id = razorpay_payment_id
    payment.razorpay_signature = signature
    payment.payment_status = "SUCCESS"
    payment.amount_paid = first_amount_paise(booking) / 100
    payment.paid_at = func.now()

    # ---------------------------------------------------------
    # 7. Confirm booking
    # ---------------------------------------------------------

    booking.booking_status = "CONFIRMED"
    take_seats(db, booking)

    try:

        db.commit()

        db.refresh(payment)
        db.refresh(booking)

    except Exception as exc:

        db.rollback()

        raise HTTPException(
            status_code=500,
            detail="Payment verified but booking update failed.",
        ) from exc

    # ---------------------------------------------------------
    # 8. Confirmation email (never blocks or breaks the booking)
    # ---------------------------------------------------------

    date = db.query(EventSchedule).filter(EventSchedule.schedule_id == booking.schedule_id).first()
    if not date or (date.status or "").lower() == "cancelled":
        # Paid just as the team cancelled the date: don't tell the customer the trip is on.
        _tell_team_date_is_off(db, booking, payment, user)
        return

    details = None
    try:
        details = _confirmation_details(booking, user, db)
        send_booking_confirmation(details)
    except Exception:  # noqa: BLE001
        pass

    # WhatsApp confirmation too, if it's switched on (never breaks the booking)
    if details:
        from whatsapp.service import send_confirmation as send_whatsapp

        send_whatsapp(db, booking, user.phone, details)

        # "Event booked" on the customer's phone, if they allowed notifications
        from push.service import send_booked

        send_booked(db, user.user_id, details)


def _tell_team_date_is_off(db: Session, booking, payment, user) -> None:
    logger.warning("Booking %s was paid, but its date is cancelled or deleted", booking.booking_id)
    try:
        from cancel_requests.emails import send
        from payment.service.booking_email import CONTACT_EMAIL
        from trip_cancel.emails import paid_for_cancelled_email

        event = db.query(Event).filter(Event.event_id == booking.event_id).first()
        name = " ".join(p for p in (user.first_name, user.last_name) if p)
        send(CONTACT_EMAIL, *paid_for_cancelled_email(event.title if event else "a trip", name, user.phone, payment.amount_paid, booking.booking_id))
    except Exception:  # noqa: BLE001
        logger.exception("Couldn't tell the team about booking %s", booking.booking_id)


def _confirmation_details(booking, user, db: Session) -> dict:
    """Everything the confirmation email needs for one booking."""
    event = db.query(Event).filter(Event.event_id == booking.event_id).first()
    schedule = db.query(EventSchedule).filter(EventSchedule.schedule_id == booking.schedule_id).first()
    schedule_data = (schedule.schedule_data if schedule else {}) or {}
    basic = schedule_data.get("basic_details", {}) or {}
    pickup = next(
        (item for item in (schedule_data.get("pickups", []) or []) if str(item.get("pickup_uuid")) == str(booking.pickup_uuid)),
        {},
    )
    return {
        "booking_id": str(booking.booking_id),
        "event_id": str(booking.event_id),
        "event_page_id": getattr(event, "id", None),
        "event_title": event.title if event else "your adventure",
        "event_location": event.location if event else None,
        "start_datetime": basic.get("start_datetime"),
        "end_datetime": basic.get("end_datetime"),
        "pickup_point": pickup.get("pickup_point"),
        "pickup_city": pickup.get("city_name"),
        "pickup_datetime": pickup.get("pickup_datetime"),
        "number_of_people": booking.number_of_people,
        "price_per_person": booking.price_per_person,
        "subtotal": booking.subtotal,
        "discount_label": booking.discount_label,
        "discount_amount": booking.discount_amount,
        "coupon_code": booking.coupon_code,
        "coupon_discount": booking.coupon_discount,
        "final_amount": booking.final_amount,
        "payment_plan": booking.payment_plan,
        "advance_amount": booking.advance_amount,
        "balance_due_by": booking.balance_due_by.isoformat() if booking.balance_due_by else None,
        "currency": booking.currency,
        "first_name": user.first_name,
        "email": user.email,
    }


def get_payment_details(
    booking_id,
    decoded: dict,
    db: Session,
):
    user = get_current_user(decoded, db)

    booking = (
        db.query(Booking)
        .filter(
            Booking.booking_id == booking_id,
            Booking.user_id == user.user_id,
        )
        .first()
    )

    if not booking:
        raise HTTPException(
            status_code=404,
            detail="Booking not found.",
        )

    payment = db.query(Payment).filter(Payment.booking_id == booking.booking_id).first()

    if not payment:
        raise HTTPException(
            status_code=404,
            detail="Payment not found.",
        )

    return {
        "booking_id": booking.booking_id,
        "event_id": booking.event_id,
        "payment_status": payment.payment_status,
        "booking_status": booking.booking_status,
        "amount": booking.final_amount,
        "number_of_people": booking.number_of_people,
    }


def get_all_bookings(
    db: Session,
    page: int = 1,
    limit: int = 20,
    booking_status: str | None = None,
    payment_status: str | None = None,
    event_date: str | None = None,
):
    """Return richly joined admin booking rows with event-date filtering."""
    query = db.query(
        Booking,
        Payment.payment_status,
        Payment.razorpay_order_id,
        Payment.razorpay_payment_id,
        Event,
        User,
        EventSchedule,
    ).outerjoin(
        Payment, Payment.booking_id == Booking.booking_id,
    ).outerjoin(
        Event, Event.event_id == Booking.event_id,
    ).outerjoin(
        User, User.user_id == Booking.user_id,
    ).outerjoin(
        EventSchedule, EventSchedule.schedule_id == Booking.schedule_id,
    )

    if booking_status:
        query = query.filter(Booking.booking_status == booking_status)

    if payment_status:
        query = query.filter(Payment.payment_status == payment_status)

    if event_date:
        # The calendar filters by the event's scheduled start date, not by
        # the day the customer created their booking.
        query = query.filter(
            func.date(
                EventSchedule.schedule_data["basic_details"]["start_datetime"].astext
            ) == event_date
        )

    total = query.count()
    offset = (page - 1) * limit

    # Prioritize events that are currently live, then show the newest
    # scheduled event first; booking creation time breaks ties.
    live_state = func.lower(func.coalesce(Event.state, ""))
    rows = query.order_by(
        case(
            (live_state.in_(["in progress", "launched now!", "live"]), 0),
            else_=1,
        ),
        func.date(
            EventSchedule.schedule_data["basic_details"]["start_datetime"].astext
        ).desc().nullslast(),
        Booking.created_at.desc(),
    ).offset(offset).limit(limit).all()

    # One query for the remaining payment fields of this page.
    payments_by_booking = {
        p.booking_id: p
        for p in db.query(Payment).filter(Payment.booking_id.in_([r[0].booking_id for r in rows])).all()
    } if rows else {}

    bookings = []
    for booking, payment_status_value, razorpay_order_id, razorpay_payment_id, event, user, schedule in rows:
        payment_row = payments_by_booking.get(booking.booking_id)
        schedule_data = (schedule.schedule_data if schedule else {}) or {}
        basic = schedule_data.get("basic_details", {}) or {}
        pickup = next(
            (
                item for item in (schedule_data.get("pickups", []) or [])
                if str(item.get("pickup_uuid")) == str(booking.pickup_uuid)
            ),
            {},
        )
        bookings.append({
            "booking_id": str(booking.booking_id),
            "user_id": str(booking.user_id),
            "user_name": " ".join(part for part in [user.first_name, user.last_name] if part).strip() if user else None,
            "user_phone": user.phone if user else None,
            "user_email": user.email if user else None,
            "event_id": str(booking.event_id),
            "event_internal_id": event.id if event else None,
            "event_title": event.title if event else "Deleted event",
            "event_state": event.state if event else None,
            "event_status": event.status if event else None,
            "schedule_id": str(booking.schedule_id),
            "event_start_datetime": basic.get("start_datetime"),
            "event_end_datetime": basic.get("end_datetime"),
            "event_location": event.location if event else None,
            "pickup_uuid": booking.pickup_uuid,
            "pickup_point": pickup.get("pickup_point"),
            "pickup_city": pickup.get("city_name"),
            "pickup_datetime": pickup.get("pickup_datetime"),
            "number_of_people": booking.number_of_people,
            "price_per_person": booking.price_per_person,
            "subtotal": booking.subtotal,
            "discount_label": booking.discount_label,
            "discount_type": booking.discount_type,
            "discount_scope": booking.discount_scope,
            "discount_value": booking.discount_value,
            "discount_amount": booking.discount_amount,
            "coupon_code": booking.coupon_code,
            "coupon_discount": booking.coupon_discount,
            "traveller_name": booking.traveller_name,
            "traveller_phone": booking.traveller_phone,
            "final_amount": booking.final_amount,
            "currency": booking.currency,
            "booking_status": booking.booking_status,
            "payment_status": payment_status_value or "UNKNOWN",
            "razorpay_order_id": razorpay_order_id,
            "razorpay_payment_id": razorpay_payment_id,
            "payment_method": payment_row.payment_method if payment_row else None,
            "amount_paid": payment_row.amount_paid if payment_row else None,
            "paid_at": payment_row.paid_at if payment_row else None,
            "refund_id": payment_row.refund_id if payment_row else None,
            "refunded_amount": payment_row.refunded_amount if payment_row else None,
            "refunded_at": payment_row.refunded_at if payment_row else None,
            **balance_info(booking, payment_row),
            "source": booking.source,
            "finish_reminded_at": booking.finish_reminded_at,
            "followup_status": booking.followup_status,
            "followup_at": booking.followup_at,
            "followup_by": booking.followup_by,
            "admin_note": booking.admin_note,
            "attended": booking.attended,
            "cancelled_at": booking.cancelled_at,
            "cancel_reason": booking.cancel_reason,
            "cancelled_by": booking.cancelled_by,
            "created_at": booking.created_at,
            "updated_at": booking.updated_at,
        })

    return {"total": total, "page": page, "limit": limit, "bookings": bookings}

def get_my_bookings(decoded: dict, db: Session):
    """Return the authenticated user's bookings with event and schedule details."""
    user = get_current_user(decoded, db)

    rows = (
        db.query(Booking, Payment, Event, EventSchedule)
        .outerjoin(Payment, Payment.booking_id == Booking.booking_id)
        .outerjoin(Event, Event.event_id == Booking.event_id)
        .outerjoin(EventSchedule, EventSchedule.schedule_id == Booking.schedule_id)
        .filter(Booking.user_id == user.user_id)
        .order_by(Booking.created_at.desc())
        .all()
    )

    results = []
    for booking, payment_row, event, schedule in rows:
        payment_status = payment_row.payment_status if payment_row else None
        schedule_data = (schedule.schedule_data if schedule else {}) or {}
        basic = schedule_data.get("basic_details", {}) or {}
        pickups = schedule_data.get("pickups", []) or []
        pickup = next(
            (item for item in pickups if str(item.get("pickup_uuid")) == str(booking.pickup_uuid)),
            {},
        )
        results.append({
            "booking_id": str(booking.booking_id),
            "event_id": str(booking.event_id),
            "schedule_id": str(booking.schedule_id),
            "event_title": event.title if event else "Adventure event",
            "event_cover_image_url": private_media_url(event.cover_image_url) if event and event.cover_image_url else None,
            "event_location": event.location if event else None,
            "start_datetime": basic.get("start_datetime"),
            "end_datetime": basic.get("end_datetime"),
            "duration_days": basic.get("duration_days"),
            "pickup_point": pickup.get("pickup_point"),
            "pickup_city": pickup.get("city_name"),
            "pickup_datetime": pickup.get("pickup_datetime"),
            "number_of_people": booking.number_of_people,
            "price_per_person": booking.price_per_person,
            "subtotal": booking.subtotal,
            "discount_amount": booking.discount_amount,
            "coupon_code": booking.coupon_code,
            "coupon_discount": booking.coupon_discount,
            "traveller_name": booking.traveller_name,
            "traveller_phone": booking.traveller_phone,
            "final_amount": booking.final_amount,
            "currency": booking.currency,
            "booking_status": booking.booking_status,
            "payment_status": payment_status or "UNKNOWN",
            "amount_paid": payment_row.amount_paid if payment_row and payment_status == "SUCCESS" else None,
            **balance_info(booking, payment_row),
            "created_at": booking.created_at.isoformat() if booking.created_at else None,
        })

    return {"total": len(results), "bookings": results}
