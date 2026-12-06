"""Pay part now, rest later.

The team turns it on in admin and sets the advance per person and how many
days before the trip the rest is due. At checkout the customer can pay the
advance; the booking is confirmed straight away and the balance is paid later
from their Profile (or recorded in admin if paid by cash / UPI).

Money is kept on the one Payment row of the booking:
  amount_paid      = everything paid so far (advance, then + balance)
  balance_*        = the second (balance) payment
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Optional

from sqlalchemy.orm import Session

from part_payment.model import SiteSetting

IST = timezone(timedelta(hours=5, minutes=30))
KEY = "part_payment"
DEFAULTS = {"enabled": False, "advance_per_person": 1000, "due_days_before": 7}
MIN_BALANCE = 100  # below this it's simpler to pay in full


def today_ist() -> date:
    return datetime.now(IST).date()


def get_settings(db: Session) -> dict:
    row = db.get(SiteSetting, KEY)
    value = row.value if row and isinstance(row.value, dict) else {}
    out = {**DEFAULTS, **{k: value[k] for k in DEFAULTS if k in value}}
    out["enabled"] = bool(out["enabled"])
    out["advance_per_person"] = int(out["advance_per_person"])
    out["due_days_before"] = int(out["due_days_before"])
    return out


def save_settings(db: Session, values: dict, by: Optional[str]) -> dict:
    row = db.get(SiteSetting, KEY)
    if not row:
        row = SiteSetting(key=KEY)
        db.add(row)
    row.value = {**get_settings(db), **values}
    row.updated_by = by
    db.commit()
    return get_settings(db)


def _start_date(start_datetime) -> Optional[date]:
    if not start_datetime:
        return None
    try:
        return datetime.fromisoformat(str(start_datetime).replace("Z", "+00:00")).date()
    except ValueError:
        return None


def plan_for(settings: dict, start_datetime, final_amount: float, people: int) -> Optional[dict]:
    """The part-payment offer for one booking, or None if it can't be offered
    (switched off, trip too soon, or the advance would be most of the price)."""
    if not settings.get("enabled"):
        return None
    start = _start_date(start_datetime)
    if not start:
        return None
    due_by = start - timedelta(days=int(settings["due_days_before"]))
    if due_by <= today_ist() + timedelta(days=1):
        return None  # trip is too close: pay in full
    advance = round(float(settings["advance_per_person"]) * int(people), 2)
    balance = round(float(final_amount) - advance, 2)
    if advance < 1 or balance < MIN_BALANCE:
        return None
    return {"advance": advance, "balance": balance, "due_by": due_by.isoformat()}


def balance_left(booking, payment) -> float:
    """How much of a part-paid booking is still to pay (0 if nothing)."""
    if (getattr(booking, "payment_plan", None) or "") != "PART":
        return 0.0
    if (booking.booking_status or "").upper() != "CONFIRMED" or not payment or payment.payment_status != "SUCCESS":
        return 0.0
    return round(max(0.0, float(booking.final_amount or 0) - float(payment.amount_paid or 0)), 2)


def balance_info(booking, payment) -> dict:
    """Fields the website and admin show for any booking."""
    plan = getattr(booking, "payment_plan", None) or "FULL"
    left = balance_left(booking, payment)
    due = getattr(booking, "balance_due_by", None)
    return {
        "payment_plan": plan,
        "advance_amount": getattr(booking, "advance_amount", None),
        "balance_due": left,
        "balance_due_by": due.isoformat() if due else None,
        "balance_overdue": bool(left > 0 and due and due < today_ist()),
        "balance_paid_at": payment.balance_paid_at.isoformat() if payment and getattr(payment, "balance_paid_at", None) else None,
        "balance_method": getattr(payment, "balance_method", None) if payment else None,
    }
