"""Guides: the team that leads trips (trek leaders, guides, coordinators).

Builds on the saved trip coordinators (trips.model.TripCoordinator): everyone
saved as a coordinator on a trip appears here, and everyone added here is
suggested on the Trip calendar. A guide's trips are the departures whose trip
details name their phone number as the main or second coordinator.

Area: "bookings" or "events".
"""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from admin.service.access import require_area
from database.database import get_db
from event.model.model import Event
from schedule.model.model import EventSchedule
from trips.api import _admin_label, _first_pickup, _parse_dt, _phone_key
from trips.model import TripCoordinator, TripSheet

router = APIRouter(prefix="/guides", tags=["guides"])
ACCESS = require_area("bookings", "events")


class GuideIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    phone: str = Field(..., min_length=10, max_length=30)
    role: Optional[str] = Field(None, max_length=60)
    email: Optional[str] = Field(None, max_length=200)
    certifications: Optional[str] = Field(None, max_length=2000)
    emergency_contact: Optional[str] = Field(None, max_length=120)
    notes: Optional[str] = Field(None, max_length=3000)
    is_active: bool = True


class AssignIn(BaseModel):
    schedule_id: str
    slot: Literal["main", "second"] = "main"


class UnassignIn(BaseModel):
    schedule_id: str


def _clean(value: Optional[str]) -> Optional[str]:
    value = (value or "").strip()
    return value or None


def _guide_or_404(db: Session, guide_id: int) -> TripCoordinator:
    guide = db.query(TripCoordinator).filter(TripCoordinator.id == guide_id).first()
    if not guide:
        raise HTTPException(status_code=404, detail="Coordinator not found.")
    return guide


def _departures(db: Session) -> list[dict]:
    """Every departure with its dates and who leads it."""
    sheets = {str(s.schedule_id): s for s in db.query(TripSheet).all()}
    out = []
    rows = (
        db.query(EventSchedule, Event)
        .outerjoin(Event, Event.event_id == EventSchedule.event_id)
        .filter(EventSchedule.schedule_id.isnot(None))
        .all()
    )
    for schedule, event in rows:
        data = schedule.schedule_data or {}
        basic = data.get("basic_details", {}) or {}
        start = _parse_dt(basic.get("start_datetime"))
        if not start:
            continue
        end = _parse_dt(basic.get("end_datetime")) or start
        pickup = _parse_dt(_first_pickup(data))
        work_start = min(start, pickup) if pickup else start  # the team starts at the first pickup
        sheet = sheets.get(str(schedule.schedule_id))
        out.append({
            "schedule_id": str(schedule.schedule_id),
            "event_title": event.title if event else "Deleted event",
            "event_location": event.location if event else None,
            "start_datetime": basic.get("start_datetime"),
            "end_datetime": basic.get("end_datetime"),
            "_from": work_start,
            "_to": max(end, start),
            "main_name": sheet.coordinator_name if sheet else None,
            "main_key": _phone_key(sheet.coordinator_phone) if sheet else None,
            "second_name": sheet.second_coordinator_name if sheet else None,
            "second_key": _phone_key(sheet.second_coordinator_phone) if sheet else None,
        })
    out.sort(key=lambda d: d["_from"])
    return out


def _public(d: dict, slot: Optional[str] = None) -> dict:
    item = {k: v for k, v in d.items() if not k.startswith("_") and not k.endswith("_key")}
    if slot:
        item["slot"] = slot
    return item


def _guide_dict(guide: TripCoordinator, departures: list[dict], now: datetime) -> dict:
    key = guide.phone_key
    mine = []
    for d in departures:
        if d["main_key"] == key:
            mine.append((d, "main"))
        elif d["second_key"] == key:
            mine.append((d, "second"))
    upcoming = [(d, slot) for d, slot in mine if d["_to"] >= now]
    past = [d for d, _ in mine if d["_to"] < now]

    # Two upcoming trips at the same time: the guide can't lead both.
    clashes = set()
    for i, (a, _) in enumerate(upcoming):
        for b, _ in upcoming[i + 1:]:
            if a["_from"] <= b["_to"] and b["_from"] <= a["_to"]:
                clashes.update({a["schedule_id"], b["schedule_id"]})

    return {
        "id": guide.id,
        "name": guide.name,
        "phone": guide.phone,
        "role": guide.role,
        "email": guide.email,
        "certifications": guide.certifications,
        "emergency_contact": guide.emergency_contact,
        "notes": guide.notes,
        "is_active": guide.is_active is not False,
        "trips_led": len(past),
        "last_trip": past[-1]["start_datetime"] if past else None,
        "upcoming": [{**_public(d, slot), "clash": d["schedule_id"] in clashes} for d, slot in upcoming],
    }


@router.get("")
def list_guides(db: Session = Depends(get_db), _: str = Depends(ACCESS)):
    now = datetime.now()
    departures = _departures(db)
    guides = db.query(TripCoordinator).order_by(TripCoordinator.name).all()
    items = [_guide_dict(g, departures, now) for g in guides]
    items.sort(key=lambda g: (not g["is_active"], g["name"].lower()))

    # Upcoming departures, for the "assign to a trip" picker and the
    # "trips without a leader" list.
    upcoming = [
        {
            **_public(d),
            "has_leader": bool(d["main_name"]),
        }
        for d in departures
        if d["_to"] >= now
    ]
    return {"guides": items, "departures": upcoming}


