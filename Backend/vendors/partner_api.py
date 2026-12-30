"""The travel partner's own dashboard on the website (/partner).

A partner is added in admin → Vendors, then signs in on the website with that same phone
number, like any customer. Every call checks the number again, so switching a partner off
in admin closes the dashboard at once. Nothing here ever shows other customers.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from authentication.service.service import firebase_auth_dep
from coupons.model import Coupon
from coupons.service import coupon_amount, status_of, today_ist, uses_by_code
from database.database import get_db
from event.model.model import Event
from part_payment.service import balance_info, partner_terms
from schedule.booking_window import departure_of, is_night_before, open_pickups
from schedule.seats import open_seats
from trips.api import _departure_detail, _parse_dt
from upload.s3 import private_media_url
from upload.webp import webp_url
from vendors.deals import open_dates, pickup_price
from vendors.messages import MessageIn, add_message, chat
from vendors.model import PartnerMessage, Vendor
from vendors.partner import IST, account_ids, clean_traveller, now_ist, partner_bookings, partner_for_phone

router = APIRouter(prefix="/partner", tags=["travel partner"])
REMIND_DAYS = 3  # remind about pickups this close
DUE_SOON_DAYS = 3
MESSAGES_PER_HOUR = 40


class TravellerIn(BaseModel):
    name: str = Field(..., max_length=120)
    phone: str = Field(..., max_length=30)


def current_partner(decoded=Depends(firebase_auth_dep), db: Session = Depends(get_db)) -> Vendor:
    partner = partner_for_phone(db, decoded.get("phone_number"))
    if not partner:
        raise HTTPException(status_code=403, detail="This page is for travel partners.")
    return partner


# ------------------------------------------------------------------
# Offers: the same price as checkout (coupon_amount)
# ------------------------------------------------------------------


def _photo(event) -> Optional[str]:
    """The trip's photo (the lighter WebP copy if there is one), or None."""
    url = (event.cover_image_url or event.poster_horizontal_1_url) if event else None
    return (webp_url(url) or private_media_url(url)) if url else None


def _offers(db: Session, partner: Vendor) -> list[dict]:
    coupons = db.query(Coupon).filter(Coupon.vendor_id == partner.id, Coupon.is_active.is_(True)).order_by(Coupon.id).all()
    uses = uses_by_code(db, [c.code for c in coupons]) if coupons else {}
    running = [c for c in coupons if status_of(c, uses.get(c.code, 0)) == "active"]
    if not running:
        return []
    everywhere = next((c for c in running if not c.event_ids), None)  # an old code made for every event
    by_event = {e: c for c in running for e in (c.event_ids or [])}
    query = db.query(Event).filter(Event.status == "published", Event.event_id.isnot(None))
    if not everywhere:
        query = query.filter(Event.event_id.in_([uuid.UUID(str(e)) for e in by_event]))
    events = query.all()
    dates: dict = {}
    for s in open_dates(db, [e.event_id for e in events]):
        dates.setdefault(s.event_id, []).append(s)

    out = []
    for event in events:
        coupon = by_event.get(str(event.event_id)) or everywhere
        trips = []
        for s in dates.get(event.event_id, []):
            data = s.schedule_data or {}
            basic = data.get("basic_details") or {}
            pickups = []
            for p in open_pickups(data):
                if p.get("room") == 0:
                    continue  # its biggest vehicle is full
                price = pickup_price(p)
                off = coupon_amount(coupon, price) if price > 0 else 0
                if off > 0:
                    pickups.append({
                        "pickup_point": p.get("pickup_point"), "city_name": p.get("city_name"),
                        "web_price": price, "price": round(price - off, 2), "saves": off,
                    })
            left = open_seats(data)
            if pickups and (left is None or left > 0):
                trips.append({
                    "schedule_id": str(s.schedule_id), "start_datetime": basic.get("start_datetime"),
                    "end_datetime": basic.get("end_datetime"), "seats_left": left, "pickups": pickups,
                })
        if not trips and coupon is everywhere:
            continue  # only trips that can be booked for a code made for every event
        trips.sort(key=lambda t: str(t["start_datetime"]))
        out.append({
            "event_id": str(event.event_id), "page_id": event.id, "title": event.title, "location": event.location,
            "cover_image_url": _photo(event),
            "code": coupon.code, "ends_on": coupon.ends_on, "part_payment": partner_terms(coupon), "dates": trips,
        })
    out.sort(key=lambda o: (not o["dates"], str(o["dates"][0]["start_datetime"]) if o["dates"] else o["title"].lower()))
    return out


