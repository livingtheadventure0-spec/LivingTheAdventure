"""Checking a coupon code and working out how much it takes off.

Order of discounts: the trip's own group discount first, then the coupon on
what is left. The customer always pays at least ₹1 (Razorpay's minimum).
"""
from __future__ import annotations

import re
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from coupons.model import Coupon
from payment.model.Booking import Booking
from vendors.model import Vendor

IST = timezone(timedelta(hours=5, minutes=30))
USED_STATUSES = ("CONFIRMED",)  # cancelled bookings give the use back
CODE_RE = re.compile(r"^[A-Z0-9_-]{3,30}$")


def today_ist() -> date:
    return datetime.now(IST).date()


def normalize_code(value: Optional[str]) -> str:
    return re.sub(r"\s+", "", value or "").upper()


def money(value: float) -> str:
    value = round(float(value or 0), 2)
    return f"₹{value:,.0f}" if value == int(value) else f"₹{value:,.2f}"


def fmt_day(value: date) -> str:
    return f"{value.day} {value.strftime('%b %Y')}"


def offer_text(coupon: Coupon) -> str:
    """Short words for the offer: "10% off (up to ₹1,000)" / "₹500 off"."""
    if coupon.discount_type == "percentage":
        text = f"{coupon.value:g}% off"
        if coupon.max_discount:
            text += f" (up to {money(coupon.max_discount)})"
        return text
    return f"{money(coupon.value)} off" + (" per person" if coupon.vendor_id else "")


def uses_by_code(db: Session, codes=None) -> dict[str, int]:
    query = db.query(Booking.coupon_code, func.count(Booking.id)).filter(
        Booking.coupon_code.isnot(None), Booking.booking_status.in_(USED_STATUSES)
    )
    if codes is not None:
        query = query.filter(Booking.coupon_code.in_(list(codes)))
    return {code: count for code, count in query.group_by(Booking.coupon_code).all()}


def coupon_amount(coupon: Coupon, amount: float, people: int = 1) -> float:
    """What the coupon takes off `amount` (already after any group discount)."""
    if amount <= 1:
        return 0.0
    if coupon.discount_type == "percentage":
        off = amount * float(coupon.value) / 100
        if coupon.max_discount:
            off = min(off, float(coupon.max_discount))
    else:
        off = float(coupon.value) * (people if coupon.vendor_id else 1)
    if coupon.vendor_id and off >= amount:
        return 0.0  # a commission as big as the price is a mistake: never sell the trip for ₹1
    off = min(off, amount - 1)  # always leave at least ₹1 to pay
    return round(max(off, 0.0), 2)


def check_coupon(
    db: Session,
    code: str,
    *,
    event_id,
    people: int,
    amount: float,
    user_id=None,
    today: Optional[date] = None,
) -> tuple[Coupon, float]:
    """Return (coupon, amount off) or raise 400 with a message the customer can read."""
    code = normalize_code(code)
    coupon = db.query(Coupon).filter(Coupon.code == code).first() if code else None
    if not coupon or not coupon.is_active:
        raise HTTPException(status_code=400, detail="This code isn't valid.")

    today = today or today_ist()
    if coupon.starts_on and today < coupon.starts_on:
        raise HTTPException(status_code=400, detail=f"This code starts on {fmt_day(coupon.starts_on)}.")
    if coupon.ends_on and today > coupon.ends_on:
        raise HTTPException(status_code=400, detail="This code has expired.")

    if not is_for_user(db, coupon, user_id):
        raise HTTPException(status_code=400, detail="This code isn't available on your account.")
    if coupon.event_ids and str(event_id) not in {str(e) for e in coupon.event_ids}:
        raise HTTPException(status_code=400, detail="This code doesn't work for this trip.")
    if coupon.min_people and people < coupon.min_people:
        raise HTTPException(status_code=400, detail=f"This code needs at least {coupon.min_people} people.")
    if coupon.min_amount and amount < float(coupon.min_amount):
        raise HTTPException(status_code=400, detail=f"This code needs a booking of at least {money(coupon.min_amount)}.")

    if coupon.max_uses is not None:
        if uses_by_code(db, [coupon.code]).get(coupon.code, 0) >= coupon.max_uses:
            raise HTTPException(status_code=400, detail="This code has been fully used.")
    if coupon.per_customer is not None and user_id is not None:
        mine = (
            db.query(func.count(Booking.id))
            .filter(
                Booking.coupon_code == coupon.code,
                Booking.user_id == user_id,
                Booking.booking_status.in_(USED_STATUSES),
            )
            .scalar()
        )
        if mine >= coupon.per_customer:
            raise HTTPException(status_code=400, detail="You've already used this code.")

    off = coupon_amount(coupon, amount, people)
    if off <= 0:
        raise HTTPException(status_code=400, detail="This code doesn't take anything off this booking.")
    return coupon, off


