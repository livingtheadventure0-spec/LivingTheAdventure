"""Cancel requests: customers ask to cancel from their Profile; the team decides.

Website (signed-in customer):
    GET    /cancel-requests/mine                 my requests, keyed by booking
    GET    /cancel-requests/quote/{booking_id}   can I cancel, and what would I get back?
    POST   /cancel-requests                      send a request
    DELETE /cancel-requests/{booking_id}         take back a request still waiting
Admin (area "bookings"):
    GET    /cancel-requests/admin                requests (waiting first)
    POST   /cancel-requests/admin/{id}/approve   cancel the booking + refund (the normal admin cancel)
    POST   /cancel-requests/admin/{id}/decline   keep the booking, with a note to the customer

Refund policy (website Refund Policy page): 15+ days before the trip 90%,
7–14 days 50%, under 7 days nothing. Tours, peak expeditions and a few activities have
their own rules on their trip page: no amount is suggested there, the team works it out.
"""
from __future__ import annotations

import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from admin.service.access import load_admin, require_area
from authentication.model.model import User
from authentication.service.service import firebase_auth_dep
from cancel_requests.emails import customer_email, send, team_email
from cancel_requests.model import CancelRequest
from database.database import get_db
from event.model.model import Event
from payment.model.Booking import Booking
from payment.model.Payment import Payment
from payment.service.admin_actions import cancel_booking
from payment.service.booking_email import CONTACT_EMAIL
from payment.service.service import get_current_user
from schedule.model.model import EventSchedule

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/cancel-requests", tags=["cancel requests"])
ADMIN = require_area("bookings")
IST = timezone(timedelta(hours=5, minutes=30))
REASONS = ("Plans changed", "Health or injury", "Work or exams", "Weather worries", "Booked the wrong date", "Other")


# ------------------------------------------------------------------
# Policy
# ------------------------------------------------------------------

def has_own_rules(event: Optional[Event]) -> bool:
    """Is this trip's cancellation text different from the usual 15 / 7 day rule?"""
    if not event:
        return False
    text = (event.cancellation_policy_text or "").strip().lower()
    if text:
        return "15 days or more" not in text
    return (event.event_type or "").lower() in {"trip", "peak"}


def policy_percent(days_before: int) -> int:
    if days_before >= 15:
        return 90
    if days_before >= 7:
        return 50
    return 0


def _parse(value) -> Optional[datetime]:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=IST)  # saved as India time


def _uuid(value) -> uuid.UUID:
    try:
        return uuid.UUID(str(value))
    except ValueError:
        raise HTTPException(status_code=404, detail="Booking not found.")


def _context(db: Session, booking: Booking) -> dict:
    """Everything a request needs to know about one booking."""
    schedule = db.query(EventSchedule).filter(EventSchedule.schedule_id == booking.schedule_id).first()
    event = db.query(Event).filter(Event.event_id == booking.event_id).first()
    payment = db.query(Payment).filter(Payment.booking_id == booking.booking_id).first()
    basic = ((schedule.schedule_data if schedule else None) or {}).get("basic_details") or {}
    start = _parse(basic.get("start_datetime"))
    today = datetime.now(IST).date()
    days_before = (start.date() - today).days if start else None

    paid = float(payment.amount_paid or 0) if payment and payment.payment_status == "SUCCESS" else 0.0
    already = float(payment.refunded_amount or 0) if payment else 0.0
    own_rules = has_own_rules(event)
    percent = refund = None
    if not own_rules:
        percent = policy_percent(days_before) if days_before is not None else 0
        # Whole rupees (₹13,598, not ₹13,598.40), never more than is left to refund.
        refund = round(max(0.0, min(round(paid * percent / 100), paid - already)), 2)
    return {
        "booking": booking,
        "payment": payment,
        "event": event,
        "event_title": (event.title if event else None) or "Your trip",
        "start": start,
        "start_datetime": basic.get("start_datetime"),
        "end_datetime": basic.get("end_datetime"),
        "days_before": days_before,
        "amount_paid": round(paid, 2),
        "policy_percent": percent,
        "policy_refund": refund,
        "own_rules": own_rules,
        "paid_online": bool(payment and payment.payment_status == "SUCCESS" and payment.razorpay_payment_id),
    }


def _blocker(ctx: dict) -> Optional[str]:
    """Why this booking can't be cancelled from the website (None = it can)."""
    b = ctx["booking"]
    if (b.booking_status or "").upper() == "CANCELLED":
        return "This booking is already cancelled."
    if (b.booking_status or "").upper() != "CONFIRMED":
        return "Only a paid booking can be cancelled here. Message us on WhatsApp for help."
    if not ctx["start"]:
        return "We couldn't find the trip date. Message us on WhatsApp to cancel."
    if ctx["start"] <= datetime.now(IST):
        return "This trip has already started, so it can't be cancelled."
    return None