# ------------------------------------------------------------------
# Bookings
# ------------------------------------------------------------------


def _departure(schedule) -> Optional[datetime]:
    """When the group leaves (the first pickup), India time."""
    leaves = departure_of(schedule.schedule_data) if schedule else None
    return leaves.astimezone(IST).replace(tzinfo=None) if leaves else None


def _pickup_of(booking, schedule) -> dict:
    pickups = ((schedule.schedule_data if schedule else None) or {}).get("pickups") or []
    return next((p for p in pickups if str(p.get("pickup_uuid")) == str(booking.pickup_uuid)), {})


def _booking_dict(row: tuple, codes: set[str], own: list) -> dict:
    booking, event, schedule, payment = row
    basic = ((schedule.schedule_data if schedule else None) or {}).get("basic_details") or {}
    pickup = _pickup_of(booking, schedule)
    cancelled = booking.booking_status == "CANCELLED"
    paid = float(payment.amount_paid or 0) if payment and payment.payment_status in ("SUCCESS", "PARTIALLY_REFUNDED", "REFUNDED") else 0.0
    now = now_ist()
    leaves, ends = _departure(schedule), _parse_dt(basic.get("end_datetime")) or _parse_dt(basic.get("start_datetime"))
    at = _parse_dt(pickup.get("pickup_datetime")) or leaves
    money = balance_info(booking, payment)
    due = booking.balance_due_by
    upcoming = not cancelled and bool(leaves and leaves > now)
    return {
        # Same names as GET /payments/my-bookings, so the website's ticket, receipt, balance and cancel parts work.
        "booking_id": str(booking.booking_id),
        "event_id": str(booking.event_id),
        "schedule_id": str(booking.schedule_id),
        "event_title": event.title if event else "Deleted event",
        "event_location": event.location if event else None,
        "start_datetime": basic.get("start_datetime"),
        "end_datetime": basic.get("end_datetime"),
        "pickup_point": pickup.get("pickup_point"),
        "pickup_city": pickup.get("city_name"),
        "pickup_datetime": pickup.get("pickup_datetime"),
        "number_of_people": booking.number_of_people,
        "price_per_person": booking.price_per_person,
        "subtotal": booking.subtotal,
        "discount_amount": booking.discount_amount,
        "coupon_code": booking.coupon_code,
        "coupon_discount": booking.coupon_discount,
        "final_amount": booking.final_amount,
        "currency": booking.currency,
        "booking_status": booking.booking_status,
        "payment_status": payment.payment_status if payment else "UNKNOWN",
        "amount_paid": paid,
        "refunded_amount": float(payment.refunded_amount or 0) if payment else 0,
        **money,
        "created_at": booking.created_at.isoformat() if booking.created_at else None,
        # Only on the dashboard
        "cover_image_url": _photo(event),
        "saved": float(booking.coupon_discount or 0) if booking.coupon_code in codes else 0,
        "mine": booking.user_id in own,  # made on this account, so it can be paid or cancelled here
        "traveller_name": booking.traveller_name,
        "traveller_phone": booking.traveller_phone,
        "reminded_at": f"{booking.partner_reminded_at.isoformat()}Z" if booking.partner_reminded_at else None,
        "upcoming": upcoming,
        "completed": not cancelled and bool(ends and ends < now),
        "needs_traveller": upcoming and not (booking.traveller_name and booking.traveller_phone),
        "needs_reminder": upcoming and not booking.partner_reminded_at and bool(at and now <= at <= now + timedelta(days=REMIND_DAYS)),
        "payment_soon": bool(money["balance_due"] > 0 and due and not money["balance_overdue"] and due <= today_ist() + timedelta(days=DUE_SOON_DAYS)),
    }


