"""Seat alerts: "Notify me" on a full trip date.

Website (signed-in customer):
    GET    /seat-alerts/mine                 my active alerts (to show "You'll be notified")
    POST   /seat-alerts                      join the waitlist for a full date
    DELETE /seat-alerts/{schedule_id}        stop the alert
Admin (area "bookings"):
    GET    /seat-alerts/admin                who is waiting, per date
    POST   /seat-alerts/admin/{schedule_id}/notify   email everyone still waiting now

When the team opens seats again on a date (Events → edit the date's seats),
everyone still waiting is emailed automatically: see notify_waiting().
"""
from __future__ import annotations

import logging
import re
import uuid
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from email.utils import make_msgid, parseaddr
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from admin.service.access import require_area
from authentication.model.model import User
from authentication.service.service import firebase_auth_dep
from database.database import get_db
from event.model.model import Event
from payment.model.Booking import Booking
from payment.service.booking_email import CONTACT_EMAIL
from payment.service.service import get_current_user
from schedule.booking_window import CLOSED_MESSAGE, booking_closed
from schedule.model.model import EventSchedule
from seat_alerts.email import build_seat_alert_email
from seat_alerts.model import SeatAlert
from trips.reminders import _smtp

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/seat-alerts", tags=["seat alerts"])
ADMIN = require_area("bookings")
IST = timezone(timedelta(hours=5, minutes=30))
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")


# ------------------------------------------------------------------
# Helpers
# ------------------------------------------------------------------

def _uuid(value: str) -> uuid.UUID:
    try:
        return uuid.UUID(str(value))
    except ValueError:
        raise HTTPException(status_code=404, detail="Trip date not found.")


def _start(schedule: EventSchedule) -> Optional[datetime]:
    value = ((schedule.schedule_data or {}).get("basic_details") or {}).get("start_datetime")
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=IST)  # saved as India time


def seats_of(schedule: EventSchedule) -> Optional[int]:
    seats = ((schedule.schedule_data or {}).get("capacity_pricing") or {}).get("seats_available")
    try:
        return int(seats) if seats is not None and seats != "" else None
    except (TypeError, ValueError):
        return None


def _upcoming(schedule: EventSchedule) -> bool:
    start = _start(schedule)
    active = str(schedule.status or "active").lower() == "active"
    return active and bool(start) and start > datetime.now(IST)


def _schedule_or_404(db: Session, schedule_id: str) -> EventSchedule:
    schedule = db.query(EventSchedule).filter(EventSchedule.schedule_id == _uuid(schedule_id)).first()
    if not schedule:
        raise HTTPException(status_code=404, detail="Trip date not found.")
    return schedule


def _full_name(user: Optional[User]) -> Optional[str]:
    if not user:
        return None
    return " ".join(p.strip() for p in (user.first_name, user.last_name) if p and p.strip()) or None


def _alert_dict(a: SeatAlert) -> dict:
    return {
        "schedule_id": str(a.schedule_id),
        "event_id": str(a.event_id),
        "people": a.people,
        "email": a.email,
        "notified_at": a.notified_at.isoformat() if a.notified_at else None,
        "created_at": a.created_at.isoformat() if a.created_at else None,
    }


def _booked_user_ids(db: Session, schedule_id) -> set:
    rows = (
        db.query(Booking.user_id)
        .filter(Booking.schedule_id == schedule_id, Booking.booking_status == "CONFIRMED")
        .all()
    )
    return {r.user_id for r in rows}


