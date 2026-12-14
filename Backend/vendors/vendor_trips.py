"""Trip dates run by a vendor: we sell the seats and pay the vendor a rate per person.

The rate is saved on each date, so a new rate never changes trips that are over.
To pay = people on confirmed bookings x rate. Payments are only a record: the team
pays the vendor outside the app and writes it down here, for one date or many together.

Area: "bookings".
"""
from __future__ import annotations

import uuid
from datetime import date
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from admin.service.access import require_area
from coupons.service import today_ist
from authentication.model.model import User
from database.database import get_db
from event.model.model import Event
from logs.service.service import create_user_action_log
from part_payment.service import balance_left
from payment.model.Booking import Booking
from payment.model.Payment import Payment
from schedule.model.model import EventSchedule
from trips.api import GOING, _admin_label, _clean, _departure_summary, _get_or_create_sheet, _phone_key
from trips.model import TripSheet
from vendors.model import Vendor, VendorEvent, VendorPayment, VendorTrip

router = APIRouter(prefix="/vendors/trips", tags=["vendors"])
ACCESS = require_area("bookings")


class TripsIn(BaseModel):
    schedule_ids: list[uuid.UUID] = Field(..., min_length=1, max_length=100)
    vendor_id: int
    rate: float = Field(..., gt=0, le=1_000_000, allow_inf_nan=False)
    note: Optional[str] = Field(None, max_length=1000)


class PaymentIn(BaseModel):
    amount: float = Field(..., gt=0, le=10_000_000, allow_inf_nan=False)
    paid_on: date
    method: Literal["UPI", "Bank transfer", "Cash", "Other"] = "UPI"
    note: Optional[str] = Field(None, max_length=300)


class TogetherIn(PaymentIn):
    """One payment for many dates of one vendor."""
    vendor_id: int
    schedule_ids: list[uuid.UUID] = Field(..., min_length=1, max_length=200)


class CoordinatorIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    phone: str = Field(..., min_length=10, max_length=30)


def _log(db: Session, admin_id: str, action: str, entity_id, text: str) -> None:
    try:
        create_user_action_log(db=db, user_id=admin_id, action=action, entity="VENDOR", entity_id=str(entity_id), description=text)
    except Exception:  # noqa: BLE001 - the change is saved; the log is a nicety
        db.rollback()


def _all(db: Session) -> list[dict]:
    rows = (
        db.query(VendorTrip, EventSchedule, Event)
        .outerjoin(EventSchedule, EventSchedule.schedule_id == VendorTrip.schedule_id)
        .outerjoin(Event, Event.event_id == VendorTrip.event_id)
        .all()
    )
    if not rows:
        return []
    ids = [t.schedule_id for t, _, _ in rows]

    sold: dict = {}
    for booking, payment in (
        db.query(Booking, Payment).outerjoin(Payment, Payment.booking_id == Booking.booking_id)
        .filter(Booking.schedule_id.in_(ids)).all()
    ):
        if (booking.booking_status or "").upper() not in GOING:
            continue
        s = sold.setdefault(booking.schedule_id, {"bookings": 0, "people": 0, "sales": 0.0, "customers_owe": 0.0})
        s["bookings"] += 1
        s["people"] += booking.number_of_people or 0
        s["sales"] += float(booking.final_amount or 0) - float((payment.refunded_amount if payment else 0) or 0)
        s["customers_owe"] += balance_left(booking, payment)

    paid: dict[int, list] = {}
    for p in db.query(VendorPayment).filter(VendorPayment.trip_id.in_([t.id for t, _, _ in rows])).order_by(VendorPayment.paid_on.desc(), VendorPayment.id.desc()).all():
        paid.setdefault(p.trip_id, []).append(
            {"id": p.id, "amount": p.amount, "paid_on": p.paid_on, "method": p.method, "batch_id": p.batch_id, "note": p.note, "added_by": p.added_by}
        )
    sheets = {s.schedule_id: s for s in db.query(TripSheet).filter(TripSheet.schedule_id.in_(ids)).all()}

    out = []
    for trip, schedule, event in rows:
        when = _departure_summary(schedule, event) if schedule else {}
        data = (schedule.schedule_data or {}) if schedule else {}
        prices = [p for p in (float(x.get("price_per_person") or 0) for x in data.get("pickups") or []) if p > 0]
        s = sold.get(trip.schedule_id, {"bookings": 0, "people": 0, "sales": 0.0, "customers_owe": 0.0})
        payments = paid.get(trip.id, [])
        to_pay = round(s["people"] * trip.rate, 2)
        total_paid = round(sum(p["amount"] for p in payments), 2)
        sheet = sheets.get(trip.schedule_id)
        out.append({
            "schedule_id": str(trip.schedule_id),
            "event_id": str(trip.event_id),
            "event_title": event.title if event else "Deleted event",
            "start_datetime": when.get("start_datetime"),
            "end_datetime": when.get("end_datetime"),
            "date_removed": schedule is None or str(schedule.status or "active").lower() == "cancelled",
            "vendor_id": trip.vendor_id,
            "rate": trip.rate,
            "note": trip.note,
            "prices": [min(prices), max(prices)] if prices else None,
            "bookings": s["bookings"],
            "people": s["people"],
            "sales": round(s["sales"], 2),  # what customers pay for these bookings
            "customers_owe": round(s["customers_owe"], 2),  # of that, still to come
            "to_pay": to_pay,
            "paid": total_paid,
            "left": round(to_pay - total_paid, 2),  # below 0 = paid ahead
            "payments": payments,
            "coordinator_name": sheet.coordinator_name if sheet else None,
            "coordinator_phone": sheet.coordinator_phone if sheet else None,
        })
    out.sort(key=lambda t: str(t["start_datetime"] or ""))
    return out


