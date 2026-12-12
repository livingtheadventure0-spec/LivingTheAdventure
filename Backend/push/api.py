"""Customers switching phone notifications on and off (website)."""
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from authentication.service.service import get_current_user
from database.database import get_db
from payment.model.Booking import Booking
from payment.service.service import _confirmation_details
from push import service

router = APIRouter(prefix="/push", tags=["Notifications"])


class DeviceIn(BaseModel):
    token: str = Field(min_length=20, max_length=4096)
    # Allowed from a ticket: that booking's "Event booked" is sent to this device now.
    booking_id: UUID | None = None


@router.post("/devices")
def add_device(payload: DeviceIn, user=Depends(get_current_user), db: Session = Depends(get_db)):
    user_id = user.user_id
    service.save_device(db, user_id, payload.token)
    sent = 0
    if payload.booking_id:
        booking = db.query(Booking).filter(
            Booking.booking_id == payload.booking_id, Booking.user_id == user_id,
        ).first()
        if not booking:
            raise HTTPException(status_code=404, detail="Booking not found.")
        if str(booking.booking_status).upper() == "CONFIRMED":
            sent = service.send_booked(db, user_id, _confirmation_details(booking, user, db), token=payload.token)
    return {"saved": True, "sent": bool(sent)}


@router.post("/devices/remove")
def remove_device(payload: DeviceIn, user=Depends(get_current_user), db: Session = Depends(get_db)):
    service.remove_device(db, user.user_id, payload.token)
    return {"removed": True}
