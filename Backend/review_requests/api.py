"""'Rate your trip' email.

Admin (area "bookings"):
    GET  /review-requests/admin                         settings + trips that ended lately
    PUT  /review-requests/admin/settings                on/off switch, days after the trip
    GET  /review-requests/admin/{schedule_id}/preview   the email for one traveller
    POST /review-requests/admin/{schedule_id}/send      email everyone still waiting now
Vercel cron (daily, see vercel.json):
    GET  /review-requests/cron                          sends the automatic emails when the switch is on
"""
from __future__ import annotations

import hmac
import os
import uuid
from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from admin.model.model import Admin
from admin.service.access import require_area
from database.database import get_db
from review_requests.service import (
    AUTO_WINDOW_DAYS,
    build_email,
    ended_trips,
    get_settings,
    save_settings,
    send_batch,
    today_ist,
    trip_summary,
    waiting,
)
from trips.reminders import _smtp

router = APIRouter(prefix="/review-requests", tags=["reviews"])
ACCESS = require_area("bookings")
CRON_LIMIT = 40  # emails per daily run; the rest go the next day


class SettingsIn(BaseModel):
    enabled: Optional[bool] = None
    days_after: Optional[int] = Field(None, ge=1, le=7)


def _one_trip(db: Session, schedule_id: str) -> dict:
    try:
        sid = uuid.UUID(str(schedule_id))
    except ValueError:
        raise HTTPException(status_code=404, detail="Trip not found.")
    trips = ended_trips(db, schedule_id=sid)
    if not trips:
        raise HTTPException(status_code=404, detail="This trip hasn't ended yet, or ended too long ago.")
    return trips[0]


@router.get("/admin")
def overview(db: Session = Depends(get_db), _: str = Depends(ACCESS)):
    settings = get_settings(db)
    trips = [trip_summary(t, settings) for t in ended_trips(db)]
    return {
        "settings": settings,
        "today": today_ist().isoformat(),
        "auto_window_days": AUTO_WINDOW_DAYS,
        "trips": trips,
        "totals": {
            "emailed": sum(t["emailed"] for t in trips),
            "reviewed": sum(t["reviewed"] for t in trips),
            "waiting": sum(t["waiting"] for t in trips),
        },
    }


@router.put("/admin/settings")
def update_settings(payload: SettingsIn, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    values = payload.model_dump(exclude_none=True)
    if not values:
        return get_settings(db)
    admin = db.query(Admin).filter(Admin.admin_id == admin_id).first()
    return save_settings(db, values, (admin.name or admin.email) if admin else None)


@router.get("/admin/{schedule_id}/preview")
def preview(schedule_id: str, db: Session = Depends(get_db), _: str = Depends(ACCESS)):
    trip = _one_trip(db, schedule_id)
    traveller = next((t for t in trip["travellers"] if t["email"]), None) or {
        "booking_id": str(uuid.UUID(int=0)), "name": "Sample Traveller", "email": None,
    }
    subject, _, html_body = build_email(trip, traveller)
    return {"subject": subject, "html": html_body, "to_name": traveller["name"]}


@router.post("/admin/{schedule_id}/send")
def send_now(schedule_id: str, db: Session = Depends(get_db), _: str = Depends(ACCESS)):
    trip = _one_trip(db, schedule_id)
    targets = waiting(trip)
    sent, failed = 0, []
    if targets:
        with _smtp() as smtp:
            sent, failed = send_batch(db, trip, targets, smtp)
    settings = get_settings(db)
    return {"sent": sent, "failed": failed, "trip": trip_summary(_one_trip(db, schedule_id), settings)}


def _cron_allowed(request: Request) -> bool:
    secret = os.getenv("CRON_SECRET") or ""
    header = request.headers.get("authorization") or ""
    if secret:
        return hmac.compare_digest(header, f"Bearer {secret}")
    # No CRON_SECRET set yet: only Vercel's own scheduler. Even if someone copies
    # this, it can only send each traveller the one email they'd get anyway.
    return (request.headers.get("user-agent") or "").startswith("vercel-cron")


@router.get("/cron")
def cron(request: Request, db: Session = Depends(get_db)):
    if not _cron_allowed(request):
        raise HTTPException(status_code=401, detail="Not allowed.")
    settings = get_settings(db)
    if not settings["enabled"]:
        return {"enabled": False, "sent": 0}

    today = today_ist()
    due = [
        t for t in ended_trips(db, within_days=AUTO_WINDOW_DAYS)
        if t["ended_on"] + timedelta(days=settings["days_after"]) <= today
    ]
    sent, failed, left = 0, [], 0
    jobs = [(trip, waiting(trip)) for trip in due]
    jobs = [(trip, people) for trip, people in jobs if people]
    if jobs:
        with _smtp() as smtp:
            for trip, people in jobs:
                room = CRON_LIMIT - sent
                if room <= 0:
                    left += len(people)
                    continue
                ok, bad = send_batch(db, trip, people[:room], smtp)
                sent += ok
                failed += bad
                left += max(0, len(people) - room)
    return {"enabled": True, "sent": sent, "failed": failed, "left_for_tomorrow": left}
