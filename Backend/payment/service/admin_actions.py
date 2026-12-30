"""Booking actions for admins: cancel (with an optional Razorpay refund),
add a booking paid by cash / UPI / bank transfer, and mark attendance."""

import re
from datetime import datetime

from fastapi import HTTPException
from sqlalchemy.orm import Session

from admin.service.access import load_admin
from authentication.model.model import User
from event.model.model import Event
from payment.model.Booking import Booking
from payment.model.Payment import Payment
from payment.razorpay_client import get_razorpay_client
from payment.service.booking_email import send_booking_confirmation
from payment.utils.utils import find_pickup, validate_capacity
from schedule.model.model import EventSchedule
from schedule.seats import give_back_seats, take_seats

OFFLINE_METHODS = {"CASH", "UPI", "BANK_TRANSFER", "OTHER"}


def _admin_label(db: Session, admin_id: str) -> str:
    admin = load_admin(db, admin_id)
    return admin.name or admin.email


def _booking_and_payment(db: Session, booking_id: str):
    booking = db.query(Booking).filter(Booking.booking_id == booking_id).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found.")
    payment = db.query(Payment).filter(Payment.booking_id == booking.booking_id).first()
    return booking, payment


def online_parts(booking: Booking, payment: Payment) -> list[tuple[str, float]]:
    """The Razorpay payments of a booking, balance first: [(payment id, amount)]."""
    parts = []
    total = float(payment.amount_paid or 0)
    if payment.balance_payment_id and payment.balance_amount:
        parts.append((payment.balance_payment_id, float(payment.balance_amount)))
    if payment.razorpay_payment_id:
        first = total - float(payment.balance_amount or 0) if payment.balance_paid_at else total
        parts.append((payment.razorpay_payment_id, round(first, 2)))
    return parts


def _status(booking: Booking, payment: Payment | None) -> dict:
    return {
        "booking_id": str(booking.booking_id),
        "booking_status": booking.booking_status,
        "payment_status": payment.payment_status if payment else None,
        "refunded_amount": payment.refunded_amount if payment else None,
        "refund_id": payment.refund_id if payment else None,
        "attended": booking.attended,
    }


# ------------------------------------------------------------------
# Cancel (and optionally refund through Razorpay)
# ------------------------------------------------------------------


def cancel_booking(db: Session, booking_id: str, admin_id: str, reason: str | None, refund_amount: float | None) -> dict:
    """Cancel a booking. A refund_amount above 0 refunds that much of a
    Razorpay payment to the customer's original payment method."""
    # Locked until this is saved, so a double click can't refund the same booking twice.
    db.query(Booking.id).filter(Booking.booking_id == booking_id).with_for_update().first()
    booking, payment = _booking_and_payment(db, booking_id)

    if booking.booking_status == "CANCELLED":
        raise HTTPException(status_code=409, detail="This booking is already cancelled.")

    refund_amount = round(float(refund_amount or 0), 2)
    if refund_amount < 0:
        raise HTTPException(status_code=400, detail="Refund amount can't be negative.")

    if refund_amount > 0:
        if not payment or payment.payment_status != "SUCCESS":
            raise HTTPException(status_code=400, detail="Only a paid booking can be refunded.")
        already = float(payment.refunded_amount or 0)
        refundable = round(float(payment.amount_paid or 0) - already, 2)
        if refund_amount > refundable:
            raise HTTPException(status_code=400, detail=f"You can refund at most ₹{refundable:,.2f}.")

        parts = online_parts(booking, payment)  # [(razorpay payment id, amount)], balance first
        online_left = round(sum(a for _, a in parts) - already, 2)
        if not parts:
            raise HTTPException(
                status_code=400,
                detail="This booking wasn't paid online, so it can't be refunded through Razorpay. Return the money yourself and cancel without a refund.",
            )
        if refund_amount > online_left + 0.005:
            raise HTTPException(
                status_code=400,
                detail=f"Only ₹{max(online_left, 0):,.2f} can go back through Razorpay; the rest was paid by cash or UPI. Refund ₹{max(online_left, 0):,.2f} here and return the rest yourself.",
            )

        # Take the refund from the balance payment first, then the advance.
        done, ids, remaining, used = 0.0, [], refund_amount, already
        try:
            for pay_id, amount in parts:
                from_this_before = min(used, amount)
                used -= from_this_before
                take = round(min(amount - from_this_before, remaining), 2)
                if take <= 0:
                    continue
                refund = get_razorpay_client().payment.refund(
                    pay_id,
                    {
                        "amount": int(round(take * 100)),
                        "notes": {"booking_id": str(booking.booking_id), "reason": (reason or "")[:200]},
                    },
                )
                ids.append(refund.get("id"))
                done = round(done + take, 2)
                remaining = round(remaining - take, 2)
                if remaining <= 0:
                    break
        except Exception as exc:  # noqa: BLE001 - show Razorpay's message to the admin
            if done > 0:
                # Part of the money already went back: save that so nobody refunds it twice.
                payment.refund_id = ",".join(x for x in [payment.refund_id, *ids] if x)
                payment.refunded_amount = round(already + done, 2)
                payment.refunded_at = datetime.utcnow()
                payment.payment_status = "PARTIALLY_REFUNDED"
                db.commit()
                raise HTTPException(status_code=502, detail=f"₹{done:,.2f} was refunded, but Razorpay didn't accept the rest: {exc}. The booking is not cancelled yet.") from exc
            raise HTTPException(status_code=502, detail=f"Razorpay didn't accept the refund: {exc}") from exc

        payment.refund_id = ",".join(x for x in [payment.refund_id, *ids] if x)
        payment.refunded_amount = round(already + done, 2)
        payment.refunded_at = datetime.utcnow()
        full = payment.refunded_amount >= float(payment.amount_paid or 0) - 0.005
        payment.payment_status = "REFUNDED" if full else "PARTIALLY_REFUNDED"

    booking.booking_status = "CANCELLED"
    booking.cancelled_at = datetime.utcnow()
    booking.cancel_reason = (reason or "").strip() or None
    booking.cancelled_by = _admin_label(db, admin_id)
    seats_opened = give_back_seats(db, booking)

    try:
        db.commit()
    except Exception as exc:
        db.rollback()
        if refund_amount > 0:
            # The money has already gone back: say so, so nobody refunds twice.
            raise HTTPException(
                status_code=500,
                detail="The refund was made in Razorpay, but saving the cancellation failed. Don't refund again; try cancelling with refund 0.",
            ) from exc
        raise

    if seats_opened:
        # A full date has seats again: email the people waiting for one.
        from seat_alerts.api import notify_after_schedule_change

        schedule = db.query(EventSchedule).filter(EventSchedule.schedule_id == booking.schedule_id).first()
        result = _status(booking, payment)
        notify_after_schedule_change(db, schedule)
        return result
    return _status(booking, payment)


