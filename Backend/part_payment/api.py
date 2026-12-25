"""Pay part now, rest later.

Website:  GET  /part-payment/settings[?event_id=]     (is it on, advance, due days; per event)
          POST /part-payment/{booking_id}/order        (Razorpay order for the balance)
          POST /part-payment/{booking_id}/verify       (check that payment, mark fully paid)
Admin:    PUT  /part-payment/settings                  area "bookings" (the on/off switch)
          GET/PUT /part-payment/event/{event_id}       area "events" or "bookings" (one event: same / on / off)
          GET  /part-payment/admin/events              area "events" or "bookings" (events with their own setting)
          GET  /part-payment/admin/due                 area "bookings" (who still owes money)
          POST /part-payment/admin/{booking_id}/remind area "bookings" (email a reminder)
          POST /part-payment/admin/{booking_id}/mark-paid  area "bookings" (paid by cash / UPI)
"""
from __future__ import annotations

import html
import logging
import re
import uuid
from datetime import datetime
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from admin.service.access import load_admin, require_area
from authentication.model.model import User
from authentication.service.service import firebase_auth_dep
from cancel_requests.emails import _page, _rows, rupees, send
from database.database import get_db
from event.model.model import Event
from payment.model.Booking import Booking
from payment.model.Payment import Payment
from payment.razorpay_client import get_razorpay_client, get_razorpay_key_id
from payment.service.booking_email import SITE_URL
from payment.service.service import get_current_user
from part_payment.service import (
    balance_info,
    balance_left,
    get_event_override,
    get_event_overrides,
    get_settings,
    save_event_override,
    save_settings,
    settings_for_event,
    today_ist,
)
from schedule.model.model import EventSchedule
from seat_alerts.email import display_title, trip_dates

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/part-payment", tags=["part payment"])
ADMIN = require_area("bookings")


class SettingsIn(BaseModel):
    enabled: bool
    advance_per_person: int = Field(..., ge=100, le=100000)
    due_days_before: int = Field(..., ge=1, le=60)


class EventSettingsIn(BaseModel):
    mode: Literal["default", "on", "off"] = "default"
    advance_per_person: Optional[int] = Field(None, ge=100, le=100000)
    due_days_before: Optional[int] = Field(None, ge=1, le=60)


