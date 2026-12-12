"""Vendors, drivers and B2B clients.

A vendor or driver can work on many events, and an event can have many of them.
A B2B client sells any event and earns a commission per person. The admin app
builds the messages (a trip's details, or a new event's deal) and opens them in
WhatsApp or email; nothing is sent from here. The commission is only used in
those messages: bookings and payments don't change.

Area: "bookings" (trip details include customers' contact details).
"""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from admin.service.access import require_area
from database.database import get_db
from event.model.model import Event
from logs.service.service import create_user_action_log
from schedule.model.model import EventSchedule
from trips.api import _admin_label, _clean, _departure_summary, _get_or_create_sheet, _parse_dt, _phone_key
from trips.model import TripSheet
from vendors.model import Vendor, VendorEvent

router = APIRouter(prefix="/vendors", tags=["vendors"])
ACCESS = require_area("bookings")
KINDS = {"vendor": "vendor", "driver": "driver", "b2b": "B2B client"}
IST = timezone(timedelta(hours=5, minutes=30))  # trip times are saved as India time


class VendorIn(BaseModel):
    kind: Literal["vendor", "driver", "b2b"] = "vendor"
    name: str = Field(..., min_length=1, max_length=120)
    contact_name: Optional[str] = Field(None, max_length=120)
    phone: str = Field(..., min_length=10, max_length=30)
    email: Optional[str] = Field(None, max_length=200)
    service: Optional[str] = Field(None, max_length=60)
    area: Optional[str] = Field(None, max_length=120)
    vehicle_details: Optional[str] = Field(None, max_length=200)
    seats: Optional[int] = Field(None, ge=1, le=100)
    commission_type: Optional[Literal["percent", "fixed"]] = None
    commission_value: Optional[float] = Field(None, gt=0, le=100000, allow_inf_nan=False)
    notes: Optional[str] = Field(None, max_length=3000)
    is_active: bool = True
    event_ids: list[uuid.UUID] = Field(default_factory=list, max_length=300)


class DriveIn(BaseModel):
    schedule_id: str


def _vendor_or_404(db: Session, vendor_id: int) -> Vendor:
    vendor = db.query(Vendor).filter(Vendor.id == vendor_id).first()
    if not vendor:
        raise HTTPException(status_code=404, detail="Vendor not found.")
    return vendor


def _vendor_dict(vendor: Vendor, event_ids: list[str]) -> dict:
    return {
        "id": vendor.id,
        "kind": vendor.kind,
        "name": vendor.name,
        "contact_name": vendor.contact_name,
        "phone": vendor.phone,
        "email": vendor.email,
        "service": vendor.service,
        "area": vendor.area,
        "vehicle_details": vendor.vehicle_details,
        "seats": vendor.seats,
        "commission_type": vendor.commission_type,
        "commission_value": vendor.commission_value,
        "notes": vendor.notes,
        "is_active": vendor.is_active is not False,
        "event_ids": event_ids,
    }


def _upcoming(db: Session) -> list[dict]:
    """Trips that haven't ended yet, soonest first, with the driver saved on them."""
    now = datetime.now(IST).replace(tzinfo=None)
    rows = (
        db.query(EventSchedule, Event)
        .join(Event, Event.event_id == EventSchedule.event_id)
        .filter(EventSchedule.schedule_id.isnot(None))
        .all()
    )
    out = []
    for schedule, event in rows:
        if str(schedule.status or "active").lower() == "cancelled":
            continue
        trip = _departure_summary(schedule, event)
        start = _parse_dt(trip["start_datetime"])
        if not start or (_parse_dt(trip["end_datetime"]) or start) < now:
            continue
        pickups = (schedule.schedule_data or {}).get("pickups") or []
        prices = [p for p in (float(x.get("price_per_person") or 0) for x in pickups) if p > 0]
        on_sale = str(schedule.status or "active").lower() == "active" and start > now and bool(prices)
        trip["prices"] = [min(prices), max(prices)] if on_sale else None
        out.append((start, trip))
    out.sort(key=lambda t: t[0])
    drivers = {str(s.schedule_id): s.driver_name for s in db.query(TripSheet).all()}
    return [
        {
            "schedule_id": t["schedule_id"], "event_id": t["event_id"], "event_title": t["event_title"],
            "start_datetime": t["start_datetime"], "end_datetime": t["end_datetime"],
            "driver_name": drivers.get(t["schedule_id"]),
            "event_location": t["event_location"],
            "prices": t["prices"],  # [lowest, highest] per person while it can be booked
        }
        for _, t in out
    ]


@router.get("")
def list_vendors(db: Session = Depends(get_db), _: str = Depends(ACCESS)):
    events = db.query(Event.event_id, Event.id, Event.title, Event.status, Event.location).filter(Event.event_id.isnot(None)).order_by(Event.title).all()
    known = {e.event_id for e in events}
    links: dict[int, list[str]] = {}
    for link in db.query(VendorEvent).all():
        if link.event_id in known:  # the event may have been deleted since
            links.setdefault(link.vendor_id, []).append(str(link.event_id))
    vendors = db.query(Vendor).all()
    vendors.sort(key=lambda v: (v.is_active is False, v.name.lower()))
    return {
        "vendors": [_vendor_dict(v, links.get(v.id, [])) for v in vendors],
        "events": [
            {"event_id": str(e.event_id), "page_id": e.id, "title": e.title, "location": e.location, "published": e.status == "published"}
            for e in events
        ],
        "departures": _upcoming(db),
    }


