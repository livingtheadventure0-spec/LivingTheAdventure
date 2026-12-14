"""Vendors, drivers and travel partners.

A vendor or driver can work on many events, and an event can have many of them.
A travel partner sells any event and earns a commission per person. The admin app
builds the messages (a trip's details, or a new event's deal). WhatsApp opens on
the admin's side; emails go out from the office mailbox (POST /vendors/{id}/email).

Events are shared with a travel partner one by one, each with its own coupon (a row in
coupons/ with vendor_id and that one event). It takes the commission off when they
book on the website, as often as they like until its last day, and works only on
the account with their phone number. The coupon can also let them pay part now and
the rest later, even when customers must pay in full. One deal for all partners: vendors/deals.py.
The partner's own dashboard on the website: vendors/partner_api.py.
Trips a vendor runs for us, our rate and what we pay them: vendors/vendor_trips.py.

Area: "bookings" (trip details include customers' contact details).
"""
from __future__ import annotations

import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from admin.service.access import require_area
from authentication.model.model import User
from coupons.model import Coupon
from coupons.service import CODE_RE, full_phone, normalize_code, status_of
from database.database import get_db
from event.model.model import Event
from logs.service.service import create_user_action_log
from office_mail import api as mailbox, service as office_mail
from part_payment.service import balance_left
from payment.model.Booking import Booking
from schedule.model.model import EventSchedule
from trips.api import _admin_label, _clean, _departure_summary, _get_or_create_sheet, _parse_dt, _phone_key
from trips.model import TripSheet
from vendors.deals import (
    DealTerms, apply_running_deals, check_terms, deal_dict, drop_coupon, lock_deals, lock_partner, partner_coupon, put_terms, set_left_out,
)
from vendors.model import PartnerDeal, Vendor, VendorEvent, VendorTrip
from vendors.partner import partner_bookings

router = APIRouter(prefix="/vendors", tags=["vendors"])
ACCESS = require_area("bookings")
KINDS = {"vendor": "vendor", "driver": "driver", "b2b": "travel partner"}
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
    upi_id: Optional[str] = Field(None, max_length=120)
    bank_holder: Optional[str] = Field(None, max_length=120)
    bank_account: Optional[str] = Field(None, max_length=40)
    bank_ifsc: Optional[str] = Field(None, max_length=20)
    notes: Optional[str] = Field(None, max_length=3000)
    is_active: bool = True
    event_ids: list[uuid.UUID] = Field(default_factory=list, max_length=300)


class EmailIn(BaseModel):
    subject: str = Field(..., min_length=1, max_length=300)
    body: str = Field(..., min_length=1, max_length=20_000)


class ShareIn(DealTerms):
    """One event shared with a travel partner: their coupon for it."""
    event_id: uuid.UUID
    code: str = Field(..., max_length=40)


class DriveIn(BaseModel):
    schedule_id: str


def _vendor_or_404(db: Session, vendor_id: int) -> Vendor:
    vendor = db.query(Vendor).filter(Vendor.id == vendor_id).first()
    if not vendor:
        raise HTTPException(status_code=404, detail="Vendor not found.")
    return vendor


def _vendor_dict(vendor: Vendor, event_ids: list[str], shares: Optional[list] = None, has_account: bool = False) -> dict:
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
        "shares": shares or [],  # B2B: events shared with them, see _share_dict
        "has_account": has_account,  # B2B: they have signed in on the website with this phone
        "upi_id": vendor.upi_id,
        "bank_holder": vendor.bank_holder,
        "bank_account": vendor.bank_account,
        "bank_ifsc": vendor.bank_ifsc,
        "notes": vendor.notes,
        "is_active": vendor.is_active is not False,
        "event_ids": event_ids,
    }


def _share_dict(c: Coupon, booked: tuple[int, int] = (0, 0)) -> dict:
    return {
        "id": c.id,
        "event_id": c.event_ids[0] if c.event_ids else None,  # None = a code made for every event
        "code": c.code,
        "commission_type": "percent" if c.discount_type == "percentage" else "fixed",
        "commission_value": c.value,
        "ends_on": c.ends_on,
        "part_advance": c.part_advance,
        "part_due_days": c.part_due_days,
        "from_all": bool(c.partner_deal_id),  # made by the event's deal for all partners
        "status": status_of(c, booked[0]),  # active | paused | expired
        "bookings": booked[0],
        "people": booked[1],
    }


def _b2b_extras(db: Session, vendors: list[Vendor]) -> dict[int, tuple[list, bool]]:
    """Each travel partner's shared events, and whether they have an account on the website."""
    clients = {v.id: full_phone(v.phone) for v in vendors if v.kind == "b2b"}
    if not clients:
        return {}
    coupons = db.query(Coupon).filter(Coupon.vendor_id.in_(list(clients))).order_by(Coupon.id.desc()).all()
    booked = {
        code: (count, int(people or 0))
        for code, count, people in db.query(Booking.coupon_code, func.count(Booking.id), func.sum(Booking.number_of_people))
        .filter(Booking.coupon_code.in_([c.code for c in coupons]), Booking.booking_status == "CONFIRMED")
        .group_by(Booking.coupon_code).all()
    } if coupons else {}
    shares: dict[int, list] = {}
    for c in coupons:
        shares.setdefault(c.vendor_id, []).append(_share_dict(c, booked.get(c.code, (0, 0))))
    phones = [p for p in clients.values() if p]
    found = {full_phone(row[0]) for row in db.query(User.phone).filter(User.phone.in_([f"+{p}" for p in phones] + phones)).all()}
    return {vendor_id: (shares.get(vendor_id, []), phone in found) for vendor_id, phone in clients.items()}