class VerifyIn(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


class MarkPaidIn(BaseModel):
    method: Literal["CASH", "UPI", "BANK_TRANSFER", "OTHER"] = "UPI"
    note: Optional[str] = Field(None, max_length=300)


def _uuid(value) -> uuid.UUID:
    try:
        return uuid.UUID(str(value))
    except ValueError:
        raise HTTPException(status_code=404, detail="Booking not found.")


def _load(db: Session, booking_id, user_id=None):
    q = db.query(Booking).filter(Booking.booking_id == _uuid(booking_id))
    if user_id is not None:
        q = q.filter(Booking.user_id == user_id)
    booking = q.first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found.")
    payment = db.query(Payment).filter(Payment.booking_id == booking.booking_id).first()
    return booking, payment


def _details(db: Session, booking: Booking, payment: Payment) -> dict:
    event = db.query(Event).filter(Event.event_id == booking.event_id).first()
    schedule = db.query(EventSchedule).filter(EventSchedule.schedule_id == booking.schedule_id).first()
    basic = ((schedule.schedule_data if schedule else None) or {}).get("basic_details") or {}
    user = db.query(User).filter(User.user_id == booking.user_id).first()
    return {
        "booking": booking,
        "payment": payment,
        "user": user,
        "title": display_title(event.title if event else "Your trip"),
        "event_page_id": event.id if event else None,
        "start": basic.get("start_datetime"),
        "end": basic.get("end_datetime"),
    }


def _first(user: Optional[User]) -> str:
    return ((user.first_name if user else "") or "").split(" ")[0] or "Explorer"


def _due_text(d) -> str:
    return d.strftime("%a, %d %b %Y") if d else "before the trip"


def reminder_email(d: dict) -> tuple[str, str, str]:
    b, p = d["booking"], d["payment"]
    left = balance_left(b, p)
    dates = trip_dates(d["start"], d["end"])
    due = _due_text(b.balance_due_by)
    subject = f"Balance due for {d['title']}: {rupees(left)} by {due}"
    lead = f"Your seats for {d['title']} ({dates}) are booked. The balance of {rupees(left)} is due by {due}."
    items = [
        ("Trip", f"{d['title']}, {dates}"),
        ("Trip total", rupees(b.final_amount)),
        ("Paid so far", rupees(p.amount_paid)),
        ("Balance", rupees(left)),
        ("Due by", due),
    ]
    text = "\n".join([f"Hi {_first(d['user'])},", "", lead, "", *[f"{k}: {v}" for k, v in items], "",
                      f"Pay the balance from your profile: {SITE_URL}/profile", "", "Team Living The Adventure"])
    body = (
        f'<tr><td style="padding:28px 28px 4px;"><p style="margin:0;font-size:15px;color:#3f3f46;">Hi {html.escape(_first(d["user"]))},</p>'
        f'<p style="margin:10px 0 0;font-size:15px;line-height:1.6;color:#3f3f46;">{html.escape(lead)}</p></td></tr>'
        + _rows(items)
    )
    return subject, text, _page(subject, lead, "BALANCE DUE", body, (f"Pay {rupees(left)} now", f"{SITE_URL}/profile"))


def paid_email(d: dict) -> tuple[str, str, str]:
    dates = trip_dates(d["start"], d["end"])
    subject = f"Fully paid: {d['title']}"
    lead = f"We've received your balance payment. {d['title']} ({dates}) is now fully paid. See you on the trip!"
    items = [("Trip", f"{d['title']}, {dates}"), ("Total paid", rupees(d["payment"].amount_paid))]
    text = "\n".join([f"Hi {_first(d['user'])},", "", lead, "", *[f"{k}: {v}" for k, v in items], "",
                      f"Your ticket: {SITE_URL}/profile", "", "Team Living The Adventure"])
    body = (
        f'<tr><td style="padding:28px 28px 4px;"><p style="margin:0;font-size:15px;color:#3f3f46;">Hi {html.escape(_first(d["user"]))},</p>'
        f'<p style="margin:10px 0 0;font-size:15px;line-height:1.6;color:#3f3f46;">{html.escape(lead)}</p></td></tr>'
        + _rows(items)
    )
    return subject, text, _page(subject, lead, "FULLY PAID", body, ("See your ticket", f"{SITE_URL}/profile"))


def _email_user(d: dict, built: tuple[str, str, str]) -> bool:
    email = (d["user"].email if d["user"] else None) or ""
    return send(email, *built)


def _mark_paid(db: Session, booking: Booking, payment: Payment, *, method: str, payment_id=None, note=None):
    left = balance_left(booking, payment)
    payment.balance_amount = left
    payment.balance_method = method
    payment.balance_payment_id = payment_id
    payment.balance_note = (note or "").strip() or None
    payment.balance_paid_at = datetime.utcnow()
    payment.amount_paid = round(float(payment.amount_paid or 0) + left, 2)


# ------------------------------------------------------------------
# Settings (the on/off switch)
# ------------------------------------------------------------------


@router.get("/settings")
def read_settings(event_id: Optional[str] = None, db: Session = Depends(get_db)):
    """Site switch, or with ?event_id= the settings that apply to that event."""
    if event_id:
        return settings_for_event(db, _uuid(event_id))
    return get_settings(db)


EVENT_ADMIN = require_area("events", "bookings")


@router.get("/event/{event_id}")
def read_event_settings(event_id: str, _: str = Depends(EVENT_ADMIN), db: Session = Depends(get_db)):
    eid = _uuid(event_id)
    return {"override": get_event_override(db, eid), "site": get_settings(db), "effective": settings_for_event(db, eid)}


@router.put("/event/{event_id}")
def update_event_settings(event_id: str, payload: EventSettingsIn, admin_id: str = Depends(EVENT_ADMIN), db: Session = Depends(get_db)):
    eid = _uuid(event_id)
    if not db.query(Event.id).filter(Event.event_id == eid).first():
        raise HTTPException(status_code=404, detail="Event not found.")
    admin = load_admin(db, admin_id)
    override = save_event_override(db, eid, payload.model_dump(), admin.name or admin.email)
    return {"override": override, "site": get_settings(db), "effective": settings_for_event(db, eid)}


def _next_trip_prices(db: Session, event_ids, now) -> dict:
    """{event_id: (lowest, highest) price per person} of each event's next active trip."""
    from event.auto_state import _span

    best: dict = {}
    for schedule in db.query(EventSchedule).filter(EventSchedule.event_id.in_(list(event_ids))).all():
        if str(schedule.status or "active").lower() != "active":
            continue
        start, _ = _span(schedule)
        if not start or start <= now:
            continue
        values = []
        for pickup in (schedule.schedule_data or {}).get("pickups") or []:
            try:
                price = float((pickup or {}).get("price_per_person") or 0)
            except (TypeError, ValueError):
                continue
            if price > 0:
                values.append(price)
        if not values:
            continue
        current = best.get(schedule.event_id)
        if current is None or start < current[0]:
            best[schedule.event_id] = (start, min(values), max(values))
    return {k: (v[1], v[2]) for k, v in best.items()}


@router.get("/admin/events")
def list_event_settings(_: str = Depends(EVENT_ADMIN), db: Session = Depends(get_db)):
    """Every event that isn't archived, with its part-payment setting and next trip date."""
    from event.auto_state import _active_spans, _now_ist

    site = get_settings(db)
    overrides = get_event_overrides(db)
    events = (
        db.query(Event.event_id, Event.title, Event.event_type, Event.status, Event.state)
        .filter(Event.event_id.isnot(None), func.coalesce(Event.status, "") != "archived")
        .all()
    )
    spans = _active_spans(db, [e.event_id for e in events])
    now = _now_ist()
    prices = _next_trip_prices(db, [e.event_id for e in events], now)
    out = []
    for e in events:
        key = str(e.event_id)
        saved = overrides.get(key) or {}
        mode = saved.get("mode") if saved.get("mode") in ("default", "on", "off") else "default"
        advance = int(saved["advance_per_person"]) if saved.get("advance_per_person") else None
        days = int(saved["due_days_before"]) if saved.get("due_days_before") else None
        enabled = True if mode == "on" else False if mode == "off" else bool(site["enabled"])
        upcoming = sorted(start for start, _ in spans.get(e.event_id, []) if start > now)
        out.append({
            "event_id": key,
            "title": display_title(e.title),
            "event_type": e.event_type,
            "status": e.status,
            "state": e.state,
            "next_trip": upcoming[0].isoformat() if upcoming else None,
            "upcoming_dates": len(upcoming),
            # Price per person of the next trip (lowest and highest pickup price).
            "price_from": prices.get(e.event_id, (None, None))[0],
            "price_to": prices.get(e.event_id, (None, None))[1],
            "mode": mode,
            "advance_per_person": advance,
            "due_days_before": days,
            "custom": mode != "default" or bool(advance or days),
            "effective": {
                "enabled": enabled,
                "advance_per_person": advance or site["advance_per_person"],
                "due_days_before": days or site["due_days_before"],
            },
        })
    # Own setting first, then trips coming up soonest, then the rest by name.
    out.sort(key=lambda r: (not r["custom"], r["next_trip"] is None, r["next_trip"] or "", r["title"].lower()))
    return {"site": site, "events": out}


@router.put("/settings")
def update_settings(payload: SettingsIn, admin_id: str = Depends(ADMIN), db: Session = Depends(get_db)):
    admin = load_admin(db, admin_id)
    return save_settings(db, payload.model_dump(), admin.name or admin.email)


# ------------------------------------------------------------------
# Website: pay the rest
# ------------------------------------------------------------------


@router.post("/{booking_id}/order")
def balance_order(booking_id: str, decoded=Depends(firebase_auth_dep), db: Session = Depends(get_db)):
    user = get_current_user(decoded, db)
    booking, payment = _load(db, booking_id, user.user_id)
    left = balance_left(booking, payment)
    if left <= 0:
        raise HTTPException(status_code=400, detail="Nothing is left to pay on this booking.")
    try:
        order = get_razorpay_client().order.create({
            "amount": int(round(left * 100)),
            "currency": "INR",
            "receipt": f"bal-{str(booking.booking_id)[:30]}",
            "notes": {"booking_id": str(booking.booking_id), "kind": "balance"},
        })
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail="Couldn't start the payment. Please try again.") from exc
    payment.balance_order_id = order["id"]
    payment.balance_amount = left
    db.commit()
    return {
        "booking_id": str(booking.booking_id),
        "razorpay_order_id": order["id"],
        "razorpay_key": get_razorpay_key_id(),
        "amount": int(round(left * 100)),
        "currency": "INR",
    }