# ------------------------------------------------------------------
# Attendance
# ------------------------------------------------------------------


def set_attendance(db: Session, booking_id: str, attended: bool | None) -> dict:
    booking, payment = _booking_and_payment(db, booking_id)
    if booking.booking_status != "CONFIRMED":
        raise HTTPException(status_code=400, detail="Only confirmed bookings can be marked.")
    booking.attended = attended
    db.commit()
    return _status(booking, payment)


# ------------------------------------------------------------------
# Offline booking (paid by cash / UPI / bank transfer)
# ------------------------------------------------------------------


def _normalise_phone(phone: str) -> str:
    digits = re.sub(r"\D", "", phone or "")
    if len(digits) == 10:
        return f"+91{digits}"
    if len(digits) == 12 and digits.startswith("91"):
        return f"+{digits}"
    raise HTTPException(status_code=400, detail="Enter a 10-digit Indian mobile number.")


def create_offline_booking(db: Session, payload, admin_id: str) -> dict:
    method = (payload.payment_method or "").upper()
    if method not in OFFLINE_METHODS:
        raise HTTPException(status_code=400, detail="Choose how the customer paid.")
    if payload.number_of_people < 1:
        raise HTTPException(status_code=400, detail="At least 1 person.")
    if payload.amount_paid < 0:
        raise HTTPException(status_code=400, detail="Amount can't be negative.")

    event = db.query(Event).filter(Event.event_id == payload.event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Trip not found.")
    schedule = (
        db.query(EventSchedule)
        .filter(EventSchedule.schedule_id == payload.schedule_id, EventSchedule.event_id == payload.event_id)
        .first()
    )
    if not schedule:
        raise HTTPException(status_code=404, detail="Departure not found for this trip.")

    schedule_data = schedule.schedule_data or {}
    pickup = find_pickup(schedule_data, payload.pickup_uuid)
    validate_capacity(schedule_data, payload.number_of_people, pickup)

    # The customer: reuse their account if this phone already signed up.
    phone = _normalise_phone(payload.phone)
    user = db.query(User).filter(User.phone == phone).first()
    if not user:
        email = (payload.email or "").strip().lower() or None
        if email and db.query(User).filter(User.email == email).first():
            email = None  # that email belongs to another account
        names = (payload.name or "").strip().split(" ", 1)
        user = User(
            phone=phone,
            first_name=names[0] or None,
            last_name=names[1] if len(names) > 1 else None,
            email=email,
        )
        db.add(user)
        db.flush()

    price = float(pickup.get("price_per_person", 0) or 0)
    subtotal = round(price * payload.number_of_people, 2)
    amount = round(float(payload.amount_paid), 2)
    discount = round(max(0.0, subtotal - amount), 2)

    booking = Booking(
        user_id=user.user_id,
        event_id=event.event_id,
        schedule_id=schedule.schedule_id,
        pickup_uuid=payload.pickup_uuid,
        number_of_people=payload.number_of_people,
        price_per_person=price,
        subtotal=subtotal,
        discount_label="Special price (offline)" if discount else None,
        discount_type="flat" if discount else None,
        discount_scope="total" if discount else None,
        discount_value=discount or None,
        discount_amount=discount,
        final_amount=amount,
        currency="INR",
        booking_status="CONFIRMED",
        source="OFFLINE",
        admin_note=((payload.note or "").strip() or None),
    )
    db.add(booking)
    db.flush()
    take_seats(db, booking)

    payment = Payment(
        booking_id=booking.booking_id,
        payment_method=method,
        amount_paid=amount,
        payment_status="SUCCESS",
        paid_at=datetime.utcnow(),
    )
    db.add(payment)

    added_by = _admin_label(db, admin_id)
    booking.admin_note = " · ".join(filter(None, [booking.admin_note, f"Added by {added_by}"]))

    db.commit()
    db.refresh(booking)

    emailed = False
    if payload.send_email and user.email:
        from payment.service.service import _confirmation_details

        try:
            emailed = bool(send_booking_confirmation(_confirmation_details(booking, user, db)))
        except Exception:  # noqa: BLE001 - the booking is saved either way
            emailed = False

    whatsapped = None
    if payload.send_email:  # "Send confirmation" also covers WhatsApp, when it's switched on
        from payment.service.service import _confirmation_details
        from whatsapp.service import send_confirmation as send_whatsapp

        try:
            whatsapped = send_whatsapp(db, booking, user.phone, _confirmation_details(booking, user, db))
        except Exception:  # noqa: BLE001
            whatsapped = False

    return {**_status(booking, payment), "emailed": emailed, "whatsapped": whatsapped}