def _trip_or_404(db: Session, schedule_id: uuid.UUID, lock: bool = False) -> VendorTrip:
    query = db.query(VendorTrip).filter(VendorTrip.schedule_id == schedule_id)
    trip = (query.with_for_update() if lock else query).first()
    if not trip:
        raise HTTPException(status_code=404, detail="No vendor is set for this trip date.")
    return trip


def _has_payments(db: Session, trip: VendorTrip) -> bool:
    return db.query(VendorPayment.id).filter(VendorPayment.trip_id == trip.id).first() is not None


@router.get("")
def vendor_trips(db: Session = Depends(get_db), _: str = Depends(ACCESS)):
    return {"trips": _all(db)}


@router.put("")
def set_vendor_trips(payload: TripsIn, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    """Say who runs these dates, and our rate per person. Also changes the rate later."""
    vendor = db.query(Vendor).filter(Vendor.id == payload.vendor_id).first()
    if not vendor or vendor.kind != "vendor":
        raise HTTPException(status_code=400, detail="Choose a vendor.")
    wanted = set(payload.schedule_ids)
    schedules = db.query(EventSchedule).filter(EventSchedule.schedule_id.in_(wanted)).all()
    if len(schedules) != len(wanted):
        raise HTTPException(status_code=404, detail="One of these trip dates is not there any more.")
    current = {t.schedule_id: t for t in db.query(VendorTrip).filter(VendorTrip.schedule_id.in_(wanted)).with_for_update().all()}
    for schedule in schedules:
        trip = current.get(schedule.schedule_id)
        if not trip:
            trip = VendorTrip(schedule_id=schedule.schedule_id, event_id=schedule.event_id)
            db.add(trip)
        elif trip.vendor_id != vendor.id and _has_payments(db, trip):
            raise HTTPException(status_code=400, detail="A payment to the old vendor is saved on this date. Remove that payment first.")
        trip.vendor_id, trip.rate, trip.note = vendor.id, round(payload.rate, 2), _clean(payload.note)
    linked = {row[0] for row in db.query(VendorEvent.event_id).filter(VendorEvent.vendor_id == vendor.id).all()}
    db.add_all([VendorEvent(vendor_id=vendor.id, event_id=e) for e in {s.event_id for s in schedules} - linked])
    name = vendor.name
    try:
        db.commit()
    except IntegrityError:  # someone else set the same date at that moment
        db.rollback()
        raise HTTPException(status_code=409, detail="Someone else just changed this. Please try again.")
    _log(db, admin_id, "VENDOR_TRIP_SET", payload.vendor_id, f"{name} runs {len(wanted)} trip date(s) at ₹{payload.rate:g} per person")
    return {"trips": _all(db)}


def _bookings(db: Session, vendor_id: int) -> dict[str, list]:
    """The confirmed bookings on each date this vendor runs, for the message that goes with a payment."""
    out: dict[str, list] = {}
    for booking, user in (
        db.query(Booking, User).join(VendorTrip, VendorTrip.schedule_id == Booking.schedule_id)
        .outerjoin(User, User.user_id == Booking.user_id)
        .filter(VendorTrip.vendor_id == vendor_id).order_by(Booking.created_at).all()
    ):
        if (booking.booking_status or "").upper() not in GOING:
            continue
        name = " ".join(p for p in (user.first_name, user.last_name) if p).strip() if user else ""
        out.setdefault(str(booking.schedule_id), []).append({
            "booking_id": str(booking.booking_id),
            "people": booking.number_of_people or 0,
            "name": booking.traveller_name or name or "Customer",
        })
    return out


@router.get("/bookings/{vendor_id}")
def vendor_trip_bookings(vendor_id: int, db: Session = Depends(get_db), _: str = Depends(ACCESS)):
    return {"bookings": _bookings(db, vendor_id)}


@router.post("/pay-together", status_code=201)
def pay_together(payload: TogetherIn, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    """Write down one payment for many dates. Each date gets what is left on it, oldest first;
    money paid ahead on a chosen date is used first."""
    if payload.paid_on > today_ist():
        raise HTTPException(status_code=400, detail="The payment date can't be in the future.")
    amount, wanted = round(payload.amount, 2), set(payload.schedule_ids)
    trips = (
        db.query(VendorTrip).filter(VendorTrip.vendor_id == payload.vendor_id, VendorTrip.schedule_id.in_(wanted))
        .order_by(VendorTrip.id).with_for_update().all()
    )  # locked, so the same payment can't be saved twice at once
    if len(trips) != len(wanted):
        raise HTTPException(status_code=409, detail="One of these dates has changed. Close this and open it again.")
    ids = {str(t.schedule_id): t.id for t in trips}
    chosen = [t for t in _all(db) if t["schedule_id"] in ids]  # oldest trip first
    ahead = [(t, t["left"]) for t in chosen if t["left"] < 0]
    pool = round(amount - sum(left for _, left in ahead), 2)
    owed = round(sum(t["left"] for t in chosen if t["left"] > 0), 2)
    if amount <= 0 or pool > owed:
        most = round(owed + sum(left for _, left in ahead), 2)
        raise HTTPException(status_code=400, detail=f"Only ₹{max(most, 0):,.2f} is left to pay on these dates. Enter that or less.")
    parts = list(ahead)
    for t in chosen:
        part = round(min(pool, t["left"]), 2)
        if part > 0:
            parts.append((t, part))
            pool = round(pool - part, 2)
    batch, label = uuid.uuid4().hex, _admin_label(db, admin_id)
    db.add_all([
        VendorPayment(
            trip_id=ids[t["schedule_id"]], amount=part, paid_on=payload.paid_on, method=payload.method,
            note=_clean(payload.note), batch_id=batch, added_by=label,
        )
        for t, part in parts
    ])
    db.commit()
    _log(db, admin_id, "VENDOR_PAYMENT_ADDED", payload.vendor_id, f"Saved one vendor payment of ₹{amount:g} for {len(parts)} trip date(s) ({payload.method}, {payload.paid_on})")
    return {"trips": _all(db), "bookings": _bookings(db, payload.vendor_id), "batch_id": batch}


@router.delete("/payments/{payment_id}")
def remove_payment(payment_id: int, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    payment = db.query(VendorPayment).filter(VendorPayment.id == payment_id).first()
    if not payment:
        raise HTTPException(status_code=404, detail="This payment is not there any more.")
    trip = db.query(VendorTrip).filter(VendorTrip.id == payment.trip_id).first()
    # One payment for many dates goes as a whole.
    rows = db.query(VendorPayment).filter(VendorPayment.batch_id == payment.batch_id).all() if payment.batch_id else [payment]
    text = f"Removed a saved vendor payment of ₹{sum(p.amount for p in rows):g} ({payment.paid_on})"
    vendor_id = trip.vendor_id if trip else payment_id
    for row in rows:
        db.delete(row)
    db.commit()
    _log(db, admin_id, "VENDOR_PAYMENT_REMOVED", vendor_id, text)
    return {"trips": _all(db), "bookings": _bookings(db, vendor_id)}


@router.delete("/{schedule_id}")
def clear_vendor_trip(schedule_id: uuid.UUID, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    trip = _trip_or_404(db, schedule_id, lock=True)
    if _has_payments(db, trip):
        raise HTTPException(status_code=400, detail="Payments are saved on this date. Remove them first.")
    vendor_id = trip.vendor_id
    db.delete(trip)
    db.commit()
    _log(db, admin_id, "VENDOR_TRIP_CLEARED", vendor_id, "Took the vendor off a trip date")
    return {"trips": _all(db)}


@router.post("/{schedule_id}/payments", status_code=201)
def add_payment(schedule_id: uuid.UUID, payload: PaymentIn, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    """Write down money already paid to the vendor. No money moves here."""
    if payload.paid_on > today_ist():
        raise HTTPException(status_code=400, detail="The payment date can't be in the future.")
    if round(payload.amount, 2) <= 0:
        raise HTTPException(status_code=400, detail="Enter the amount paid.")
    trip = _trip_or_404(db, schedule_id, lock=True)  # so the vendor can't be changed at the same moment
    vendor_id = trip.vendor_id
    db.add(VendorPayment(
        trip_id=trip.id, amount=round(payload.amount, 2), paid_on=payload.paid_on, method=payload.method,
        note=_clean(payload.note), added_by=_admin_label(db, admin_id),
    ))
    db.commit()
    _log(db, admin_id, "VENDOR_PAYMENT_ADDED", vendor_id, f"Saved a vendor payment of ₹{payload.amount:g} ({payload.method}, {payload.paid_on})")
    return {"trips": _all(db)}


@router.put("/{schedule_id}/coordinator")
def set_coordinator(schedule_id: uuid.UUID, payload: CoordinatorIn, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    """The vendor's coordinator, saved in the trip's details, so customers get it in their reminder."""
    trip = _trip_or_404(db, schedule_id)
    vendor_id, name = trip.vendor_id, payload.name.strip()
    if not name or not _phone_key(payload.phone):
        raise HTTPException(status_code=400, detail="Enter the coordinator's name and a 10-digit phone number.")
    sheet = _get_or_create_sheet(db, str(schedule_id))
    sheet.coordinator_name, sheet.coordinator_phone = name, payload.phone.strip()
    sheet.updated_by = _admin_label(db, admin_id)
    db.commit()
    _log(db, admin_id, "TRIP_COORDINATOR_SET", vendor_id, f"Saved coordinator {name} on a vendor's trip")
    return {"trips": _all(db)}
