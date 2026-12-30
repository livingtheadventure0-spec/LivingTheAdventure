"""Trip calendar: every event date (departure), who is going, and the trip sheet
the team sends to customers before departure.

Area: "bookings" (the same people who can see customer contact details).
"""
from __future__ import annotations

import re
import uuid
from datetime import date, datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from admin.model.model import Admin
from admin.service.access import require_area
from authentication.model.model import User
from database.database import get_db
from event.model.model import Event
from logs.service.service import create_user_action_log
from payment.model.Booking import Booking
from part_payment.service import balance_left
from payment.model.Payment import Payment
from schedule.model.model import EventSchedule
from trips.model import TripCoordinator, TripSheet
from coupons.service import full_phone
from vendors.partner import partner_names

router = APIRouter(prefix="/trips", tags=["trips"])

GOING = {"CONFIRMED"}
SKIP = {"FAILED", "CANCELLED", "CANCELED", "REFUNDED", "EXPIRED"}

SHEET_FIELDS = (
    "coordinator_name", "coordinator_phone", "second_coordinator_name", "second_coordinator_phone",
    "vehicle_details", "driver_name", "driver_phone", "reporting_minutes", "emergency_contact",
    "things_to_carry", "instructions",
)


class TripSheetIn(BaseModel):
    coordinator_name: Optional[str] = Field(None, max_length=120)
    coordinator_phone: Optional[str] = Field(None, max_length=30)
    second_coordinator_name: Optional[str] = Field(None, max_length=120)
    second_coordinator_phone: Optional[str] = Field(None, max_length=30)
    vehicle_details: Optional[str] = Field(None, max_length=200)
    driver_name: Optional[str] = Field(None, max_length=120)
    driver_phone: Optional[str] = Field(None, max_length=30)
    reporting_minutes: Optional[int] = Field(None, ge=0, le=240)
    emergency_contact: Optional[str] = Field(None, max_length=60)
    things_to_carry: Optional[str] = Field(None, max_length=3000)
    instructions: Optional[str] = Field(None, max_length=3000)
    pickup_notes: Optional[dict[str, str]] = None


class NotifiedIn(BaseModel):
    booking_id: str
    notified: bool = True


def _parse_dt(value) -> Optional[datetime]:
    if not value:
        return None
    text = str(value).strip().replace("Z", "+00:00")
    for candidate in (text, text[:19], text[:16], text[:10]):
        try:
            parsed = datetime.fromisoformat(candidate)
            return parsed.replace(tzinfo=None)
        except ValueError:
            continue
    return None


def _clean(value):
    if isinstance(value, str):
        value = value.strip()
        return value or None
    return value


def _uuid_or_404(value: str) -> uuid.UUID:
    try:
        return uuid.UUID(str(value))
    except ValueError:
        raise HTTPException(status_code=404, detail="Departure not found.")


def _sheet_dict(sheet: Optional[TripSheet]) -> dict:
    data = {field: getattr(sheet, field) if sheet else None for field in SHEET_FIELDS}
    data["pickup_notes"] = (sheet.pickup_notes if sheet else None) or {}
    data["notified_booking_ids"] = (sheet.notified_booking_ids if sheet else None) or []
    data["emailed_booking_ids"] = (sheet.emailed_booking_ids if sheet else None) or {}
    data["updated_at"] = sheet.updated_at if sheet else None
    data["updated_by"] = sheet.updated_by if sheet else None
    data["ready"] = bool(sheet and sheet.coordinator_name and sheet.coordinator_phone)
    return data


def _departure_summary(schedule: EventSchedule, event: Optional[Event]) -> dict:
    data = schedule.schedule_data or {}
    basic = data.get("basic_details", {}) or {}
    capacity = data.get("capacity_pricing", {}) or {}
    return {
        "schedule_id": str(schedule.schedule_id),
        "event_id": str(schedule.event_id),
        "event_internal_id": event.id if event else None,
        "event_title": event.title if event else "Deleted event",
        "event_location": event.location if event else None,
        "start_datetime": basic.get("start_datetime"),
        "end_datetime": basic.get("end_datetime"),
        "duration_days": basic.get("duration_days"),
        "status": schedule.status,
        "max_participants": capacity.get("max_participants"),
        "first_pickup_datetime": _first_pickup(data),
    }


