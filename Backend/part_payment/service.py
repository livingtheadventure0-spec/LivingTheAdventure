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


# ------------------------------------------------------------------
# Per event: follow the site switch, or turn it on/off just for one event,
# optionally with its own advance and due days.
# Stored as site_settings["part_payment_events"] = {event_uuid: {...}}.
# ------------------------------------------------------------------

EVENTS_KEY = "part_payment_events"
EVENT_MODES = ("default", "on", "off")


def get_event_overrides(db: Session) -> dict:
    row = db.get(SiteSetting, EVENTS_KEY)
    return dict(row.value) if row and isinstance(row.value, dict) else {}


def get_event_override(db: Session, event_id) -> dict:
    saved = get_event_overrides(db).get(str(event_id)) or {}
    mode = saved.get("mode") if saved.get("mode") in EVENT_MODES else "default"
    return {
        "mode": mode,
        "advance_per_person": int(saved["advance_per_person"]) if saved.get("advance_per_person") else None,
        "due_days_before": int(saved["due_days_before"]) if saved.get("due_days_before") else None,
    }


def save_event_override(db: Session, event_id, values: dict, by: Optional[str]) -> dict:
    row = db.get(SiteSetting, EVENTS_KEY)
    if not row:
        row = SiteSetting(key=EVENTS_KEY)
        db.add(row)
    current = dict(row.value) if isinstance(row.value, dict) else {}
    clean = {
        "mode": values.get("mode") if values.get("mode") in EVENT_MODES else "default",
        "advance_per_person": values.get("advance_per_person") or None,
        "due_days_before": values.get("due_days_before") or None,
    }
    if clean == {"mode": "default", "advance_per_person": None, "due_days_before": None}:
        current.pop(str(event_id), None)  # nothing special: just follow the site switch
    else:
        current[str(event_id)] = clean
    row.value = current  # new dict so the JSON column is saved
    row.updated_by = by
    db.commit()
    return get_event_override(db, event_id)


def settings_for_event(db: Session, event_id) -> dict:
    """The part-payment settings that apply to one event."""
    out = get_settings(db)
    if not event_id:
        return {**out, "source": "site"}
    override = get_event_override(db, event_id)
    if override["mode"] == "on":
        out["enabled"] = True
    elif override["mode"] == "off":
        out["enabled"] = False
    if override["advance_per_person"]:
        out["advance_per_person"] = override["advance_per_person"]
    if override["due_days_before"]:
        out["due_days_before"] = override["due_days_before"]
    out["source"] = "site" if override["mode"] == "default" and not (override["advance_per_person"] or override["due_days_before"]) else "event"
    return out


def partner_terms(coupon) -> Optional[dict]:
    """Part payment given to one travel partner on their coupon, or None."""
    if not coupon or not coupon.vendor_id or not coupon.part_advance:
        return None
    return {
        "enabled": True,
        "advance_per_person": int(coupon.part_advance),
        "due_days_before": int(coupon.part_due_days or DEFAULTS["due_days_before"]),
    }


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