def _log(db: Session, admin_id: str, action: str, vendor_id: int, text: str) -> None:
    try:
        create_user_action_log(db=db, user_id=admin_id, action=action, entity="VENDOR", entity_id=str(vendor_id), description=text)
    except Exception:  # noqa: BLE001 - the change is saved; the log is a nicety
        db.rollback()


def _save(db: Session, vendor: Vendor, payload: VendorIn) -> dict:
    key = _phone_key(payload.phone)
    if not key:
        raise HTTPException(status_code=400, detail="Enter a 10-digit mobile number.")
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Enter a name.")
    taken = f"A {KINDS[payload.kind]} with this phone number already exists."
    same = db.query(Vendor.id).filter(Vendor.kind == payload.kind, Vendor.phone_key == key)
    if vendor.id:
        same = same.filter(Vendor.id != vendor.id)
    if same.first():
        raise HTTPException(status_code=409, detail=taken)

    driver, b2b = payload.kind == "driver", payload.kind == "b2b"
    if b2b and not (payload.commission_type and payload.commission_value):
        raise HTTPException(status_code=400, detail="Enter the commission per person.")
    if b2b and payload.commission_type == "percent" and payload.commission_value > 100:
        raise HTTPException(status_code=400, detail="A percentage can't be more than 100.")
    vendor.kind, vendor.name, vendor.phone, vendor.phone_key = payload.kind, name, payload.phone.strip(), key
    vendor.email, vendor.area, vendor.notes = _clean(payload.email), _clean(payload.area), _clean(payload.notes)
    vendor.contact_name = None if driver else _clean(payload.contact_name)
    vendor.service = _clean(payload.service) if payload.kind == "vendor" else None
    vendor.vehicle_details = _clean(payload.vehicle_details) if driver else None
    vendor.seats = payload.seats if driver else None
    vendor.commission_type = payload.commission_type if b2b else None
    vendor.commission_value = payload.commission_value if b2b else None
    vendor.is_active = payload.is_active

    wanted = set() if b2b else set(payload.event_ids)  # B2B clients can sell every event
    if wanted:
        wanted = {row.event_id for row in db.query(Event.event_id).filter(Event.event_id.in_(wanted)).all()}
    try:
        db.add(vendor)
        db.flush()
        db.query(VendorEvent).filter(VendorEvent.vendor_id == vendor.id).delete()
        db.add_all([VendorEvent(vendor_id=vendor.id, event_id=event_id) for event_id in wanted])
        db.commit()
    except IntegrityError:  # two admins saved the same number at once
        db.rollback()
        raise HTTPException(status_code=409, detail=taken)
    return _vendor_dict(vendor, [str(e) for e in wanted])


@router.post("", status_code=201)
def create_vendor(payload: VendorIn, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    saved = _save(db, Vendor(), payload)
    _log(db, admin_id, "VENDOR_CREATED", saved["id"], f"Added {KINDS[saved['kind']]} {saved['name']}")
    return saved


@router.put("/{vendor_id}")
def update_vendor(vendor_id: int, payload: VendorIn, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    saved = _save(db, _vendor_or_404(db, vendor_id), payload)
    _log(db, admin_id, "VENDOR_UPDATED", vendor_id, f"Updated {KINDS[saved['kind']]} {saved['name']}")
    return saved


@router.delete("/{vendor_id}")
def delete_vendor(vendor_id: int, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    """Remove from the list. Trips a driver was saved on keep the name and phone."""
    vendor = _vendor_or_404(db, vendor_id)
    label = f"Removed {KINDS[vendor.kind]} {vendor.name}"
    db.query(VendorEvent).filter(VendorEvent.vendor_id == vendor_id).delete()
    db.delete(vendor)
    db.commit()
    _log(db, admin_id, "VENDOR_DELETED", vendor_id, label)
    return {"deleted": vendor_id}


@router.post("/{vendor_id}/drive")
def put_driver_on_trip(vendor_id: int, payload: DriveIn, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    """Save this driver (and their vehicle) in the trip's details, which customers are sent."""
    vendor = _vendor_or_404(db, vendor_id)
    if vendor.kind != "driver":
        raise HTTPException(status_code=400, detail="Only a driver can be put on a trip.")
    sheet = _get_or_create_sheet(db, payload.schedule_id)
    sheet.driver_name, sheet.driver_phone = vendor.name, vendor.phone
    if vendor.vehicle_details:
        sheet.vehicle_details = vendor.vehicle_details
    sheet.updated_by = _admin_label(db, admin_id)
    db.commit()
    _log(db, admin_id, "TRIP_DRIVER_SET", vendor_id, f"Put driver {vendor.name} on a trip")
    return {"schedule_id": payload.schedule_id, "driver_name": vendor.name}