def _first_pickup(data: dict) -> Optional[str]:
    """Earliest pickup time; it is often the night before the trip starts."""
    times = [(p.get("pickup_datetime"), _parse_dt(p.get("pickup_datetime"))) for p in (data.get("pickups") or []) if isinstance(p, dict)]
    times = [(raw, dt) for raw, dt in times if dt]
    return min(times, key=lambda t: t[1])[0] if times else None


@router.get("/calendar")
def trip_calendar(
    month: str = Query(..., description="YYYY-MM"),
    db: Session = Depends(get_db),
    _: str = Depends(require_area("bookings")),
):
    """Departures that start in, or run through, the given month."""
    if not re.fullmatch(r"\d{4}-\d{2}", month or ""):
        raise HTTPException(status_code=422, detail="month must look like 2026-12")
    year, mon = (int(p) for p in month.split("-"))
    first = datetime(year, mon, 1)
    after = datetime(year + (mon == 12), mon % 12 + 1, 1)

    rows = (
        db.query(EventSchedule, Event)
        .outerjoin(Event, Event.event_id == EventSchedule.event_id)
        .filter(EventSchedule.schedule_id.isnot(None))
        .all()
    )
    departures = []
    for schedule, event in rows:
        summary = _departure_summary(schedule, event)
        start = _parse_dt(summary["start_datetime"])
        if not start:
            continue
        end = _parse_dt(summary["end_datetime"]) or start
        pickup = _parse_dt(summary["first_pickup_datetime"])
        if pickup and pickup < start:
            start = pickup  # the team's work starts at the first pickup
        if end < first or start >= after:
            continue
        departures.append(summary)

    ids = [uuid.UUID(d["schedule_id"]) for d in departures]
    counts: dict[str, dict] = {d["schedule_id"]: {"people": 0, "bookings": 0, "unpaid_people": 0} for d in departures}
    if ids:
        for b in db.query(Booking.schedule_id, Booking.booking_status, Booking.number_of_people).filter(Booking.schedule_id.in_(ids)).all():
            c = counts.get(str(b.schedule_id))
            status_ = (b.booking_status or "").upper()
            if not c or status_ in SKIP:
                continue
            if status_ in GOING:
                c["people"] += b.number_of_people or 0
                c["bookings"] += 1
            else:
                c["unpaid_people"] += b.number_of_people or 0
        sheets = {str(s.schedule_id): s for s in db.query(TripSheet).filter(TripSheet.schedule_id.in_(ids)).all()}
    else:
        sheets = {}

    for d in departures:
        d.update(counts[d["schedule_id"]])
        sheet = sheets.get(d["schedule_id"])
        d["sheet_ready"] = bool(sheet and sheet.coordinator_name and sheet.coordinator_phone)
        d["coordinator_name"] = sheet.coordinator_name if sheet else None
    departures.sort(key=lambda d: (str(d["start_datetime"]), d["event_title"] or ""))
    return {"month": month, "departures": departures}


