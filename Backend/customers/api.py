"""Customer detail page: one customer's trips, payments, enquiries and a
private team note.

Admin:  GET /customers/{user_id}         area "customers"
        PUT /customers/{user_id}/note    area "customers"
"""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from admin.model.model import Admin
from admin.service.access import require_area
from authentication.model.model import User
from customers.model import CustomerNote
from database.database import get_db
from enquiries.model import Enquiry
from event.model.model import Event
from logs.model.model import SystemLogs
from payment.model.Booking import Booking
from payment.model.Payment import Payment
from schedule.model.model import EventSchedule

router = APIRouter(prefix="/customers", tags=["customers"])
ACCESS = require_area("customers")
PAID = {"CONFIRMED", "REFUNDED", "PARTIALLY_REFUNDED"}


class NoteIn(BaseModel):
    note: Optional[str] = Field(None, max_length=3000)


def _user_or_404(db: Session, user_id: str) -> User:
    try:
        uid = uuid.UUID(str(user_id))
    except ValueError:
        raise HTTPException(status_code=404, detail="Customer not found.")
    user = db.query(User).filter(User.user_id == uid).first()
    if not user:
        raise HTTPException(status_code=404, detail="Customer not found.")
    return user


def _phone_key(phone: Optional[str]) -> Optional[str]:
    digits = "".join(ch for ch in (phone or "") if ch.isdigit())
    return digits[-10:] if len(digits) >= 10 else None


def _parse(value) -> Optional[datetime]:
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value).replace("Z", "")).replace(tzinfo=None)
    except ValueError:
        return None


def _bookings(db: Session, user: User) -> list[dict]:
    rows = (
        db.query(Booking, Event, EventSchedule)
        .outerjoin(Event, Event.event_id == Booking.event_id)
        .outerjoin(EventSchedule, EventSchedule.schedule_id == Booking.schedule_id)
        .filter(Booking.user_id == user.user_id)
        .order_by(Booking.created_at.desc())
        .all()
    )
    payments = {
        p.booking_id: p
        for p in db.query(Payment).filter(Payment.booking_id.in_([b.booking_id for b, _, _ in rows])).all()
    } if rows else {}

    out = []
    for booking, event, schedule in rows:
        data = (schedule.schedule_data if schedule else {}) or {}
        basic = data.get("basic_details", {}) or {}
        pickup = next(
            (p for p in (data.get("pickups", []) or []) if str(p.get("pickup_uuid")) == str(booking.pickup_uuid)),
            {},
        )
        pay = payments.get(booking.booking_id)
        out.append({
            "booking_id": str(booking.booking_id),
            "schedule_id": str(booking.schedule_id),
            "event_title": event.title if event else "Deleted trip",
            "event_page_id": event.id if event else None,
            "event_location": event.location if event else None,
            "start_datetime": basic.get("start_datetime"),
            "end_datetime": basic.get("end_datetime"),
            "pickup_point": pickup.get("pickup_point"),
            "pickup_city": pickup.get("city_name"),
            "number_of_people": booking.number_of_people,
            "final_amount": booking.final_amount,
            "discount_amount": booking.discount_amount,
            "coupon_code": booking.coupon_code,
            "coupon_discount": booking.coupon_discount,
            "booking_status": booking.booking_status,
            "payment_status": pay.payment_status if pay else None,
            "payment_method": pay.payment_method if pay else None,
            "amount_paid": pay.amount_paid if pay else None,
            "refunded_amount": pay.refunded_amount if pay else None,
            "source": booking.source,
            "attended": booking.attended,
            "admin_note": booking.admin_note,
            "cancel_reason": booking.cancel_reason,
            "created_at": booking.created_at,
        })
    return out


def _enquiries(db: Session, user: User) -> list[dict]:
    key = _phone_key(user.phone)
    rows = db.query(Enquiry).filter(
        (Enquiry.user_id == user.user_id) | (Enquiry.phone.ilike(f"%{key}")) if key else (Enquiry.user_id == user.user_id)
    ).order_by(Enquiry.created_at.desc()).limit(50).all()
    return [
        {
            "id": e.id,
            "kind": e.kind,
            "status": e.status,
            "event_title": e.event_title,
            "subject": e.subject,
            "message": e.message,
            "admin_note": e.admin_note,
            "created_at": e.created_at,
        }
        for e in rows
        if e.user_id == user.user_id or _phone_key(e.phone) == key
    ]


def _summary(bookings: list[dict], now: datetime) -> dict:
    paid = [b for b in bookings if b["booking_status"] in PAID]
    confirmed = [b for b in bookings if b["booking_status"] == "CONFIRMED"]
    done = [b for b in confirmed if (_parse(b["end_datetime"]) or _parse(b["start_datetime"]) or now) < now and b["attended"] is not False]
    upcoming = [b for b in confirmed if (_parse(b["start_datetime"]) or now) >= now]
    total_paid = sum(b["amount_paid"] or 0 for b in paid)
    refunded = sum(b["refunded_amount"] or 0 for b in paid)
    return {
        "trips_done": len(done),
        "upcoming": len(upcoming),
        "no_shows": sum(1 for b in confirmed if b["attended"] is False),
        "cancelled": sum(1 for b in bookings if b["booking_status"] in {"REFUNDED", "PARTIALLY_REFUNDED", "CANCELLED"}),
        "people_brought": sum(b["number_of_people"] or 0 for b in confirmed),
        "total_paid": round(total_paid, 2),
        "refunded": round(refunded, 2),
        "net_spent": round(total_paid - refunded, 2),
        "unfinished_payments": sum(1 for b in bookings if b["booking_status"] not in PAID and b["booking_status"] != "CANCELLED"),
    }


def _note_dict(note: Optional[CustomerNote]) -> dict:
    return {
        "text": note.note if note else None,
        "by": note.updated_by if note else None,
        "at": note.updated_at if note else None,
    }


@router.get("/{user_id}")
def customer_detail(user_id: str, db: Session = Depends(get_db), _: str = Depends(ACCESS)):
    user = _user_or_404(db, user_id)
    bookings = _bookings(db, user)
    last_login = (
        db.query(func.max(SystemLogs.created_at))
        .filter(SystemLogs.user_id == user.user_id, SystemLogs.action == "USER_LOGIN")
        .scalar()
    )
    note = db.query(CustomerNote).filter(CustomerNote.user_id == user.user_id).first()
    return {
        "customer": {
            "user_id": str(user.user_id),
            "first_name": user.first_name,
            "last_name": user.last_name,
            "phone": user.phone,
            "email": user.email,
            "gender": user.gender,
            "is_active": user.is_active is not False,
            "is_verified": bool(user.is_verified),
            "created_at": user.created_at,
            "last_login": last_login,
        },
        "summary": _summary(bookings, datetime.now()),
        "bookings": bookings,
        "enquiries": _enquiries(db, user),
        "note": _note_dict(note),
    }


@router.put("/{user_id}/note")
def save_note(user_id: str, payload: NoteIn, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    user = _user_or_404(db, user_id)
    note = db.query(CustomerNote).filter(CustomerNote.user_id == user.user_id).first()
    if not note:
        note = CustomerNote(user_id=user.user_id)
        db.add(note)
    note.note = (payload.note or "").strip() or None
    admin = db.query(Admin).filter(Admin.admin_id == admin_id).first()
    note.updated_by = (admin.name or admin.email) if admin else None
    db.commit()
    db.refresh(note)
    return _note_dict(note)
