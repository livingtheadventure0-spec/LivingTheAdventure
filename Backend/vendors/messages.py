"""Chat between a travel partner and the team. Text only.

Partner's side: /partner/messages in vendors/partner_api.py.
Team's side (here), area "bookings":
  GET  /vendors/messages        every chat, newest first, with unread numbers
  GET  /vendors/{id}/messages   one chat; opening it marks the partner's messages read
  POST /vendors/{id}/messages   answer (also a phone notification, if they allowed those)
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from admin.service.access import load_admin, require_area
from database.database import get_db
from event.model.model import Event
from payment.model.Booking import Booking
from push.service import send_to_user
from vendors.model import PartnerMessage, Vendor
from vendors.partner import account_ids

router = APIRouter(prefix="/vendors", tags=["vendors"])
ACCESS = require_area("bookings")
SHOWN = 200  # newest messages of a chat


class MessageIn(BaseModel):
    body: str = Field(..., min_length=1, max_length=2000)
    booking_id: Optional[uuid.UUID] = None  # partner only: "About booking #…"


def chat(db: Session, vendor_id: int, *, for_team: bool) -> list[dict]:
    """The newest messages, oldest first. Marks the other side's messages as read."""
    rows = (
        db.query(PartnerMessage).filter(PartnerMessage.vendor_id == vendor_id)
        .order_by(PartnerMessage.id.desc()).limit(SHOWN).all()
    )[::-1]
    about = {
        b: (title, sid) for b, title, sid in db.query(Booking.booking_id, Event.title, Booking.schedule_id)
        .outerjoin(Event, Event.event_id == Booking.event_id)
        .filter(Booking.booking_id.in_([m.booking_id for m in rows if m.booking_id])).all()
    } if any(m.booking_id for m in rows) else {}
    out = [
        {
            "id": m.id,
            "from_partner": m.from_partner,
            "body": m.body,
            "created_at": m.created_at,
            "booking": {"booking_id": str(m.booking_id), "event_title": about[m.booking_id][0] or "Trip"} if m.booking_id in about else None,
            **({"admin_name": m.admin_name} if for_team else {}),
        }
        for m in rows
    ]
    unread = [m.id for m in rows if m.from_partner == for_team and not m.read_at]
    if unread:
        # Only the messages just shown: one that arrived meanwhile stays unread.
        db.query(PartnerMessage).filter(
            PartnerMessage.vendor_id == vendor_id, PartnerMessage.from_partner.is_(for_team),
            PartnerMessage.read_at.is_(None), PartnerMessage.id <= max(unread),
        ).update({"read_at": datetime.now(timezone.utc)}, synchronize_session=False)
        db.commit()
    return out


def add_message(db: Session, vendor_id: int, body: str, **values) -> None:
    body = body.strip()
    if not body:
        raise HTTPException(status_code=400, detail="Write a message first.")
    db.add(PartnerMessage(vendor_id=vendor_id, body=body, **values))
    db.commit()


def _partner_or_404(db: Session, vendor_id: int) -> Vendor:
    vendor = db.query(Vendor).filter(Vendor.id == vendor_id, Vendor.kind == "b2b").first()
    if not vendor:
        raise HTTPException(status_code=404, detail="Travel partner not found.")
    return vendor


@router.get("/messages")
def all_chats(db: Session = Depends(get_db), _: str = Depends(ACCESS)):
    last_ids = dict(db.query(PartnerMessage.vendor_id, func.max(PartnerMessage.id)).group_by(PartnerMessage.vendor_id).all())
    last = {m.vendor_id: m for m in db.query(PartnerMessage).filter(PartnerMessage.id.in_(last_ids.values())).all()} if last_ids else {}
    unread = dict(
        db.query(PartnerMessage.vendor_id, func.count(PartnerMessage.id))
        .filter(PartnerMessage.from_partner.is_(True), PartnerMessage.read_at.is_(None))
        .group_by(PartnerMessage.vendor_id).all()
    )
    partners = [v for v in db.query(Vendor).filter(Vendor.kind == "b2b").all() if v.is_active is not False or v.id in last]
    partners.sort(key=lambda v: (-last_ids.get(v.id, 0), v.name.lower()))
    return {"chats": [
        {
            "vendor_id": v.id,
            "name": v.name,
            "phone": v.phone,
            "is_active": v.is_active is not False,
            "unread": unread.get(v.id, 0),
            "last": {"body": last[v.id].body[:140], "from_partner": last[v.id].from_partner, "created_at": last[v.id].created_at} if v.id in last else None,
        }
        for v in partners
    ]}


@router.get("/{vendor_id}/messages")
def one_chat(vendor_id: int, db: Session = Depends(get_db), _: str = Depends(ACCESS)):
    _partner_or_404(db, vendor_id)
    return {"messages": chat(db, vendor_id, for_team=True)}


@router.post("/{vendor_id}/messages", status_code=201)
def answer(vendor_id: int, payload: MessageIn, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    vendor = _partner_or_404(db, vendor_id)
    if vendor.is_active is False:
        raise HTTPException(status_code=400, detail="This partner is turned off, so they can't read messages.")
    admin = load_admin(db, admin_id)
    add_message(db, vendor_id, payload.body, from_partner=False, admin_name=admin.name or admin.email)
    text = " ".join(payload.body.split())
    send_to_user(
        db, account_ids(db, vendor), title="Message from Living The Adventure",
        body=text if len(text) <= 140 else f"{text[:139]}…", url="/partner?tab=messages", tag="partner-message",
    )
    return {"messages": chat(db, vendor_id, for_team=True)}