def _totals(bookings: list[dict]) -> dict:
    """Cancelled bookings are listed but not counted, like in admin."""
    kept = [b for b in bookings if b["booking_status"] != "CANCELLED"]

    def add(key, rows=kept):
        return round(sum(float(b[key] or 0) for b in rows), 2)

    return {
        "bookings": len(kept), "people": int(add("number_of_people")), "amount": add("final_amount"),
        "paid": round(add("amount_paid") - add("refunded_amount"), 2), "saved": add("saved"),
        "due": add("balance_due"), "overdue": add("balance_due", [b for b in kept if b["balance_overdue"]]),
    }


def _one(db: Session, partner: Vendor, booking_id: uuid.UUID) -> tuple:
    rows, _codes = partner_bookings(db, partner, booking_id)
    if not rows:
        raise HTTPException(status_code=404, detail="Booking not found.")
    return rows[0]


def _out(db: Session, partner: Vendor, booking_id: uuid.UUID) -> dict:
    rows, codes = partner_bookings(db, partner, booking_id)
    return _booking_dict(rows[0], codes, account_ids(db, partner))


def _must_be_ahead(row: tuple) -> None:
    leaves = _departure(row[2])
    if row[0].booking_status != "CONFIRMED":
        raise HTTPException(status_code=400, detail="This booking is cancelled.")
    if not leaves or leaves <= now_ist():
        raise HTTPException(status_code=400, detail="This trip has already left.")


@router.get("/dashboard")
def dashboard(partner: Vendor = Depends(current_partner), db: Session = Depends(get_db)):
    rows, codes = partner_bookings(db, partner)
    own = account_ids(db, partner)
    bookings = [_booking_dict(row, codes, own) for row in rows]
    unread = db.query(func.count(PartnerMessage.id)).filter(
        PartnerMessage.vendor_id == partner.id, PartnerMessage.from_partner.is_(False), PartnerMessage.read_at.is_(None),
    ).scalar() or 0
    return {
        "partner": {"name": partner.name, "contact_name": partner.contact_name},
        "totals": _totals(bookings),
        "offers": _offers(db, partner),
        "bookings": bookings,
        "unread_messages": unread,
    }


@router.put("/bookings/{booking_id}/traveller")
def save_traveller(booking_id: uuid.UUID, payload: TravellerIn, partner: Vendor = Depends(current_partner), db: Session = Depends(get_db)):
    """The main person who is really going. Can be changed until the group leaves."""
    row = _one(db, partner, booking_id)
    _must_be_ahead(row)
    booking = row[0]
    name, phone = clean_traveller(payload.name, payload.phone)
    if phone != booking.traveller_phone:
        booking.partner_reminded_at = None  # the new person hasn't been told yet
    booking.traveller_name, booking.traveller_phone = name, phone
    db.commit()
    return _out(db, partner, booking_id)


# ------------------------------------------------------------------
# Pickup reminder: the partner sends it from their own WhatsApp
# ------------------------------------------------------------------


def _day(value: datetime) -> str:
    return f"{value:%a}, {value.day} {value:%b %Y}"


def _time(value: datetime) -> str:
    return f"{value.hour % 12 or 12}:{value:%M} {'AM' if value.hour < 12 else 'PM'}"