def notify_waiting(db: Session, schedule: EventSchedule) -> dict:
    """Email everyone still waiting on this date, if it has seats now.

    Each person gets one email (notified_at is set). People who have since
    booked this date are skipped. Raises HTTPException(503) if email isn't set up.
    """
    seats = seats_of(schedule)
    if not schedule.schedule_id or seats is None or seats <= 0 or not _upcoming(schedule) or booking_closed(schedule.schedule_data):
        return {"sent": 0, "failed": [], "seats": seats}

    booked = _booked_user_ids(db, schedule.schedule_id)
    waiting = [
        a for a in db.query(SeatAlert).filter(
            SeatAlert.schedule_id == schedule.schedule_id,
            SeatAlert.cancelled_at.is_(None),
            SeatAlert.notified_at.is_(None),
        ).order_by(SeatAlert.created_at).all()
        if a.user_id not in booked
    ]
    if not waiting:
        return {"sent": 0, "failed": [], "seats": seats}

    event = db.query(Event).filter(Event.event_id == schedule.event_id).first()
    users = {u.user_id: u for u in db.query(User).filter(User.user_id.in_([a.user_id for a in waiting])).all()}
    basic = (schedule.schedule_data or {}).get("basic_details") or {}

    sent, failed = [], []
    with _smtp() as (server, settings):
        from_addr = parseaddr(settings["from"])[1] or settings["user"]
        for a in waiting:
            user = users.get(a.user_id)
            try:
                subject, text, html_body = build_seat_alert_email(
                    name=(user.first_name if user else "") or "",
                    title=(event.title if event else None) or "your trip",
                    event_page_id=event.id if event else "",
                    schedule_id=str(schedule.schedule_id),
                    start=basic.get("start_datetime"),
                    end=basic.get("end_datetime"),
                    seats=seats,
                    people=a.people or 1,
                )
                msg = EmailMessage()
                msg["Subject"] = subject
                msg["From"] = settings["from"]
                msg["To"] = a.email
                msg["Reply-To"] = CONTACT_EMAIL
                msg["Message-ID"] = make_msgid(domain=from_addr.split("@")[-1] or "livingtheadventure.in")
                msg.set_content(text)
                msg.add_alternative(html_body, subtype="html")
                server.send_message(msg, from_addr=from_addr, to_addrs=[a.email])
                sent.append(a)
            except Exception:  # noqa: BLE001 - one bad address must not stop the rest
                logger.exception("Seat alert email %s failed", a.id)
                failed.append(_full_name(user) or a.email)

    if sent:
        now = datetime.now(timezone.utc)
        for a in sent:
            a.notified_at = now
        db.commit()
    return {"sent": len(sent), "failed": failed, "seats": seats}


def notify_after_schedule_change(db: Session, schedule: EventSchedule) -> None:
    """Called after the team saves a date: never lets an email problem break the save."""
    try:
        result = notify_waiting(db, schedule)
        if result["sent"]:
            logger.info("Seat alerts: emailed %s people for schedule %s", result["sent"], schedule.schedule_id)
    except Exception:  # noqa: BLE001
        db.rollback()
        logger.exception("Seat alerts for schedule %s could not be sent", schedule.schedule_id)


# ------------------------------------------------------------------
# Website
# ------------------------------------------------------------------

class AlertIn(BaseModel):
    schedule_id: str
    people: int = Field(1, ge=1, le=20)
    email: str = Field(..., max_length=200)


@router.get("/mine")
def my_alerts(decoded=Depends(firebase_auth_dep), db: Session = Depends(get_db)):
    user = get_current_user(decoded, db)
    rows = db.query(SeatAlert).filter(SeatAlert.user_id == user.user_id, SeatAlert.cancelled_at.is_(None)).all()
    return {"alerts": [_alert_dict(a) for a in rows]}