# ------------------------------------------------------------------
# Who a coupon is for
# ------------------------------------------------------------------

AUDIENCES = ("everyone", "booked_events", "reviewed", "past_customers", "new_customers", "selected")
AUDIENCE_LABELS = {
    "everyone": "Everyone",
    "booked_events": "People who booked these trips",
    "reviewed": "People who wrote a review",
    "past_customers": "Past customers",
    "new_customers": "New customers (first trip)",
    "selected": "Chosen customers",
    "b2b": "One travel partner",
}


def full_phone(phone: Optional[str]) -> Optional[str]:
    """Digits with the country code, so +91 and +1 numbers never match each other."""
    digits = re.sub(r"\D", "", phone or "").lstrip("0")
    if len(digits) == 10:  # typed without a country code = India
        return "91" + digits
    return digits if len(digits) > 10 else None


def b2b_client(db: Session, coupon: Coupon) -> Optional[Vendor]:
    """The travel partner this code belongs to, while the team still works with them."""
    return (
        db.query(Vendor)
        .filter(Vendor.id == coupon.vendor_id, Vendor.kind == "b2b", Vendor.is_active.isnot(False))
        .first()
    )


def audience_of(coupon: Coupon) -> str:
    if coupon.vendor_id:
        return "b2b"
    return coupon.audience if coupon.audience in AUDIENCES else "everyone"


def _uuids(values) -> list[uuid.UUID]:
    out = []
    for v in values or []:
        try:
            out.append(uuid.UUID(str(v)))
        except ValueError:
            pass
    return out


def _paid_user_ids(db: Session, event_ids=None) -> set[str]:
    q = db.query(Booking.user_id).filter(Booking.booking_status.in_(USED_STATUSES))
    if event_ids:
        q = q.filter(Booking.event_id.in_(_uuids(event_ids)))
    return {str(row[0]) for row in q.distinct().all() if row[0]}


def _reviewer_ids(db: Session) -> set[str]:
    from reviews.model import TripReview

    return {str(row[0]) for row in db.query(TripReview.user_id).distinct().all() if row[0]}


def audience_user_ids(db: Session, coupon: Coupon) -> Optional[set[str]]:
    """The customers this coupon is for, as user-id strings; None means everyone.
    (new_customers is "everyone except past customers": see is_for_user.)"""
    kind = audience_of(coupon)
    if kind == "b2b":
        from authentication.model.model import User

        client = b2b_client(db, coupon)
        phone = full_phone(client.phone) if client else None
        if not phone:
            return set()
        return {str(row[0]) for row in db.query(User.user_id).filter(User.phone.in_([f"+{phone}", phone])).all()}
    if kind == "booked_events":
        return _paid_user_ids(db, coupon.audience_event_ids or [])
    if kind == "reviewed":
        return _reviewer_ids(db)
    if kind == "past_customers":
        return _paid_user_ids(db)
    if kind == "selected":
        return {str(u) for u in (coupon.audience_user_ids or [])}
    return None


def is_for_user(db: Session, coupon: Coupon, user_id) -> bool:
    kind = audience_of(coupon)
    if kind == "everyone":
        return True
    if user_id is None:
        return False
    if kind == "new_customers":
        return str(user_id) not in _paid_user_ids(db)
    return str(user_id) in (audience_user_ids(db, coupon) or set())


def audience_count(db: Session, coupon: Coupon) -> Optional[int]:
    """How many customers can use it (None = everyone)."""
    from authentication.model.model import User

    kind = audience_of(coupon)
    if kind == "everyone":
        return None
    if kind == "new_customers":
        total = db.query(func.count(User.id)).scalar() or 0
        return max(total - len(_paid_user_ids(db)), 0)
    return len(audience_user_ids(db, coupon) or set())


def status_of(coupon: Coupon, uses: int, today: Optional[date] = None) -> str:
    today = today or today_ist()
    if not coupon.is_active:
        return "paused"
    if coupon.ends_on and today > coupon.ends_on:
        return "expired"
    if coupon.max_uses is not None and uses >= coupon.max_uses:
        return "used_up"
    if coupon.starts_on and today < coupon.starts_on:
        return "scheduled"
    return "active"
