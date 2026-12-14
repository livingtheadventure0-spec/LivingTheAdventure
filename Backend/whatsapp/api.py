"""WhatsApp booking confirmations (admin, area "bookings").

GET  /whatsapp/admin           switch, whether the server is set up, recent sends
PUT  /whatsapp/admin/settings  turn on/off (only once the server is set up)
POST /whatsapp/admin/test      send a sample confirmation to one number
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from admin.model.model import Admin
from admin.service.access import require_area
from authentication.model.model import User
from database.database import get_db
from event.model.model import Event
from payment.model.Booking import Booking
from seat_alerts.email import display_title
from whatsapp.service import ACCEPTED, SENT, UNCLEAR, config, get_settings, missing, save_settings, send_template, to_number

router = APIRouter(prefix="/whatsapp", tags=["whatsapp"])
ACCESS = require_area("bookings")


class SettingsIn(BaseModel):
    enabled: bool


class TestIn(BaseModel):
    phone: str = Field(..., min_length=10, max_length=20)


@router.get("/admin")
def overview(db: Session = Depends(get_db), _: str = Depends(ACCESS)):
    rows = (
        db.query(Booking, User, Event)
        .outerjoin(User, User.user_id == Booking.user_id)
        .outerjoin(Event, Event.event_id == Booking.event_id)
        .filter(Booking.whatsapp_status.isnot(None))
        .order_by(Booking.whatsapp_sent_at.desc().nullslast())
        .limit(15)
        .all()
    )
    return {
        "settings": get_settings(db),
        "ready": not missing(),
        "missing": missing(),
        "provider": config()["provider"],
        "template": config()["campaign"] if config()["provider"] == "aisensy" else config()["template"],
        "recent": [
            {
                "booking_id": str(b.booking_id),
                "user_id": str(b.user_id) if b.user_id else None,
                "name": " ".join(p for p in ((u.first_name if u else None), (u.last_name if u else None)) if p) or (u.phone if u else None),
                "event_title": display_title(e.title) if e else "Trip",
                "sent_at": b.whatsapp_sent_at.isoformat(timespec="minutes") if b.whatsapp_sent_at else None,
                # Saved per message, so old rows keep their label if the provider changes.
                "result": {SENT: "sent", ACCEPTED: "accepted", UNCLEAR: "unclear"}.get(b.whatsapp_status, "failed"),
                "status": b.whatsapp_status,
            }
            for b, u, e in rows
        ],
    }


@router.put("/admin/settings")
def update_settings(payload: SettingsIn, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    if payload.enabled and missing():
        raise HTTPException(status_code=400, detail="Finish the WhatsApp setup first (the server settings are missing).")
    admin = db.query(Admin).filter(Admin.admin_id == admin_id).first()
    return save_settings(db, {"enabled": payload.enabled}, (admin.name or admin.email) if admin else None)


@router.post("/admin/test")
def send_test(payload: TestIn, _: str = Depends(ACCESS)):
    if missing():
        raise HTTPException(status_code=400, detail="Finish the WhatsApp setup first (the server settings are missing).")
    to = to_number(payload.phone)
    if not to:
        raise HTTPException(status_code=422, detail="Enter a mobile number with 10 digits.")
    result, info = send_template(to, ["Explorer", "Kalsubai Night Trek (test)", "Sat, 20 Dec 2026", "2 people", "₹3,000", "TEST1234"])
    if not result:
        raise HTTPException(status_code=502, detail=f"WhatsApp didn't send it: {info}")
    if result == UNCLEAR:
        raise HTTPException(status_code=502, detail=info)
    return {"result": result.lower(), "to": f"+{to}"}
