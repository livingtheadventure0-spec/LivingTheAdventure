"""Cancel a trip date: stop new bookings, then settle every customer on it.

A date whose end time passed without being cancelled is a trip that happened.
A deleted date has lost its day, so the team says once which of the two it was.

    GET  /trip-cancel                       dates to look at, and the past ones (happened or cancelled)
    GET  /trip-cancel/{schedule_id}         the people on one date, and the dates they can move to
    POST /trip-cancel/{schedule_id}/close   cancel the date, with a reason: nobody new can book it
    POST /trip-cancel/{schedule_id}/happened  a deleted date: the trip took place
    POST /trip-cancel/bookings/{booking_id} settle one customer:
         REFUND   cancel and refund everything through Razorpay
         DIRECT   cancel; the money was already paid back outside Razorpay
         MOVE     keep the booking, on another date of the same event

One customer at a time on purpose: every refund is a separate, visible step.
"""
import logging
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from admin.service.access import load_admin, require_area
from authentication.model.model import User
from cancel_requests.emails import send
from cancel_requests.model import CancelRequest
from database.database import get_db
from event.model.model import Event
from logs.service.service import create_user_action_log
from part_payment.service import get_settings, today_ist
from payment.model.Booking import Booking
from payment.model.Payment import Payment
from payment.service.admin_actions import cancel_booking, online_parts
from payment.utils.utils import validate_capacity
from schedule.booking_window import IST, PICKUP_CLOSED_MESSAGE, _parse, booking_closed, open_pickups, pickup_closed
from schedule.model.model import EventSchedule
from schedule.seats import count_seats, give_back_seats, lock_date, open_seats, take_seats
from seat_alerts.email import trip_dates
from trip_cancel.emails import cancelled_email, moved_email
from trip_cancel.model import TripOutcome

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/trip-cancel", tags=["Cancel a trip"])
ADMIN = require_area("bookings")


def _basic(s: Optional[EventSchedule]) -> dict:
    return ((s.schedule_data if s else None) or {}).get("basic_details") or {}


def _is_cancelled(s: EventSchedule) -> bool:
    return (s.status or "").lower() == "cancelled"


def _ended(s: EventSchedule) -> bool:
    end = _parse(_basic(s).get("end_datetime")) or _parse(_basic(s).get("start_datetime"))
    return bool(end and end < datetime.now(IST))


def _outcome(db: Session, schedule_id) -> Optional[TripOutcome]:
    return db.query(TripOutcome).filter(TripOutcome.schedule_id == schedule_id).first()


def _state(s: Optional[EventSchedule], o: Optional[TripOutcome]) -> str:
    """upcoming, happened, cancelled, or unknown (deleted, and nobody said yet)."""
    if s:
        return "cancelled" if _is_cancelled(s) else "happened" if _ended(s) else "upcoming"
    return o.outcome.lower() if o else "unknown"


def _decide(db: Session, schedule_id, admin_id: str, outcome: str, reason: Optional[str], trip_day: Optional[date]) -> None:
    o = _outcome(db, schedule_id)
    if not o:
        o = TripOutcome(schedule_id=schedule_id)
        db.add(o)
    o.outcome, o.reason, o.trip_day, o.decided_by = outcome, reason, trip_day or o.trip_day, admin_id


def _name(user: Optional[User]) -> Optional[str]:
    if not user:
        return None
    return " ".join(p.strip() for p in (user.first_name, user.last_name) if p and p.strip()) or None


def _money(booking: Booking, payment: Optional[Payment]) -> dict:
    """What was paid, what is left to give back, and how much of that can go through Razorpay."""
    if not payment or payment.payment_status not in ("SUCCESS", "PARTIALLY_REFUNDED", "REFUNDED"):
        return {"paid": 0.0, "refunded": 0.0, "left": 0.0, "online": 0.0}
    paid, back = float(payment.amount_paid or 0), float(payment.refunded_amount or 0)
    left = round(max(0.0, paid - back), 2)
    online = round(sum(a for _, a in online_parts(booking, payment)) - back, 2) if payment.payment_status == "SUCCESS" else 0.0
    return {"paid": round(paid, 2), "refunded": round(back, 2), "left": left, "online": round(max(0.0, min(online, left)), 2)}


def _date_dict(schedule_id, event: Optional[Event], s: Optional[EventSchedule], o: Optional[TripOutcome]) -> dict:
    return {
        "schedule_id": str(schedule_id),
        "event_id": str(event.event_id) if event else None,
        "event_title": event.title if event else "Deleted event",
        "start_datetime": _basic(s).get("start_datetime") or (o.trip_day.isoformat() if o and o.trip_day else None),
        "end_datetime": _basic(s).get("end_datetime"),
        "deleted": s is None,
        "state": _state(s, o),
        "reason": o.reason if o and o.outcome == "CANCELLED" else None,
    }


