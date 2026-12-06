"""Checking a coupon code and working out how much it takes off.

Order of discounts: the trip's own group discount first, then the coupon on
what is left. The customer always pays at least ₹1 (Razorpay's minimum).
"""
from __future__ import annotations

import re
from datetime import date, datetime, timedelta, timezone
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from coupons.model import Coupon
from payment.model.Booking import Booking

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
    return f"{money(coupon.value)} off"


def uses_by_code(db: Session, codes=None) -> dict[str, int]:
    query = db.query(Booking.coupon_code, func.count(Booking.id)).filter(
        Booking.coupon_code.isnot(None), Booking.booking_status.in_(USED_STATUSES)
    )
    if codes is not None:
        query = query.filter(Booking.coupon_code.in_(list(codes)))
    return {code: count for code, count in query.group_by(Booking.coupon_code).all()}


def coupon_amount(coupon: Coupon, amount: float) -> float:
    """What the coupon takes off `amount` (already after any group discount)."""
    if amount <= 1:
        return 0.0
    if coupon.discount_type == "percentage":
        off = amount * float(coupon.value) / 100
        if coupon.max_discount:
            off = min(off, float(coupon.max_discount))
    else:
        off = float(coupon.value)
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

    off = coupon_amount(coupon, amount)
    if off <= 0:
        raise HTTPException(status_code=400, detail="This code doesn't take anything off this booking.")
    return coupon, off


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