@router.post("")
def join_waitlist(payload: AlertIn, decoded=Depends(firebase_auth_dep), db: Session = Depends(get_db)):
    user = get_current_user(decoded, db)
    email = payload.email.strip().lower()
    if not EMAIL_RE.match(email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")

    schedule = _schedule_or_404(db, payload.schedule_id)
    if not _upcoming(schedule):
        raise HTTPException(status_code=400, detail="This trip date has already started or isn't running.")
    if booking_closed(schedule.schedule_data):
        raise HTTPException(status_code=400, detail=CLOSED_MESSAGE)
    seats = seats_of(schedule)
    if seats is None or seats > 0:
        raise HTTPException(status_code=409, detail="Seats are open on this date. You can book now.")
    if user.user_id in _booked_user_ids(db, schedule.schedule_id):
        raise HTTPException(status_code=400, detail="You've already booked this date.")

    alert = db.query(SeatAlert).filter(
        SeatAlert.user_id == user.user_id, SeatAlert.schedule_id == schedule.schedule_id,
    ).first()
    if not alert:
        alert = SeatAlert(user_id=user.user_id, schedule_id=schedule.schedule_id, event_id=schedule.event_id)
        db.add(alert)
    alert.email = email
    alert.people = payload.people
    alert.cancelled_at = None
    alert.notified_at = None  # waiting again (e.g. it filled up again after the last email)
    db.commit()
    db.refresh(alert)
    return _alert_dict(alert)


@router.delete("/{schedule_id}")
def leave_waitlist(schedule_id: str, decoded=Depends(firebase_auth_dep), db: Session = Depends(get_db)):
    user = get_current_user(decoded, db)
    alert = db.query(SeatAlert).filter(
        SeatAlert.user_id == user.user_id, SeatAlert.schedule_id == _uuid(schedule_id),
    ).first()
    if alert and not alert.cancelled_at:
        alert.cancelled_at = datetime.now(timezone.utc)
        db.commit()
    return {"ok": True}


# ------------------------------------------------------------------
# Admin
# ------------------------------------------------------------------

@router.get("/admin")
def waitlist(db: Session = Depends(get_db), _: str = Depends(ADMIN)):
    alerts = db.query(SeatAlert).filter(SeatAlert.cancelled_at.is_(None)).order_by(SeatAlert.created_at).all()
    if not alerts:
        return {"dates": []}

    schedule_ids = list({a.schedule_id for a in alerts})
    schedules = {s.schedule_id: s for s in db.query(EventSchedule).filter(EventSchedule.schedule_id.in_(schedule_ids)).all()}
    events = {e.event_id: e for e in db.query(Event).filter(Event.event_id.in_(list({a.event_id for a in alerts}))).all()}
    users = {u.user_id: u for u in db.query(User).filter(User.user_id.in_(list({a.user_id for a in alerts}))).all()}
    booked = {
        (r.user_id, r.schedule_id)
        for r in db.query(Booking.user_id, Booking.schedule_id).filter(
            Booking.schedule_id.in_(schedule_ids), Booking.booking_status == "CONFIRMED",
        ).all()
    }

    groups: dict = {}
    for a in alerts:
        schedule = schedules.get(a.schedule_id)
        if not schedule or not _upcoming(schedule):
            continue  # past or removed dates drop off the list
        if a.schedule_id not in groups:
            event = events.get(a.event_id)
            basic = (schedule.schedule_data or {}).get("basic_details") or {}
            groups[a.schedule_id] = {
                "schedule_id": str(a.schedule_id),
                "schedule_row_id": schedule.id,
                "event_id": str(a.event_id),
                "event_page_id": event.id if event else None,
                "event_title": (event.title if event else None) or "Trip",
                "start_datetime": basic.get("start_datetime"),
                "end_datetime": basic.get("end_datetime"),
                "seats": seats_of(schedule),
                "alerts": [],
            }
        user = users.get(a.user_id)
        groups[a.schedule_id]["alerts"].append({
            "id": a.id,
            "user_id": str(a.user_id),
            "name": _full_name(user),
            "phone": user.phone if user else None,
            "email": a.email,
            "people": a.people,
            "created_at": a.created_at.isoformat() if a.created_at else None,
            "notified_at": a.notified_at.isoformat() if a.notified_at else None,
            "booked": (a.user_id, a.schedule_id) in booked,
        })

    dates = list(groups.values())
    for d in dates:
        waiting = [x for x in d["alerts"] if not x["notified_at"] and not x["booked"]]
        d["waiting"] = len(waiting)
        d["people_waiting"] = sum(x["people"] or 1 for x in waiting)
        d["notified"] = sum(1 for x in d["alerts"] if x["notified_at"])
        d["booked"] = sum(1 for x in d["alerts"] if x["booked"])
    dates.sort(key=lambda d: d["start_datetime"] or "")
    return {"dates": dates}


@router.post("/admin/{schedule_id}/notify")
def notify_now(schedule_id: str, db: Session = Depends(get_db), _: str = Depends(ADMIN)):
    schedule = _schedule_or_404(db, schedule_id)
    seats = seats_of(schedule)
    if seats is None or seats <= 0:
        raise HTTPException(status_code=400, detail="This date is still full. Open some seats on the trip first (Events → edit the date).")
    if not _upcoming(schedule):
        raise HTTPException(status_code=400, detail="This date has already started.")
    if booking_closed(schedule.schedule_data):
        raise HTTPException(status_code=400, detail="Booking for this date is closed (1 hour before departure), so nobody can book the seats now.")
    return notify_waiting(db, schedule)