def _quote(ctx: dict) -> dict:
    return {
        "booking_id": str(ctx["booking"].booking_id),
        "can_cancel": _blocker(ctx) is None,
        "blocked_reason": _blocker(ctx),
        "days_before": ctx["days_before"],
        "amount_paid": ctx["amount_paid"],
        "policy_percent": ctx["policy_percent"],
        "policy_refund": ctx["policy_refund"],
        "own_rules": ctx["own_rules"],
        "reasons": list(REASONS),
    }


def _request_dict(r: CancelRequest) -> dict:
    return {
        "id": r.id,
        "booking_id": str(r.booking_id),
        "status": r.status,
        "reason": r.reason,
        "details": r.details,
        "days_before": r.days_before,
        "policy_percent": r.policy_percent,
        "policy_refund": r.policy_refund,
        "amount_paid": r.amount_paid,
        "refund_amount": r.refund_amount,
        "team_note": r.team_note,
        "handled_at": r.handled_at.isoformat() if r.handled_at else None,
        "created_at": r.created_at.isoformat() if r.created_at else None,
    }


def _own_booking(db: Session, user: User, booking_id) -> Booking:
    booking = db.query(Booking).filter(Booking.booking_id == _uuid(booking_id)).first()
    if not booking or booking.user_id != user.user_id:
        raise HTTPException(status_code=404, detail="Booking not found.")
    return booking


def _full_name(user: Optional[User]) -> Optional[str]:
    if not user:
        return None
    return " ".join(p.strip() for p in (user.first_name, user.last_name) if p and p.strip()) or None


def _email_info(ctx: dict, r: CancelRequest, user: Optional[User]) -> dict:
    return {
        "event_title": ctx["event_title"],
        "start_datetime": ctx["start_datetime"],
        "end_datetime": ctx["end_datetime"],
        "customer_name": _full_name(user),
        "customer_phone": user.phone if user else None,
        "days_before": r.days_before,
        "amount_paid": r.amount_paid,
        "policy_refund": r.policy_refund,
        "policy_percent": r.policy_percent,
        "reason": r.reason,
        "details": r.details,
        "refund_amount": r.refund_amount,
        "team_note": r.team_note,
    }


# ------------------------------------------------------------------
# Website
# ------------------------------------------------------------------

class RequestIn(BaseModel):
    booking_id: str
    reason: str = Field(..., max_length=60)
    details: Optional[str] = Field(None, max_length=1000)


@router.get("/mine")
def my_requests(decoded=Depends(firebase_auth_dep), db: Session = Depends(get_db)):
    user = get_current_user(decoded, db)
    rows = (
        db.query(CancelRequest)
        .filter(CancelRequest.user_id == user.user_id, CancelRequest.status != "WITHDRAWN")
        .order_by(CancelRequest.created_at)
        .all()
    )
    latest = {}
    for r in rows:  # newest wins
        latest[str(r.booking_id)] = _request_dict(r)
    return {"requests": list(latest.values())}


@router.get("/quote/{booking_id}")
def quote(booking_id: str, decoded=Depends(firebase_auth_dep), db: Session = Depends(get_db)):
    user = get_current_user(decoded, db)
    return _quote(_context(db, _own_booking(db, user, booking_id)))


@router.post("")
def send_request(payload: RequestIn, decoded=Depends(firebase_auth_dep), db: Session = Depends(get_db)):
    user = get_current_user(decoded, db)
    booking = _own_booking(db, user, payload.booking_id)
    ctx = _context(db, booking)
    blocked = _blocker(ctx)
    if blocked:
        raise HTTPException(status_code=400, detail=blocked)
    reason = payload.reason.strip()
    if reason not in REASONS:
        raise HTTPException(status_code=400, detail="Please choose a reason.")
    waiting = db.query(CancelRequest).filter(CancelRequest.booking_id == booking.booking_id, CancelRequest.status == "PENDING").first()
    if waiting:
        raise HTTPException(status_code=409, detail="You've already asked to cancel this booking. We'll reply soon.")

    r = CancelRequest(
        booking_id=booking.booking_id,
        user_id=user.user_id,
        reason=reason,
        details=(payload.details or "").strip() or None,
        status="PENDING",
        days_before=ctx["days_before"],
        policy_percent=ctx["policy_percent"],
        policy_refund=ctx["policy_refund"],
        amount_paid=ctx["amount_paid"],
    )
    db.add(r)
    db.commit()
    db.refresh(r)

    send(CONTACT_EMAIL, *team_email(_email_info(ctx, r, user)))
    return _request_dict(r)


@router.delete("/{booking_id}")
def withdraw(booking_id: str, decoded=Depends(firebase_auth_dep), db: Session = Depends(get_db)):
    user = get_current_user(decoded, db)
    booking = _own_booking(db, user, booking_id)
    r = db.query(CancelRequest).filter(CancelRequest.booking_id == booking.booking_id, CancelRequest.status == "PENDING").first()
    if r:
        r.status = "WITHDRAWN"
        r.handled_at = datetime.now(timezone.utc)
        r.handled_by = "Customer"
        db.commit()
    return {"ok": True}