@router.post("/{booking_id}/verify")
def balance_verify(booking_id: str, payload: VerifyIn, decoded=Depends(firebase_auth_dep), db: Session = Depends(get_db)):
    user = get_current_user(decoded, db)
    booking, payment = _load(db, booking_id, user.user_id)
    if payment and payment.balance_paid_at:
        return {"success": True, **balance_info(booking, payment)}
    if not payment or not payment.balance_order_id or payment.balance_order_id != payload.razorpay_order_id:
        raise HTTPException(status_code=400, detail="This payment doesn't match the booking. Please try again.")
    left = balance_left(booking, payment)
    if left <= 0:
        raise HTTPException(status_code=400, detail="Nothing is left to pay on this booking.")
    if not re.fullmatch(r"pay_[A-Za-z0-9]+", payload.razorpay_payment_id):
        raise HTTPException(status_code=400, detail="Payment check failed. If money was taken, message us on WhatsApp.")
    client = get_razorpay_client()
    try:
        client.utility.verify_payment_signature({
            "razorpay_order_id": payment.balance_order_id,
            "razorpay_payment_id": payload.razorpay_payment_id,
            "razorpay_signature": payload.razorpay_signature,
        })
    except Exception as exc:  # noqa: BLE001
        # Not the end: Razorpay itself is asked next, and it has the final word.
        logger.warning("Booking %s: balance signature check failed (%s), asking Razorpay", booking.booking_id, type(exc).__name__)
    try:
        rp = client.payment.fetch(payload.razorpay_payment_id)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail="Couldn't confirm the payment with Razorpay. Please retry.") from exc
    if rp.get("order_id") != payment.balance_order_id or int(rp.get("amount", -1)) != int(round(left * 100)):
        raise HTTPException(status_code=400, detail="The payment amount doesn't match the balance.")
    if rp.get("status") != "captured":
        raise HTTPException(status_code=409, detail="The payment isn't complete yet. Please wait a minute and refresh.")

    _mark_paid(db, booking, payment, method="ONLINE", payment_id=payload.razorpay_payment_id)
    db.commit()
    try:
        _email_user(_details(db, booking, payment), paid_email(_details(db, booking, payment)))
    except Exception:  # noqa: BLE001
        logger.exception("Balance paid email failed")
    return {"success": True, **balance_info(booking, payment)}