def reminder_text(trip: dict, booking, partner_name: str) -> str:
    """What the participant needs on the day. Never the price: the partner's price is private."""
    sheet = trip["sheet"]
    start, end = _parse_dt(trip["start_datetime"]), _parse_dt(trip["end_datetime"])
    pickup = next((p for p in trip["pickups"] if p["pickup_uuid"] == str(booking.pickup_uuid)), None)
    lines = [f"Hi {(booking.traveller_name or 'there').split(' ')[0]},", f"Your trip *{trip['event_title']}* is coming up.", ""]
    if start:
        lines.append(f"*Trip date:* {_day(start)}" + (f" to {_day(end)}" if end and end.date() != start.date() else ""))
    if pickup:
        lines.append(f"*Pickup:* {', '.join(x for x in (pickup['pickup_point'], pickup['city_name']) if x)}")
        at = _parse_dt(pickup["pickup_datetime"])
        if at:
            night = " (the night before the trip)" if is_night_before(at, start) else ""
            early = f". Please come {sheet['reporting_minutes']} minutes early" if sheet["reporting_minutes"] else ""
            lines.append(f"*Pickup time:* {_day(at)}, {_time(at)}{night}{early}")
        note = sheet["pickup_notes"].get(pickup["pickup_uuid"])
        if note:
            lines.append(f"*Meet at:* {note}")
        if pickup["address"]:
            lines.append(f"*Address:* {pickup['address']}")
        if pickup["map_url"]:
            lines.append(f"*Map:* {pickup['map_url']}")
    people = booking.number_of_people
    lines.append(f"*Booked for:* {people} {'person' if people == 1 else 'people'}")

    team = [
        (label, " ".join(x for x in (name, phone) if x))
        for label, name, phone in (
            ("Coordinator", sheet["coordinator_name"], sheet["coordinator_phone"]),
            ("Second coordinator", sheet["second_coordinator_name"], sheet["second_coordinator_phone"]),
            ("Vehicle", sheet["vehicle_details"], None),
            ("Driver", sheet["driver_name"], sheet["driver_phone"]),
            ("Emergency", sheet["emergency_contact"], None),
        )
    ]
    if any(value for _label, value in team):
        lines += ["", *(f"*{label}:* {value}" for label, value in team if value)]
    if sheet["things_to_carry"]:
        lines += ["", "*Please carry:*", sheet["things_to_carry"].strip()]
    if sheet["instructions"]:
        lines += ["", "*Important:*", sheet["instructions"].strip()]
    lines += ["", "Please carry a government photo ID for every traveller.", "", "See you soon,", partner_name]
    return "\n".join(lines)


@router.get("/bookings/{booking_id}/reminder")
def reminder(booking_id: uuid.UUID, partner: Vendor = Depends(current_partner), db: Session = Depends(get_db)):
    row = _one(db, partner, booking_id)
    _must_be_ahead(row)
    booking = row[0]
    if not booking.traveller_phone:
        raise HTTPException(status_code=400, detail="Add the participant's name and phone first.")
    trip = _departure_detail(db, str(booking.schedule_id))  # has every customer: only the text leaves this function
    missing = []
    if not trip["sheet"]["ready"]:
        missing.append("the coordinator's name and phone")
    if not _parse_dt(_pickup_of(booking, row[2]).get("pickup_datetime")):
        missing.append("the pickup time")
    return {
        "name": booking.traveller_name, "phone": booking.traveller_phone,
        "text": reminder_text(trip, booking, partner.name), "missing": missing,
    }


@router.post("/bookings/{booking_id}/reminded")
def reminded(booking_id: uuid.UUID, partner: Vendor = Depends(current_partner), db: Session = Depends(get_db)):
    """WhatsApp was opened with the reminder (we can't know if it was really sent)."""
    row = _one(db, partner, booking_id)
    _must_be_ahead(row)
    row[0].partner_reminded_at = datetime.utcnow()
    db.commit()
    return _out(db, partner, booking_id)


# ------------------------------------------------------------------
# Messages with the team
# ------------------------------------------------------------------


@router.get("/messages")
def my_messages(partner: Vendor = Depends(current_partner), db: Session = Depends(get_db)):
    return {"messages": chat(db, partner.id, for_team=False)}


@router.post("/messages", status_code=201)
def send_message(payload: MessageIn, partner: Vendor = Depends(current_partner), db: Session = Depends(get_db)):
    if payload.booking_id:
        _one(db, partner, payload.booking_id)  # only their own booking
    sent = db.query(func.count(PartnerMessage.id)).filter(
        PartnerMessage.vendor_id == partner.id, PartnerMessage.from_partner.is_(True),
        PartnerMessage.created_at >= datetime.now(timezone.utc) - timedelta(hours=1),
    ).scalar() or 0
    if sent >= MESSAGES_PER_HOUR:
        raise HTTPException(status_code=429, detail="That's a lot of messages. Please wait a little, or call us.")
    add_message(db, partner.id, payload.body, from_partner=True, booking_id=payload.booking_id)
    return {"messages": chat(db, partner.id, for_team=False)}