@router.get("")
def list_dates(db: Session = Depends(get_db), _: str = Depends(ADMIN)):
    rows = (
        db.query(Booking, EventSchedule, Event, TripOutcome)
        .outerjoin(EventSchedule, EventSchedule.schedule_id == Booking.schedule_id)
        .outerjoin(Event, Event.event_id == Booking.event_id)
        .outerjoin(TripOutcome, TripOutcome.schedule_id == Booking.schedule_id)
        .filter(Booking.booking_status.in_(["CONFIRMED", "CANCELLED"]))
        .order_by(Booking.id.desc())
        .all()
    )
    found: dict = {}
    for b, s, event, o in rows:
        d = found.setdefault(str(b.schedule_id), {**_date_dict(b.schedule_id, event, s, o), "bookings": 0, "people": 0, "settled": 0, "last_booked_at": None})
        if b.booking_status == "CANCELLED":
            d["settled"] += 1
            continue
        d["bookings"] += 1
        d["people"] += b.number_of_people or 0
        d["last_booked_at"] = d["last_booked_at"] or (b.created_at.isoformat() if b.created_at else None)
    # Something to do: coming up, not decided yet, or cancelled with people still to settle.
    todo = [d for d in found.values() if d["bookings"] and d["state"] != "happened"]
    past = [d for d in found.values() if (d["state"] == "happened" and d["bookings"]) or (d["state"] == "cancelled" and not d["bookings"])]
    first = {"cancelled": 0, "unknown": 1, "upcoming": 2}
    return {
        "dates": sorted(todo, key=lambda d: (first[d["state"]], d["start_datetime"] or "")),
        "past": sorted(past, key=lambda d: d["start_datetime"] or "", reverse=True)[:30],
    }


def _load(db: Session, schedule_id: uuid.UUID):
    s = db.query(EventSchedule).filter(EventSchedule.schedule_id == schedule_id).first()
    rows = (
        db.query(Booking, Payment, User)
        .outerjoin(Payment, Payment.booking_id == Booking.booking_id)
        .outerjoin(User, User.user_id == Booking.user_id)
        .filter(Booking.schedule_id == schedule_id, Booking.booking_status.in_(["CONFIRMED", "CANCELLED"]))
        .order_by(Booking.id)
        .all()
    )
    if not s and not rows:
        raise HTTPException(status_code=404, detail="This trip date wasn't found.")
    event_id = s.event_id if s else rows[0][0].event_id
    return s, rows, db.query(Event).filter(Event.event_id == event_id).first(), event_id


def _open_dates(db: Session, event_id, not_this) -> list[EventSchedule]:
    found = db.query(EventSchedule).filter(EventSchedule.event_id == event_id, EventSchedule.schedule_id != not_this).all()
    found = [s for s in found if (s.status or "active").lower() == "active" and not booking_closed(s.schedule_data)]
    return sorted(found, key=lambda s: _basic(s).get("start_datetime") or "")


@router.get("/{schedule_id}")
def one_date(schedule_id: uuid.UUID, db: Session = Depends(get_db), _: str = Depends(ADMIN)):
    s, rows, event, event_id = _load(db, schedule_id)
    pickups = {str(p.get("pickup_uuid")): p for p in ((s.schedule_data if s else None) or {}).get("pickups") or []}
    return {
        "date": _date_dict(schedule_id, event, s, _outcome(db, schedule_id)),
        "bookings": [
            {
                "booking_id": str(b.booking_id),
                "number": b.id,
                "status": b.booking_status,
                "customer_name": b.traveller_name or _name(u),
                "phone": b.traveller_phone or (u.phone if u else None),
                "email": u.email if u else None,
                "people": b.number_of_people,
                "pickup": (pickups.get(str(b.pickup_uuid)) or {}).get("city_name"),
                "booked_at": b.created_at.isoformat() if b.created_at else None,
                "cancel_reason": b.cancel_reason,
                "money": _money(b, p),
            }
            for b, p, u in rows
        ],
        "move_to": [
            {
                "schedule_id": str(o.schedule_id),
                "start_datetime": _basic(o).get("start_datetime"),
                "seats": open_seats(o.schedule_data),
                "pickups": [
                    {"pickup_uuid": str(p.get("pickup_uuid")), "city": p.get("city_name"), "point": p.get("pickup_point"), "time": p.get("pickup_datetime"), "room": p.get("room"), "counted": "room" in p}
                    for p in open_pickups(o.schedule_data) if p.get("pickup_uuid")
                ],
            }
            for o in _open_dates(db, event_id, schedule_id)
        ],
    }