def _drop_shares(db: Session, vendor_id: int) -> None:
    for coupon in db.query(Coupon).filter(Coupon.vendor_id == vendor_id).all():
        drop_coupon(db, coupon)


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
    extras = _b2b_extras(db, vendors)
    return {
        "vendors": [_vendor_dict(v, links.get(v.id, []), *extras.get(v.id, ())) for v in vendors],
        "events": [
            {"event_id": str(e.event_id), "page_id": e.id, "title": e.title, "location": e.location, "published": e.status == "published"}
            for e in events
        ],
        "departures": _upcoming(db),
        "deals": [deal_dict(d) for d in db.query(PartnerDeal).all()],  # deals for all partners
    }


def _log(db: Session, admin_id: str, action: str, vendor_id: int, text: str) -> None:
    try:
        create_user_action_log(db=db, user_id=admin_id, action=action, entity="VENDOR", entity_id=str(vendor_id), description=text)
    except Exception:  # noqa: BLE001 - the change is saved; the log is a nicety
        db.rollback()


def _runs_trips(db: Session, vendor_id: int) -> bool:
    return db.query(VendorTrip.id).filter(VendorTrip.vendor_id == vendor_id).first() is not None


def _pay_details(payload: VendorIn) -> dict:
    """The vendor's UPI and bank details, checked, so a typing mistake is caught before paying."""
    upi = _clean(payload.upi_id)
    account = re.sub(r"[\s-]", "", payload.bank_account or "") or None
    ifsc = re.sub(r"\s", "", payload.bank_ifsc or "").upper() or None
    if upi and not re.fullmatch(r"[A-Za-z0-9._-]{2,}@[A-Za-z][A-Za-z0-9.-]+", upi):
        raise HTTPException(status_code=400, detail="The UPI ID should look like name@bank.")
    if account and not re.fullmatch(r"\d{6,18}", account):
        raise HTTPException(status_code=400, detail="The bank account number should be 6 to 18 digits.")
    if ifsc and not re.fullmatch(r"[A-Z]{4}0[A-Z0-9]{6}", ifsc):
        raise HTTPException(status_code=400, detail="The IFSC should be 11 letters and numbers, like ABCD0123456.")
    if bool(account) != bool(ifsc):
        raise HTTPException(status_code=400, detail="For bank transfer, enter both the account number and the IFSC.")
    return {"upi_id": upi, "bank_holder": _clean(payload.bank_holder), "bank_account": account, "bank_ifsc": ifsc}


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

    if vendor.id and payload.kind != "vendor" and _runs_trips(db, vendor.id):
        raise HTTPException(status_code=400, detail="This vendor runs trips for you (see Vendor trips), so they must stay a vendor.")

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
    for field, value in _pay_details(payload).items():
        if payload.kind != "vendor":
            setattr(vendor, field, None)
        elif field in payload.model_fields_set:  # an older page that doesn't send them leaves them alone
            setattr(vendor, field, value)

    wanted = set() if b2b else set(payload.event_ids)  # travel partners can sell every event
    if wanted:
        wanted = {row.event_id for row in db.query(Event.event_id).filter(Event.event_id.in_(wanted)).all()}
    try:
        if b2b:
            with db.no_autoflush:
                lock_deals(db)  # always before the partner's own row, like vendors/deals.py
        db.add(vendor)
        db.flush()
        db.query(VendorEvent).filter(VendorEvent.vendor_id == vendor.id).delete()
        db.add_all([VendorEvent(vendor_id=vendor.id, event_id=event_id) for event_id in wanted])
        if not b2b:
            _drop_shares(db, vendor.id)
        apply_running_deals(db, vendor)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if "uq_vendors_kind_phone" not in str(exc.orig):
            raise HTTPException(status_code=409, detail="Someone else just changed this. Please save again.")
        # two admins saved the same number at once
        raise HTTPException(status_code=409, detail=taken)
    return _vendor_dict(vendor, [str(e) for e in wanted], *_b2b_extras(db, [vendor]).get(vendor.id, ()))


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
    if _runs_trips(db, vendor_id):
        raise HTTPException(status_code=400, detail="This vendor has trips and payments saved in Vendor trips. Untick Active instead, so the records stay.")
    label = f"Removed {KINDS[vendor.kind]} {vendor.name}"
    db.query(VendorEvent).filter(VendorEvent.vendor_id == vendor_id).delete()
    _drop_shares(db, vendor_id)
    db.delete(vendor)
    db.commit()
    _log(db, admin_id, "VENDOR_DELETED", vendor_id, label)
    return {"deleted": vendor_id}