# ------------------------------------------------------------------
# Admin
# ------------------------------------------------------------------

class ApproveIn(BaseModel):
    refund_amount: float = Field(0, ge=0)
    note: Optional[str] = Field(None, max_length=1000)


class DeclineIn(BaseModel):
    note: str = Field(..., min_length=1, max_length=1000)


def _admin_row(db: Session, r: CancelRequest, users: dict) -> dict:
    booking = db.query(Booking).filter(Booking.booking_id == r.booking_id).first()
    ctx = _context(db, booking) if booking else None
    user = users.get(r.user_id)
    row = _request_dict(r)
    row.update({
        "user_id": str(r.user_id),
        "customer_name": _full_name(user),
        "customer_phone": user.phone if user else None,
        "customer_email": user.email if user else None,
        "handled_by": r.handled_by,
    })
    if ctx:
        payment = ctx["payment"]
        row.update({
            "event_id": str(booking.event_id),
            "event_page_id": ctx["event"].id if ctx["event"] else None,
            "event_title": ctx["event_title"],
            "start_datetime": ctx["start_datetime"],
            "end_datetime": ctx["end_datetime"],
            "days_left_now": ctx["days_before"],
            "number_of_people": booking.number_of_people,
            "booking_status": booking.booking_status,
            "payment_status": payment.payment_status if payment else None,
            "paid_online": ctx["paid_online"],
            "refundable_now": round(max(0.0, ctx["amount_paid"] - float((payment.refunded_amount if payment else 0) or 0)), 2),
        })
    return row


@router.get("/admin")
def admin_list(
    status: Literal["PENDING", "DONE", "ALL"] = Query("ALL"),
    db: Session = Depends(get_db),
    _: str = Depends(ADMIN),
):
    q = db.query(CancelRequest).filter(CancelRequest.status != "WITHDRAWN")
    if status == "PENDING":
        q = q.filter(CancelRequest.status == "PENDING")
    elif status == "DONE":
        q = q.filter(CancelRequest.status.in_(["APPROVED", "DECLINED"]))
    rows = q.order_by(CancelRequest.created_at.desc()).limit(300).all()
    users = {u.user_id: u for u in db.query(User).filter(User.user_id.in_(list({r.user_id for r in rows}) or [uuid.uuid4()])).all()}
    out = [_admin_row(db, r, users) for r in rows]
    out.sort(key=lambda x: (x["status"] != "PENDING",))  # waiting first, newest first within
    counts = {
        "PENDING": db.query(CancelRequest).filter(CancelRequest.status == "PENDING").count(),
        "DONE": db.query(CancelRequest).filter(CancelRequest.status.in_(["APPROVED", "DECLINED"])).count(),
    }
    return {"requests": out, "counts": counts}


def _pending_or_404(db: Session, request_id: int) -> CancelRequest:
    r = db.query(CancelRequest).filter(CancelRequest.id == request_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Request not found.")
    if r.status != "PENDING":
        raise HTTPException(status_code=409, detail="This request has already been answered.")
    return r


@router.post("/admin/{request_id}/approve")
def approve(request_id: int, payload: ApproveIn, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    r = _pending_or_404(db, request_id)
    reason = f"Customer asked: {r.reason}" + (f" ({r.details[:150]})" if r.details else "")
    # The normal admin cancel: refunds through Razorpay when refund_amount > 0.
    cancel_booking(db=db, booking_id=str(r.booking_id), admin_id=admin_id, reason=reason, refund_amount=payload.refund_amount)

    admin = load_admin(db, admin_id)
    r.status = "APPROVED"
    r.refund_amount = round(payload.refund_amount or 0, 2)
    r.team_note = (payload.note or "").strip() or None
    r.handled_by = admin.name or admin.email
    r.handled_at = datetime.now(timezone.utc)
    db.commit()

    user = db.query(User).filter(User.user_id == r.user_id).first()
    booking = db.query(Booking).filter(Booking.booking_id == r.booking_id).first()
    emailed = bool(user and user.email) and send(user.email, *customer_email(_email_info(_context(db, booking), r, user), approved=True))
    users = {user.user_id: user} if user else {}
    return {**_admin_row(db, r, users), "customer_emailed": emailed}


@router.post("/admin/{request_id}/decline")
def decline(request_id: int, payload: DeclineIn, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    r = _pending_or_404(db, request_id)
    admin = load_admin(db, admin_id)
    r.status = "DECLINED"
    r.team_note = payload.note.strip()
    r.handled_by = admin.name or admin.email
    r.handled_at = datetime.now(timezone.utc)
    db.commit()

    user = db.query(User).filter(User.user_id == r.user_id).first()
    booking = db.query(Booking).filter(Booking.booking_id == r.booking_id).first()
    emailed = bool(user and user.email) and send(user.email, *customer_email(_email_info(_context(db, booking), r, user), approved=False))
    users = {user.user_id: user} if user else {}
    return {**_admin_row(db, r, users), "customer_emailed": emailed}