class CloseIn(BaseModel):
    reason: str = Field(..., max_length=500)
    trip_day: Optional[date] = None  # typed by the admin when the date was deleted


@router.post("/{schedule_id}/close")
def close_date(schedule_id: uuid.UUID, payload: CloseIn, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    reason = payload.reason.strip()
    if len(reason) < 3:
        raise HTTPException(status_code=400, detail="Write why the trip is cancelled.")
    s = db.query(EventSchedule).filter(EventSchedule.schedule_id == schedule_id).with_for_update().first()
    if not s:
        _load(db, schedule_id)  # 404 when no booking ever used it
    elif _state(s, None) == "happened":
        raise HTTPException(status_code=409, detail="This trip has already finished, so it can't be cancelled.")
    _decide(db, schedule_id, admin_id, "CANCELLED", reason, None if s else payload.trip_day)
    if s:
        s.status = "cancelled"
    db.commit()
    if s:
        from schedule.api.api import _refresh_event_state

        _refresh_event_state(db, s.event_id)
    day = _basic(s).get("start_datetime") or (payload.trip_day.isoformat() if payload.trip_day else None)
    create_user_action_log(
        db=db, user_id=admin_id, action="TRIP_CANCELLED", entity="EVENT_SCHEDULE", entity_id=str(s.id if s else schedule_id),
        description=f"Cancelled the trip date {trip_dates(day, None) if day else '(deleted date)'}: {reason}",
    )
    return {"cancelled": True}


class HappenedIn(BaseModel):
    trip_day: Optional[date] = None


@router.post("/{schedule_id}/happened")
def trip_happened(schedule_id: uuid.UUID, payload: HappenedIn, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    """Only for deleted dates. The others are marked by themselves when their end time passes."""
    s, rows, _event, _id = _load(db, schedule_id)
    if s:
        raise HTTPException(status_code=409, detail="This date still has its day, so it is marked by itself when the trip ends.")
    if payload.trip_day and payload.trip_day > today_ist():
        raise HTTPException(status_code=400, detail="That day hasn't come yet, so the trip can't have happened.")
    o = _outcome(db, schedule_id)
    if o and o.outcome == "CANCELLED" and any(b.booking_status == "CANCELLED" for b, _p, _u in rows):
        raise HTTPException(status_code=409, detail="Customers on this date were already told it is cancelled.")
    _decide(db, schedule_id, admin_id, "HAPPENED", None, payload.trip_day)
    db.commit()
    create_user_action_log(
        db=db, user_id=admin_id, action="TRIP_HAPPENED", entity="EVENT_SCHEDULE", entity_id=str(schedule_id),
        description="Marked a deleted trip date as a trip that happened",
    )
    return {"happened": True}


class SettleIn(BaseModel):
    action: Literal["REFUND", "DIRECT", "MOVE"]
    # What the admin saw on the button. If it changed since, nothing happens.
    amount: Optional[float] = Field(None, ge=0)
    new_schedule_id: Optional[uuid.UUID] = None
    new_pickup_uuid: Optional[str] = Field(None, max_length=100)
    note: str = Field("", max_length=1000)
    send_email: bool = True


@router.post("/bookings/{booking_id}")
def settle_booking(booking_id: uuid.UUID, payload: SettleIn, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    # Locked, so a double click or two admins can't settle the same person twice.
    b = db.query(Booking).filter(Booking.booking_id == booking_id).with_for_update().first()
    if not b:
        raise HTTPException(status_code=404, detail="Booking not found.")
    if b.booking_status != "CONFIRMED":
        raise HTTPException(status_code=409, detail="This booking is already cancelled or was never paid. Refresh the page.")
    old = db.query(EventSchedule).filter(EventSchedule.schedule_id == b.schedule_id).first()
    outcome = _outcome(db, b.schedule_id)
    if _state(old, outcome) != "cancelled":
        raise HTTPException(status_code=409, detail="Cancel the trip date first, and say why.")
    payment = db.query(Payment).filter(Payment.booking_id == b.booking_id).first()
    user = db.query(User).filter(User.user_id == b.user_id).first()
    event = db.query(Event).filter(Event.event_id == b.event_id).first()
    title = event.title if event else "your trip"
    start = _basic(old).get("start_datetime") or (outcome.trip_day.isoformat() if outcome and outcome.trip_day else None)
    when = trip_dates(start, _basic(old).get("end_datetime")) if start else None
    note, number = payload.note.strip(), b.id

    if payload.action == "MOVE":
        message = _move(db, b, payload, title, when, user, note)
        done = f"Moved booking #{number} to a new date"
        result = {"refunded": 0, "by_hand": 0}
    else:
        money = _money(b, payment)
        online = money["online"] if payload.action == "REFUND" else 0.0
        direct = money["left"] if payload.action == "DIRECT" else 0.0
        by_hand = round(money["left"] - online, 2) if payload.action == "REFUND" else 0.0
        if payload.amount is None or abs(payload.amount - (online or direct)) > 0.005:
            raise HTTPException(status_code=409, detail="The amount has changed. Refresh the page and check it again.")
        if payload.action == "REFUND" and online <= 0:
            raise HTTPException(status_code=400, detail="Nothing here can be refunded through Razorpay. Pay it back yourself, then choose \"Already paid back\".")
        why = f": {outcome.reason}" if outcome and outcome.reason else ""
        reason = f"Trip cancelled by us{why}" + (", paid back directly (not through Razorpay)" if direct else "")
        if direct:
            # So the totals are right and nobody refunds it again. Saved together with the cancellation.
            payment.refunded_amount = round(money["refunded"] + direct, 2)
            payment.refunded_at = datetime.utcnow()
            payment.payment_status = "REFUNDED"
        cancel_booking(db=db, booking_id=str(b.booking_id), admin_id=admin_id, reason=reason, refund_amount=online)
        message = cancelled_email(_name(user), title, when, online, direct, by_hand, note)
        done = f"Trip cancelled: booking #{number}, " + (f"refunded ₹{online:g} through Razorpay" if online else f"marked ₹{direct:g} as already paid back")
        result = {"refunded": online, "by_hand": by_hand}
        _close_request(db, b, admin_id, online + direct)

    create_user_action_log(db=db, user_id=admin_id, action="TRIP_CANCEL_SETTLED", entity="BOOKING", entity_id=str(booking_id), description=done)
    emailed = bool(payload.send_email and user and user.email) and send(user.email, *message)
    return {**result, "emailed": emailed}


def _close_request(db: Session, b: Booking, admin_id: str, amount: float) -> None:
    """The customer had also asked to cancel: that request is answered now."""
    r = db.query(CancelRequest).filter(CancelRequest.booking_id == b.booking_id, CancelRequest.status == "PENDING").first()
    if r:
        admin = load_admin(db, admin_id)
        r.status, r.refund_amount, r.team_note = "APPROVED", round(amount, 2), "We cancelled this trip."
        r.handled_by, r.handled_at = admin.name or admin.email, datetime.now(timezone.utc)
        db.commit()


def _move(db: Session, b: Booking, payload: SettleIn, title: str, when: Optional[str], user, note: str):
    new = db.query(EventSchedule).filter(EventSchedule.schedule_id == payload.new_schedule_id).with_for_update().first() if payload.new_schedule_id else None
    if not new or new.event_id != b.event_id or new.schedule_id == b.schedule_id:
        raise HTTPException(status_code=400, detail="Choose a new date of the same trip.")
    if (new.status or "active").lower() != "active" or booking_closed(new.schedule_data):
        raise HTTPException(status_code=409, detail="That date isn't open for booking any more. Choose another one.")
    pickup = next((p for p in (new.schedule_data or {}).get("pickups") or [] if str(p.get("pickup_uuid")) == payload.new_pickup_uuid), None)
    if not pickup:
        raise HTTPException(status_code=400, detail="Choose a pickup point.")
    if pickup_closed(new.schedule_data, pickup):
        raise HTTPException(status_code=409, detail=PICKUP_CLOSED_MESSAGE)
    validate_capacity(new.schedule_data, b.number_of_people, pickup)

    old = b.schedule_id
    give_back_seats(db, b)
    b.seats_held = None
    b.schedule_id = new.schedule_id
    b.pickup_uuid = payload.new_pickup_uuid
    b.attended = None
    start = _parse(_basic(new).get("start_datetime"))
    if b.balance_due_by and start:
        due = start.date() - timedelta(days=get_settings(db)["due_days_before"])
        b.balance_due_by = max(due, today_ist() + timedelta(days=1))
    db.flush()
    count_seats(db, lock_date(db, EventSchedule.schedule_id == old))  # without this booking
    take_seats(db, b)
    db.commit()
    return moved_email(_name(user), title, when, _basic(new), pickup, b.number_of_people, note)