# ------------------------------------------------------------------
# Admin
# ------------------------------------------------------------------


@router.get("/admin/due")
def admin_due(admin_id: str = Depends(ADMIN), db: Session = Depends(get_db)):
    rows = (
        db.query(Booking, Payment, User, Event, EventSchedule)
        .join(Payment, Payment.booking_id == Booking.booking_id)
        .outerjoin(User, User.user_id == Booking.user_id)
        .outerjoin(Event, Event.event_id == Booking.event_id)
        .outerjoin(EventSchedule, EventSchedule.schedule_id == Booking.schedule_id)
        .filter(Booking.payment_plan == "PART")
        .order_by(Booking.balance_due_by.asc().nullslast(), Booking.created_at.desc())
        .all()
    )
    due, paid = [], []
    for b, p, u, e, s in rows:
        basic = ((s.schedule_data if s else None) or {}).get("basic_details") or {}
        item = {
            "booking_id": str(b.booking_id),
            "short_id": str(b.booking_id).split("-")[0].upper(),
            "user_id": str(b.user_id) if b.user_id else None,
            "name": " ".join(x for x in ((u.first_name if u else None), (u.last_name if u else None)) if x) or None,
            "phone": u.phone if u else None,
            "email": u.email if u else None,
            "event_title": display_title(e.title if e else "Trip"),
            "start_datetime": basic.get("start_datetime"),
            "end_datetime": basic.get("end_datetime"),
            "people": b.number_of_people,
            "final_amount": b.final_amount,
            "amount_paid": p.amount_paid,
            "reminded_at": p.balance_reminded_at.isoformat() if p.balance_reminded_at else None,
            "balance_note": p.balance_note,
            **balance_info(b, p),
        }
        if item["balance_due"] > 0:
            due.append(item)
        elif p.balance_paid_at and (b.booking_status or "").upper() == "CONFIRMED":
            item["balance_amount"] = p.balance_amount
            paid.append(item)
    paid.sort(key=lambda x: x["balance_paid_at"] or "", reverse=True)
    return {
        "settings": get_settings(db),
        "today": today_ist().isoformat(),
        "due": due,
        "paid": paid[:20],
        "counts": {
            "due": len(due),
            "overdue": sum(1 for x in due if x["balance_overdue"]),
            "outstanding": round(sum(x["balance_due"] for x in due), 2),
        },
    }