@router.put("/{vendor_id}/shares")
def share_event(vendor_id: int, payload: ShareIn, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    """Share one event with a travel partner, or change the coupon they have for it."""
    vendor = _vendor_or_404(db, vendor_id)
    if vendor.kind != "b2b":
        raise HTTPException(status_code=400, detail="Only a travel partner can have coupons.")
    event = db.query(Event).filter(Event.event_id == payload.event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")
    check_terms(db, payload.event_id, payload)
    code = normalize_code(payload.code)
    if not CODE_RE.match(code):
        raise HTTPException(status_code=400, detail="Use 3–30 letters or numbers for the coupon code (- and _ are fine).")

    set_left_out(db, payload.event_id, vendor_id, False)
    lock_partner(db, vendor_id)
    coupon = partner_coupon(db, vendor_id, payload.event_id)
    if db.query(Coupon.id).filter(Coupon.code == code, Coupon.id != (coupon.id if coupon else 0)).first():
        raise HTTPException(status_code=409, detail=f"The code {code} is already taken. Pick another one.")
    if not coupon:
        coupon = Coupon(code=code, vendor_id=vendor_id, event_ids=[str(payload.event_id)], audience="selected", show_to_customers=True)
        db.add(coupon)
    elif code != coupon.code:
        if db.query(Booking.id).filter(Booking.coupon_code == coupon.code).first():
            raise HTTPException(status_code=400, detail=f"{coupon.code} is already on bookings, so its name can't change.")
        coupon.code = code
    coupon.is_active = True
    coupon.partner_deal_id = None  # their own deal now: the deal for all partners leaves it alone
    coupon.description = f"Travel partner: {vendor.name}"
    put_terms(db, coupon, payload.event_id, payload)
    name, title = vendor.name, event.title
    try:
        db.commit()
    except IntegrityError:  # the same code was saved elsewhere at that moment
        db.rollback()
        raise HTTPException(status_code=409, detail=f"The code {code} is already taken. Pick another one.")
    _log(db, admin_id, "B2B_EVENT_SHARED", vendor_id, f"Shared {title} with {name}, code {code}")
    return next(x for x in _b2b_extras(db, [_vendor_or_404(db, vendor_id)])[vendor_id][0] if x["code"] == code)


@router.delete("/{vendor_id}/shares/{share_id}")
def stop_sharing(vendor_id: int, share_id: int, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    coupon = db.query(Coupon).filter(Coupon.id == share_id, Coupon.vendor_id == vendor_id).first()
    if not coupon:
        raise HTTPException(status_code=404, detail="This coupon isn't there any more.")
    code = coupon.code
    if coupon.event_ids and len(coupon.event_ids) == 1:
        set_left_out(db, coupon.event_ids[0], vendor_id, True)  # or the deal for all partners would bring it back
    coupon.partner_deal_id = None
    drop_coupon(db, coupon)
    db.commit()
    _log(db, admin_id, "B2B_SHARE_STOPPED", vendor_id, f"Stopped coupon {code}")
    return {"stopped": share_id}


@router.get("/{vendor_id}/bookings")
def b2b_bookings(vendor_id: int, db: Session = Depends(get_db), _: str = Depends(ACCESS)):
    """Everything a travel partner booked: with their coupons, or in any way on their own account."""
    vendor = _vendor_or_404(db, vendor_id)
    if vendor.kind != "b2b":
        raise HTTPException(status_code=400, detail="Only travel partners have bookings here.")
    rows, codes = partner_bookings(db, vendor)
    return {"bookings": [
        {
            "booking_id": str(b.booking_id),
            "event_id": str(b.event_id),
            "event_title": event.title if event else "Deleted event",
            "start_datetime": (((schedule.schedule_data if schedule else None) or {}).get("basic_details") or {}).get("start_datetime"),
            "people": b.number_of_people,
            "amount": float(b.final_amount or 0),
            "balance_due": balance_left(b, payment) if b.booking_status == "CONFIRMED" else 0,
            "code": b.coupon_code,
            "commission": float(b.coupon_discount or 0) if b.coupon_code in codes else 0,
            "cancelled": b.booking_status == "CANCELLED",
            "traveller_name": b.traveller_name,
            "traveller_phone": b.traveller_phone,
            "booked_at": b.created_at,  # UTC
        }
        for b, event, schedule, payment in rows
    ]}


@router.post("/{vendor_id}/email")
def email_vendor(vendor_id: int, payload: EmailIn, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    """Send a message to the email saved for them (no other address) from the office mailbox."""
    vendor = _vendor_or_404(db, vendor_id)
    if not vendor.email:
        raise HTTPException(status_code=400, detail="No email is saved for them.")
    if not payload.body.strip():
        raise HTTPException(status_code=400, detail="The message is empty.")
    name, to = vendor.name, vendor.email
    db.rollback()  # don't hold a database connection while the mail server answers
    result = mailbox._run(office_mail.send, [to], [], " ".join(payload.subject.split()), payload.body)
    _log(db, admin_id, "VENDOR_EMAILED", vendor_id, f"Emailed {name}: {result['subject']}")
    return {"sent_to": result["sent_to"]}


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
