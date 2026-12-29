"""'Finish your booking' email.

Admin (area "bookings"):
    GET  /finish-booking/admin                    settings + unpaid tries of the last 7 days
    PUT  /finish-booking/admin/settings           on/off switch, how long to wait
    GET  /finish-booking/admin/{booking_id}/preview
    POST /finish-booking/admin/{booking_id}/send  email this person now
    PUT  /finish-booking/admin/{booking_id}/mark  contacted / hidden / back on the list (for the whole team)
Timer (AWS EventBridge every 15 min, see infra/stack.yaml):
    GET  /finish-booking/run                      sends the due emails when the switch is on.
         Safe to call by anyone: each person gets at most one email, and real
         work happens at most every 4 minutes.
"""
from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from admin.model.model import Admin
from admin.service.access import require_area
from database.database import get_db
from finish_booking.service import (
    LIST_DAYS,
    RUN_LIMIT,
    build_email,
    claim_run,
    due,
    get_settings,
    last_run,
    row_dict,
    save_settings,
    send_batch,
    tries,
    why_not,
)
from payment.model.Booking import Booking
from trips.reminders import _smtp

router = APIRouter(prefix="/finish-booking", tags=["bookings"])
ACCESS = require_area("bookings")


class SettingsIn(BaseModel):
    enabled: Optional[bool] = None
    wait_minutes: Optional[Literal[30, 60, 120, 180, 360]] = None


class MarkIn(BaseModel):
    status: Optional[Literal["CONTACTED", "HIDDEN"]] = None


def _find(db: Session, booking_id: str) -> dict:
    found = next((t for t in tries(db, hours=24 * LIST_DAYS) if t["booking_id"] == str(booking_id)), None)
    if not found:
        raise HTTPException(status_code=404, detail="This unpaid booking isn't in the last week's list.")
    return found


@router.get("/admin")
def overview(db: Session = Depends(get_db), _: str = Depends(ACCESS)):
    rows = tries(db, hours=24 * LIST_DAYS)
    return {
        "settings": get_settings(db),
        "last_run": last_run(db),
        "tries": [row_dict(t) for t in rows],
        "totals": {
            "emailed": sum(1 for t in rows if t["emailed_at"]),
            "paid_after_email": sum(1 for t in rows if t["paid_after_email"]),
        },
    }


@router.put("/admin/settings")
def update_settings(payload: SettingsIn, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    values = payload.model_dump(exclude_none=True)
    if not values:
        return get_settings(db)
    admin = db.query(Admin).filter(Admin.admin_id == admin_id).first()
    return save_settings(db, values, (admin.name or admin.email) if admin else None)


@router.get("/admin/{booking_id}/preview")
def preview(booking_id: str, db: Session = Depends(get_db), _: str = Depends(ACCESS)):
    t = _find(db, booking_id)
    subject, _, html_body = build_email(t)
    return {"subject": subject, "html": html_body, "to_name": t["name"]}


@router.post("/admin/{booking_id}/send")
def send_now(booking_id: str, db: Session = Depends(get_db), _: str = Depends(ACCESS)):
    t = _find(db, booking_id)
    reason = why_not(t)
    if reason:
        raise HTTPException(status_code=400, detail=f"Not sent: {reason.lower()}.")
    with _smtp() as smtp:
        sent, _failed = send_batch(db, [t], smtp)
    if not sent:
        raise HTTPException(status_code=502, detail="The email didn't go out. Please check the address and try again.")
    return row_dict(_find(db, booking_id))


@router.put("/admin/{booking_id}/mark")
def mark(booking_id: UUID, payload: MarkIn, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    booking = db.query(Booking).filter(Booking.booking_id == booking_id).first()
    if not booking:
        raise HTTPException(status_code=404, detail="This booking no longer exists.")
    admin = db.query(Admin).filter(Admin.admin_id == admin_id).first()
    booking.followup_status = payload.status
    booking.followup_at = datetime.utcnow() if payload.status else None
    booking.followup_by = (admin.name or admin.email) if admin and payload.status else None
    db.commit()
    return {k: getattr(booking, k) for k in ("followup_status", "followup_at", "followup_by")}


@router.get("/run")
def run(db: Session = Depends(get_db)):
    settings = get_settings(db)
    if not settings["enabled"]:
        return {"enabled": False, "sent": 0}
    if not claim_run(db):
        return {"enabled": True, "sent": 0, "skipped": "ran a moment ago"}
    people = due(db, settings)[:RUN_LIMIT]
    sent, failed = 0, []
    if people:
        with _smtp() as smtp:
            sent, failed = send_batch(db, people, smtp)
    return {"enabled": True, "sent": sent, "failed": failed}