def _departure_detail(db: Session, schedule_id: str) -> dict:
    sid = _uuid_or_404(schedule_id)
    row = (
        db.query(EventSchedule, Event)
        .outerjoin(Event, Event.event_id == EventSchedule.event_id)
        .filter(EventSchedule.schedule_id == sid)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Departure not found.")
    schedule, event = row
    detail = _departure_summary(schedule, event)
    sheet = db.query(TripSheet).filter(TripSheet.schedule_id == sid).first()
    detail["sheet"] = _sheet_dict(sheet)
    # Things to carry: use the event's own list until an admin writes one for this date.
    event_carry = (getattr(event, "things_to_carry_text", None) or "").strip() if event else ""
    detail["event_things_to_carry"] = event_carry or None
    detail["sheet"]["things_to_carry_from_event"] = False
    if not (detail["sheet"].get("things_to_carry") or "").strip() and event_carry:
        detail["sheet"]["things_to_carry"] = event_carry
        detail["sheet"]["things_to_carry_from_event"] = True

    pickups = []
    for p in (schedule.schedule_data or {}).get("pickups", []) or []:
        address = p.get("address") or {}
        pickups.append({
            "pickup_uuid": str(p.get("pickup_uuid")),
            "order_number": p.get("order_number"),
            "pickup_point": p.get("pickup_point"),
            "city_name": p.get("city_name"),
            "pickup_datetime": p.get("pickup_datetime"),
            "address": ", ".join(str(address.get(k)).strip() for k in ("street_address", "area", "city", "pincode") if address.get(k) and str(address.get(k)).strip()) or None,
            "map_url": address.get("google_map_url") or None,
            # The vehicle this pickup needs (see schedule/seats.py).
            "vehicle_seats": p.get("vehicle_seats"),
            "people": p.get("people"),
            "other_people": p.get("other_people"),
        })
    pickups.sort(key=lambda p: (str(p.get("pickup_datetime") or ""), p.get("order_number") or 0))
    detail["pickups"] = pickups

    rows = (
        db.query(Booking, User, Payment)
        .outerjoin(User, User.user_id == Booking.user_id)
        .outerjoin(Payment, Payment.booking_id == Booking.booking_id)
        .filter(Booking.schedule_id == sid)
        .order_by(Booking.created_at)
        .all()
    )
    partners = partner_names(db)
    notified = set(detail["sheet"]["notified_booking_ids"])
    emailed = detail["sheet"]["emailed_booking_ids"]
    roster = []
    for booking, user, payment in rows:
        status_ = (booking.booking_status or "").upper()
        if status_ in SKIP:
            continue
        roster.append({
            "booking_id": str(booking.booking_id),
            "name": (" ".join(p for p in (user.first_name, user.last_name) if p).strip() if user else None) or "Customer",
            "phone": user.phone if user else None,
            "email": user.email if user else None,
            # Booked by a travel partner: messages go to the partner, this is who comes to the pickup.
            "partner_name": partners.get(full_phone(user.phone)) if user else None,
            "traveller_name": booking.traveller_name,
            "traveller_phone": booking.traveller_phone,
            "people": booking.number_of_people,
            "pickup_uuid": booking.pickup_uuid,
            "going": status_ in GOING,
            "booking_status": status_ or None,
            "payment_status": payment.payment_status if payment else None,
            "amount": booking.final_amount,
            "amount_paid": payment.amount_paid if payment else None,
            "refunded_amount": float(payment.refunded_amount or 0) if payment else 0,
            "balance_due": balance_left(booking, payment),
            "booked_at": booking.created_at,
            "notified": str(booking.booking_id) in notified,
            "emailed_at": emailed.get(str(booking.booking_id)),
        })
    detail["roster"] = roster
    detail["people"] = sum(r["people"] or 0 for r in roster if r["going"])
    return detail


def _phone_key(phone: Optional[str]) -> Optional[str]:
    digits = re.sub(r"\D", "", phone or "")
    return digits[-10:] if len(digits) >= 10 else None


def _remember_coordinator(db: Session, name: Optional[str], phone: Optional[str]) -> None:
    """Keep the saved coordinators list up to date (never fails the save)."""
    key = _phone_key(phone)
    name = (name or "").strip()
    if not key or not name:
        return
    row = db.query(TripCoordinator).filter(TripCoordinator.phone_key == key).first()
    if row:
        row.name, row.phone, row.last_used_at = name, phone.strip(), datetime.utcnow()
    else:
        db.add(TripCoordinator(name=name, phone=phone.strip(), phone_key=key, last_used_at=datetime.utcnow()))


@router.get("/coordinators")
def list_coordinators(db: Session = Depends(get_db), _: str = Depends(require_area("bookings"))):
    rows = (
        db.query(TripCoordinator)
        .filter(TripCoordinator.is_active.isnot(False))  # guides turned off on the Guides page
        .order_by(TripCoordinator.last_used_at.desc(), TripCoordinator.name)
        .all()
    )
    return {"coordinators": [{"id": r.id, "name": r.name, "phone": r.phone, "role": r.role} for r in rows]}


@router.delete("/coordinators/{coordinator_id}")
def delete_coordinator(coordinator_id: int, db: Session = Depends(get_db), _: str = Depends(require_area("bookings"))):
    row = db.query(TripCoordinator).filter(TripCoordinator.id == coordinator_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Coordinator not found.")
    db.delete(row)
    db.commit()
    return {"deleted": coordinator_id}


@router.get("/{schedule_id}")
def trip_detail(schedule_id: str, db: Session = Depends(get_db), _: str = Depends(require_area("bookings"))):
    return _departure_detail(db, schedule_id)


def _get_or_create_sheet(db: Session, schedule_id: str) -> TripSheet:
    sid = _uuid_or_404(schedule_id)
    if not db.query(EventSchedule.id).filter(EventSchedule.schedule_id == sid).first():
        raise HTTPException(status_code=404, detail="Departure not found.")
    sheet = db.query(TripSheet).filter(TripSheet.schedule_id == sid).first()
    if not sheet:
        sheet = TripSheet(schedule_id=sid)
        db.add(sheet)
    return sheet


def _admin_label(db: Session, admin_id: str) -> str:
    admin = db.query(Admin).filter(Admin.admin_id == admin_id).first()
    return (admin.name or admin.email) if admin else admin_id


@router.put("/{schedule_id}/sheet")
def save_trip_sheet(
    schedule_id: str,
    payload: TripSheetIn,
    db: Session = Depends(get_db),
    admin_id: str = Depends(require_area("bookings")),
):
    sheet = _get_or_create_sheet(db, schedule_id)
    for field in SHEET_FIELDS:
        setattr(sheet, field, _clean(getattr(payload, field)))
    if payload.pickup_notes is not None:
        sheet.pickup_notes = {str(k): v.strip() for k, v in payload.pickup_notes.items() if v and v.strip()}
    sheet.updated_by = _admin_label(db, admin_id)
    try:
        with db.begin_nested():
            _remember_coordinator(db, sheet.coordinator_name, sheet.coordinator_phone)
            _remember_coordinator(db, sheet.second_coordinator_name, sheet.second_coordinator_phone)
    except Exception:  # noqa: BLE001 - suggestions are a nicety; the trip details still save
        pass
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    try:
        create_user_action_log(
            db=db, user_id=admin_id, action="TRIP_SHEET_UPDATED", entity="EVENT_SCHEDULE",
            entity_id=str(schedule_id), description="Updated trip details (coordinator, pickup, vehicle)",
        )
    except Exception:  # noqa: BLE001 - the sheet is saved; the log is a nicety
        db.rollback()
    return _departure_detail(db, schedule_id)


@router.post("/{schedule_id}/notified")
def mark_notified(
    schedule_id: str,
    payload: NotifiedIn,
    db: Session = Depends(get_db),
    _: str = Depends(require_area("bookings")),
):
    """Tick (or untick) a booking as already sent the pre-departure message."""
    sheet = _get_or_create_sheet(db, schedule_id)
    current = list(sheet.notified_booking_ids or [])
    if payload.notified and payload.booking_id not in current:
        current.append(payload.booking_id)
    if not payload.notified:
        current = [b for b in current if b != payload.booking_id]
    sheet.notified_booking_ids = current
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    return {"notified_booking_ids": current}
