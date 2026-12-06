"""Payment receipts (PDF).

Customer:  GET /receipts/{booking_id}            own booking, once something is paid
Admin:     GET /receipts/admin/settings          business details printed on receipts
           PUT /receipts/admin/settings
           GET /receipts/admin/{booking_id}      any booking (area "bookings")
"""
from __future__ import annotations

from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from admin.model.model import Admin
from admin.service.access import require_area
from authentication.service.service import firebase_auth_dep
from database.database import get_db
from payment.model.Booking import Booking
from payment.model.Payment import Payment
from payment.service.service import get_current_user
from receipts.service import build_pdf, filename, get_settings, is_paid, receipt_data, save_settings

router = APIRouter(prefix="/receipts", tags=["receipts"])
ACCESS = require_area("bookings")
NOT_PAID = "The receipt is ready once a payment is made for this booking."


class SettingsIn(BaseModel):
    business_name: Optional[str] = Field(None, max_length=80)
    address: Optional[str] = Field(None, max_length=200)
    phone: Optional[str] = Field(None, max_length=30)
    email: Optional[str] = Field(None, max_length=80)
    gstin: Optional[str] = Field(None, pattern=r"^$|^[0-9]{2}[A-Za-z0-9]{13}$")
    note: Optional[str] = Field(None, max_length=300)


def _pdf_response(db: Session, booking: Booking) -> Response:
    payment = db.query(Payment).filter(Payment.booking_id == booking.booking_id).order_by(Payment.id.desc()).first()
    if not is_paid(payment):
        raise HTTPException(status_code=409, detail=NOT_PAID)
    data = receipt_data(db, booking, payment)
    return Response(
        content=build_pdf(data),
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename(data)}"',
            "Cache-Control": "private, no-store",
        },
    )


@router.get("/admin/settings")
def read_settings(db: Session = Depends(get_db), _: str = Depends(ACCESS)):
    return get_settings(db)


@router.put("/admin/settings")
def update_settings(payload: SettingsIn, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    values = payload.model_dump(exclude_none=True)
    if "business_name" in values and not values["business_name"].strip():
        raise HTTPException(status_code=422, detail="Business name can't be empty.")
    admin = db.query(Admin).filter(Admin.admin_id == admin_id).first()
    return save_settings(db, values, (admin.name or admin.email) if admin else None)


@router.get("/admin/{booking_id}")
def admin_receipt(booking_id: UUID, db: Session = Depends(get_db), _: str = Depends(ACCESS)):
    booking = db.query(Booking).filter(Booking.booking_id == booking_id).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found.")
    return _pdf_response(db, booking)


@router.get("/{booking_id}")
def my_receipt(booking_id: UUID, decoded=Depends(firebase_auth_dep), db: Session = Depends(get_db)):
    user = get_current_user(decoded, db)
    booking = db.query(Booking).filter(Booking.booking_id == booking_id, Booking.user_id == user.user_id).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found.")
    return _pdf_response(db, booking)
