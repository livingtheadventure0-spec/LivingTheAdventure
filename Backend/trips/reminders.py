"""Trip reminders: make sure every traveller hears from us before a departure.

GET  /trip-reminders?days=7                 departures starting soon, with how many
                                            travellers got the WhatsApp / email reminder
GET  /trip-reminders/{schedule_id}/preview  the reminder email for one booking
POST /trip-reminders/{schedule_id}/email    email everyone going who hasn't had it yet

The WhatsApp message itself stays on the Trip calendar (it opens WhatsApp on
the admin's phone). Area: "bookings".
"""
from __future__ import annotations

import logging
import smtplib
import ssl
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from email.utils import make_msgid, parseaddr
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from admin.service.access import require_area
from authentication.model.model import User
from database.database import get_db
from event.model.model import Event
from payment.model.Booking import Booking
from payment.service.booking_email import CONTACT_EMAIL, _smtp_settings
from schedule.model.model import EventSchedule
from trips.api import GOING, _departure_detail, _departure_summary, _get_or_create_sheet, _parse_dt
from trips.model import TripSheet
from trips.reminder_email import build_reminder_email

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/trip-reminders", tags=["trips"])
ACCESS = require_area("bookings")
IST = timezone(timedelta(hours=5, minutes=30))  # India has no daylight saving


class EmailIn(BaseModel):
    booking_ids: Optional[list[str]] = None  # None = everyone going
    resend: bool = False  # also email people who already got it


@router.get("")
def reminders_due(days: int = Query(7, ge=1, le=30), db: Session = Depends(get_db), _: str = Depends(ACCESS)):
    # Trip times are written in India time; the server clock may be UTC.
    now = datetime.now(IST).replace(tzinfo=None)
    until = now + timedelta(days=days)
    rows = (
        db.query(EventSchedule, Event)
        .outerjoin(Event, Event.event_id == EventSchedule.event_id)
        .filter(EventSchedule.schedule_id.isnot(None))
        .all()
    )
    soon = []
    for schedule, event in rows:
        d = _departure_summary(schedule, event)
        start = _parse_dt(d["start_datetime"])
        pickup = _parse_dt(d["first_pickup_datetime"])
        begins = min(t for t in (start, pickup) if t) if (start or pickup) else None
        if begins and now <= begins <= until:
            d["begins_at"] = begins.isoformat(timespec="minutes")
            soon.append(d)
    if not soon:
        return {"days": days, "departures": []}

    ids = [uuid.UUID(d["schedule_id"]) for d in soon]
    going: dict[str, list] = {d["schedule_id"]: [] for d in soon}
    for r in (
        db.query(Booking.booking_id, Booking.schedule_id, Booking.number_of_people, Booking.booking_status, User.email)
        .outerjoin(User, User.user_id == Booking.user_id)
        .filter(Booking.schedule_id.in_(ids))
        .all()
    ):
        if (r.booking_status or "").upper() in GOING:
            going[str(r.schedule_id)].append((str(r.booking_id), r.number_of_people or 0, bool((r.email or "").strip())))
    sheets = {str(s.schedule_id): s for s in db.query(TripSheet).filter(TripSheet.schedule_id.in_(ids)).all()}

    out = []
    for d in soon:
        sheet = sheets.get(d["schedule_id"])
        notified = set((sheet.notified_booking_ids if sheet else None) or [])
        emailed = (sheet.emailed_booking_ids if sheet else None) or {}
        rows_ = going[d["schedule_id"]]
        reached = [b for b, _, _ in rows_ if b in notified or b in emailed]
        out.append({
            **d,
            "bookings": len(rows_),
            "people": sum(p for _, p, _ in rows_),
            "whatsapp_sent": sum(1 for b, _, _ in rows_ if b in notified),
            "emailed": sum(1 for b, _, _ in rows_ if b in emailed),
            "with_email": sum(1 for _, _, has in rows_ if has),
            "reached": len(reached),
            "coordinator_ready": bool(sheet and sheet.coordinator_name and sheet.coordinator_phone),
            "coordinator_name": sheet.coordinator_name if sheet else None,
        })
    out.sort(key=lambda d: d["begins_at"])
    return {"days": days, "departures": out}