@router.post("/admin/{booking_id}/remind")
def admin_remind(booking_id: str, admin_id: str = Depends(ADMIN), db: Session = Depends(get_db)):
    booking, payment = _load(db, booking_id)
    if balance_left(booking, payment) <= 0:
        raise HTTPException(status_code=400, detail="Nothing is left to pay on this booking.")
    d = _details(db, booking, payment)
    if not (d["user"] and d["user"].email):
        raise HTTPException(status_code=400, detail="This customer has no email. Call or WhatsApp them instead.")
    if not _email_user(d, reminder_email(d)):
        raise HTTPException(status_code=502, detail="The email couldn't be sent. Please try again, or WhatsApp them.")
    payment.balance_reminded_at = datetime.utcnow()
    db.commit()
    return {"reminded_at": payment.balance_reminded_at.isoformat()}


@router.post("/admin/{booking_id}/mark-paid")
def admin_mark_paid(booking_id: str, payload: MarkPaidIn, admin_id: str = Depends(ADMIN), db: Session = Depends(get_db)):
    booking, payment = _load(db, booking_id)
    if balance_left(booking, payment) <= 0:
        raise HTTPException(status_code=409, detail="This booking is already fully paid.")
    admin = load_admin(db, admin_id)
    note = " · ".join(x for x in ((payload.note or "").strip(), f"by {admin.name or admin.email}") if x)
    _mark_paid(db, booking, payment, method=payload.method, note=note)
    db.commit()
    try:
        _email_user(_details(db, booking, payment), paid_email(_details(db, booking, payment)))
    except Exception:  # noqa: BLE001
        logger.exception("Balance paid email failed")
    return {"success": True, **balance_info(booking, payment)}
