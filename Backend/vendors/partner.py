"""Travel partners: who is signed in, and what they booked.

Shared by the admin's Vendors page and the partner's own dashboard on the website,
so both always show the same bookings and the same money.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import or_
from sqlalchemy.orm import Session

from authentication.model.model import User
from coupons.model import Coupon
from coupons.service import full_phone
from event.model.model import Event
from payment.model.Booking import Booking
from payment.model.Payment import Payment
from schedule.model.model import EventSchedule
from vendors.model import Vendor

IST = timezone(timedelta(hours=5, minutes=30))  # trip times are saved as India time
PHONE_HELP = "Enter the participant's 10-digit mobile number."


def now_ist() -> datetime:
    return datetime.now(IST).replace(tzinfo=None)


def partner_for_phone(db: Session, phone: Optional[str]) -> Optional[Vendor]:
    """The travel partner with this phone number, while the team works with them."""
    full = full_phone(phone)
    if not full:
        return None
    rows = (
        db.query(Vendor)
        .filter(Vendor.kind == "b2b", Vendor.phone_key == full[-10:], Vendor.is_active.isnot(False))
        .all()
    )
    return next((v for v in rows if full_phone(v.phone) == full), None)


def partner_name_for(db: Session, phone: Optional[str]) -> Optional[str]:
    partner = partner_for_phone(db, phone)
    return partner.name if partner else None


def partner_names(db: Session) -> dict[str, str]:
    """{full phone: partner name}, to show who made a booking."""
    return {full_phone(p): name for p, name in db.query(Vendor.phone, Vendor.name).filter(Vendor.kind == "b2b").all() if full_phone(p)}


def account_ids(db: Session, vendor: Vendor) -> list:
    """Their account on the website (signed in with the same phone)."""
    phone = full_phone(vendor.phone)
    return [row[0] for row in db.query(User.user_id).filter(User.phone.in_([f"+{phone}", phone])).all()] if phone else []


def partner_bookings(db: Session, vendor: Vendor, booking_id=None) -> tuple[list[tuple], set[str]]:
    """Everything a partner booked: with their coupons, or in any way on their own account.

    Returns ([(booking, event, schedule, payment)], their coupon codes), newest first.
    Checkouts that were never paid are left out.
    """
    codes = {row[0] for row in db.query(Coupon.code).filter(Coupon.vendor_id == vendor.id).all()}
    query = (
        db.query(Booking, Event, EventSchedule)
        .outerjoin(Event, Event.event_id == Booking.event_id)
        .outerjoin(EventSchedule, EventSchedule.schedule_id == Booking.schedule_id)
        .filter(or_(Booking.coupon_code.in_(codes), Booking.user_id.in_(account_ids(db, vendor))))
        .filter(Booking.booking_status.in_(("CONFIRMED", "CANCELLED")))
        .order_by(Booking.created_at.desc())
    )
    if booking_id is not None:
        query = query.filter(Booking.booking_id == booking_id)
    rows = query.all()
    payments = {
        p.booking_id: p
        for p in db.query(Payment).filter(Payment.booking_id.in_([b.booking_id for b, _e, _s in rows])).order_by(Payment.id).all()
    } if rows else {}
    return [(b, e, s, payments.get(b.booking_id)) for b, e, s in rows], codes


def clean_traveller(name: Optional[str], phone: Optional[str]) -> tuple[str, str]:
    """The main person travelling, ready to save; 400 with a message the partner can read."""
    name = " ".join((name or "").split())
    if not name:
        raise HTTPException(status_code=400, detail="Enter the participant's name.")
    full = full_phone(phone)
    if not full or len(full) > 15 or (full.startswith("91") and len(full) != 12):
        raise HTTPException(status_code=400, detail=PHONE_HELP)
    return name[:120], f"+{full}"