def _save_fields(guide: TripCoordinator, payload: GuideIn) -> None:
    guide.name = payload.name.strip()
    guide.phone = payload.phone.strip()
    guide.role = _clean(payload.role)
    guide.email = _clean(payload.email)
    guide.certifications = _clean(payload.certifications)
    guide.emergency_contact = _clean(payload.emergency_contact)
    guide.notes = _clean(payload.notes)
    guide.is_active = payload.is_active


def _key_or_400(phone: str) -> str:
    key = _phone_key(phone)
    if not key:
        raise HTTPException(status_code=400, detail="Enter a 10-digit mobile number.")
    return key


@router.post("")
def create_guide(payload: GuideIn, db: Session = Depends(get_db), _: str = Depends(ACCESS)):
    key = _key_or_400(payload.phone)
    if db.query(TripCoordinator).filter(TripCoordinator.phone_key == key).first():
        raise HTTPException(status_code=409, detail="A coordinator with this phone number already exists.")
    guide = TripCoordinator(phone_key=key, last_used_at=datetime.utcnow())
    _save_fields(guide, payload)
    db.add(guide)
    db.commit()
    return _guide_dict(guide, _departures(db), datetime.now())


@router.put("/{guide_id}")
def update_guide(guide_id: int, payload: GuideIn, db: Session = Depends(get_db), _: str = Depends(ACCESS)):
    guide = _guide_or_404(db, guide_id)
    key = _key_or_400(payload.phone)
    other = db.query(TripCoordinator).filter(TripCoordinator.phone_key == key, TripCoordinator.id != guide_id).first()
    if other:
        raise HTTPException(status_code=409, detail=f"{other.name} already has this phone number.")

    old_key = guide.phone_key
    _save_fields(guide, payload)
    guide.phone_key = key

    # Keep the trip details in step with a new name / phone number.
    for sheet in db.query(TripSheet).all():
        if _phone_key(sheet.coordinator_phone) == old_key:
            sheet.coordinator_name, sheet.coordinator_phone = guide.name, guide.phone
        if _phone_key(sheet.second_coordinator_phone) == old_key:
            sheet.second_coordinator_name, sheet.second_coordinator_phone = guide.name, guide.phone
    db.commit()
    return _guide_dict(guide, _departures(db), datetime.now())


@router.delete("/{guide_id}")
def delete_guide(guide_id: int, db: Session = Depends(get_db), _: str = Depends(ACCESS)):
    """Remove from the list. Trips they were saved on keep their name and phone."""
    guide = _guide_or_404(db, guide_id)
    db.delete(guide)
    db.commit()
    return {"deleted": guide_id}


def _sheet_for(db: Session, schedule_id: str) -> TripSheet:
    try:
        sid = uuid.UUID(str(schedule_id))
    except ValueError:
        raise HTTPException(status_code=404, detail="Departure not found.")
    if not db.query(EventSchedule.id).filter(EventSchedule.schedule_id == sid).first():
        raise HTTPException(status_code=404, detail="Departure not found.")
    sheet = db.query(TripSheet).filter(TripSheet.schedule_id == sid).first()
    if not sheet:
        sheet = TripSheet(schedule_id=sid)
        db.add(sheet)
    return sheet


@router.post("/{guide_id}/assign")
def assign_guide(guide_id: int, payload: AssignIn, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    """Put the guide on a departure as the main or second coordinator."""
    guide = _guide_or_404(db, guide_id)
    sheet = _sheet_for(db, payload.schedule_id)
    if payload.slot == "main":
        if _phone_key(sheet.second_coordinator_phone) == guide.phone_key:
            sheet.second_coordinator_name = sheet.second_coordinator_phone = None
        sheet.coordinator_name, sheet.coordinator_phone = guide.name, guide.phone
    else:
        if _phone_key(sheet.coordinator_phone) == guide.phone_key:
            raise HTTPException(status_code=400, detail=f"{guide.name} is already the main coordinator of this trip.")
        sheet.second_coordinator_name, sheet.second_coordinator_phone = guide.name, guide.phone
    sheet.updated_by = _admin_label(db, admin_id)
    guide.last_used_at = datetime.utcnow()
    db.commit()
    return _guide_dict(guide, _departures(db), datetime.now())


@router.post("/{guide_id}/unassign")
def unassign_guide(guide_id: int, payload: UnassignIn, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    guide = _guide_or_404(db, guide_id)
    sheet = _sheet_for(db, payload.schedule_id)
    if _phone_key(sheet.coordinator_phone) == guide.phone_key:
        sheet.coordinator_name = sheet.coordinator_phone = None
    if _phone_key(sheet.second_coordinator_phone) == guide.phone_key:
        sheet.second_coordinator_name = sheet.second_coordinator_phone = None
    sheet.updated_by = _admin_label(db, admin_id)
    db.commit()
    return _guide_dict(guide, _departures(db), datetime.now())