@router.get("/{schedule_id}/preview")
def preview(schedule_id: str, booking_id: Optional[str] = None, db: Session = Depends(get_db), _: str = Depends(ACCESS)):
    trip = _departure_detail(db, schedule_id)
    going = [r for r in trip["roster"] if r["going"]]
    row = next((r for r in going if r["booking_id"] == booking_id), None) if booking_id else None
    row = row or next((r for r in going if r.get("email")), None) or (going[0] if going else None)
    if not row:
        row = {"booking_id": "", "name": "Sample Traveller", "people": 1, "pickup_uuid": (trip["pickups"][0]["pickup_uuid"] if trip["pickups"] else None)}
    subject, _, html_body = build_reminder_email(trip, row)
    return {"subject": subject, "html": html_body, "to_name": row.get("name"), "to_email": row.get("email")}


@contextmanager
def _smtp():
    """One mail-server connection for the whole batch."""
    settings = _smtp_settings()
    if not settings["user"] or not settings["password"]:
        raise HTTPException(status_code=503, detail="Email isn't set up on the server yet (SMTP settings are missing).")
    context = ssl.create_default_context()
    if settings["port"] == 465:
        server = smtplib.SMTP_SSL(settings["host"], settings["port"], context=context, timeout=20)
    else:
        server = smtplib.SMTP(settings["host"], settings["port"], timeout=20)
        server.starttls(context=context)
    try:
        server.login(settings["user"], settings["password"])
        yield server, settings
    finally:
        try:
            server.quit()
        except Exception:  # noqa: BLE001
            pass


@router.post("/{schedule_id}/email")
def email_travellers(schedule_id: str, payload: EmailIn, db: Session = Depends(get_db), _: str = Depends(ACCESS)):
    trip = _departure_detail(db, schedule_id)
    if not trip["sheet"]["ready"]:
        raise HTTPException(status_code=400, detail="Add the trip coordinator's name and phone first, so travellers know who to call.")

    going = [r for r in trip["roster"] if r["going"]]
    if payload.booking_ids is not None:
        wanted = set(payload.booking_ids)
        going = [r for r in going if r["booking_id"] in wanted]
    no_email = [r for r in going if not (r.get("email") or "").strip()]
    already = [r for r in going if r.get("emailed_at") and not payload.resend and r not in no_email]
    targets = [r for r in going if r not in no_email and r not in already]

    sent, failed = [], []
    if targets:
        with _smtp() as (server, settings):
            from_addr = parseaddr(settings["from"])[1] or settings["user"]
            for r in targets:
                try:
                    subject, text, html_body = build_reminder_email(trip, r)
                    msg = EmailMessage()
                    msg["Subject"] = subject
                    msg["From"] = settings["from"]
                    msg["To"] = r["email"].strip()
                    msg["Reply-To"] = CONTACT_EMAIL
                    msg["Message-ID"] = make_msgid(domain=from_addr.split("@")[-1] or "livingtheadventure.in")
                    msg.set_content(text)
                    msg.add_alternative(html_body, subtype="html")
                    server.send_message(msg, from_addr=from_addr, to_addrs=[r["email"].strip()])
                    sent.append(r["booking_id"])
                except Exception:  # noqa: BLE001 - one bad address must not stop the rest
                    logger.exception("Trip reminder to booking %s failed", r["booking_id"])
                    failed.append(r["name"])

    if sent:
        sheet = _get_or_create_sheet(db, schedule_id)
        stamp = datetime.now(timezone.utc).isoformat(timespec="minutes")
        sheet.emailed_booking_ids = {**(sheet.emailed_booking_ids or {}), **{b: stamp for b in sent}}
        db.commit()

    return {
        "sent": len(sent),
        "failed": failed,
        "no_email": [r["name"] for r in no_email],
        "already": len(already),
        "emailed_booking_ids": (_departure_detail(db, schedule_id)["sheet"]["emailed_booking_ids"]),
    }
