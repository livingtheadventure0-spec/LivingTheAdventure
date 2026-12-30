"""Seats left on a trip date, kept right as bookings come and go.

Every pickup has its own vehicle. It starts as a 17 seater, and when it is 80%
full it becomes a 20, 32, 40 and at last a 50 seater. Some seats in each vehicle
are for the team (capacity_pricing.team_seats), the others are for customers.
A base village has no vehicle, so its seats have no limit.
count_seats() counts the confirmed bookings again and writes the numbers on each
pickup (people, vehicle_seats, seats_left, room, grows_at), and the total on the
date (capacity_pricing.seats_available, None = no limit).

A date without pickups keeps the number the team typed:
- A confirmed booking takes its seats off that number; cancelling puts them back.
- bookings.seats_held says how many seats a booking took. It is empty for
  bookings made before this existed, so cancelling those changes nothing.
- If two people pay for the last seat at the same moment, both bookings stand
  and seats left stays at 0. The missing seats are covered first when someone
  on that date cancels.

Both functions only change the rows; the caller commits. They never raise: a
paid booking must be saved even if the seat count can't be updated.
"""
import logging
from datetime import datetime

from sqlalchemy import func
from sqlalchemy.orm import Session

from payment.model.Booking import Booking
from schedule.booking_window import IST, open_pickups
from schedule.model.model import EventSchedule

logger = logging.getLogger(__name__)

VEHICLES = (17, 20, 32, 40, 50)
GROWS_AT_PERCENT = 80
TEAM_SEATS = 2  # when the date doesn't say


def _number(value, default: int = 0) -> int:
    try:
        return max(int(value), 0)
    except (TypeError, ValueError):
        return default


def has_vehicle(pickup: dict) -> bool:
    """The team's own choice; until they choose, everything except a base village has one."""
    if isinstance(pickup.get("own_vehicle"), bool):
        return pickup["own_vehicle"]
    return "base village" not in f"{pickup.get('city_name')} {pickup.get('pickup_point')}".lower()


def pickup_seats(pickup: dict, people: int, team_seats: int) -> dict:
    """The pickup with its vehicle and seats for this many booked people."""
    if not has_vehicle(pickup):
        return {**pickup, "people": people, "vehicle_seats": None, "seats_left": None, "room": None, "grows_at": None}
    taken = people + _number(pickup.get("other_people"))  # booked, plus seats sold elsewhere
    for size in VEHICLES:
        seats = size - team_seats
        grows_at = -(-seats * GROWS_AT_PERCENT // 100)  # rounded up
        if taken < grows_at:
            break
    last = size == VEHICLES[-1]
    return {
        **pickup,
        "people": people,
        "vehicle_seats": size,
        "seats_left": max(seats - taken, 0),
        "room": max(VEHICLES[-1] - team_seats - taken, 0),  # what the biggest vehicle can still take
        "grows_at": None if last else grows_at,
    }


def counted(schedule_data: dict | None) -> bool:
    """True when this date's seats come from its vehicles."""
    pickups = (schedule_data or {}).get("pickups") or []
    return bool(pickups) and all("room" in p for p in pickups)


def _total(pickups: list[dict]) -> int | None:
    seats = sum(p.get("seats_left") or 0 for p in pickups)
    return None if not seats and any(p.get("room") is None for p in pickups) else seats


def with_vehicles(schedule_data: dict, people: dict) -> dict:
    """A copy of the date's details with every pickup's seats. people = {pickup id: booked people}"""
    capacity = schedule_data.get("capacity_pricing") or {}
    team = min(_number(capacity.get("team_seats"), TEAM_SEATS), VEHICLES[0] - 1)
    pickups = [pickup_seats(p, people.get(str(p.get("pickup_uuid")), 0), team) for p in schedule_data["pickups"]]
    going = sum(p["people"] + _number(p.get("other_people")) for p in pickups)
    return {
        **schedule_data,
        "pickups": pickups,
        "capacity_pricing": {
            **capacity,
            "team_seats": team,
            "seats_available": _total(pickups),
            "max_participants": going + sum(p["seats_left"] or 0 for p in pickups),
        },
    }


def count_seats(db: Session, date: EventSchedule | None) -> None:
    """Count this date's confirmed bookings again. The caller has locked the date, and commits."""
    if not date or not (date.schedule_data or {}).get("pickups"):
        return
    db.flush()
    rows = (
        db.query(Booking.pickup_uuid, func.sum(Booking.number_of_people))
        .filter(Booking.schedule_id == date.schedule_id, Booking.booking_status == "CONFIRMED")
        .group_by(Booking.pickup_uuid)
        .all()
    )
    date.schedule_data = with_vehicles(date.schedule_data, {str(pickup): int(people or 0) for pickup, people in rows})


def count_coming_dates(db: Session) -> int:
    """Dates saved before vehicles existed get their seats once (see app/upgrade.py)."""
    today = datetime.now(IST).date().isoformat()
    done = 0
    for (row_id,) in db.query(EventSchedule.id).order_by(EventSchedule.id).all():
        date = db.query(EventSchedule).filter(EventSchedule.id == row_id).first()
        data = (date.schedule_data if date else None) or {}
        start = str((data.get("basic_details") or {}).get("start_datetime") or "")
        if start[:10] < today or not data.get("pickups") or counted(data):
            continue
        count_seats(db, lock_date(db, EventSchedule.id == row_id))
        db.commit()
        done += 1
    return done


def open_seats(schedule_data: dict | None) -> int | None:
    """Seats a customer can book now: pickups that have closed don't count."""
    still_open = open_pickups(schedule_data) if counted(schedule_data) else []
    return _total(still_open) if still_open else seats_left(schedule_data)


def seats_left(schedule_data: dict | None) -> int | None:
    """The number on the date, or None when the team hasn't set one."""
    value = ((schedule_data or {}).get("capacity_pricing") or {}).get("seats_available")
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def with_seats(schedule_data: dict | None, seats: int) -> dict:
    """A copy of the date's details with another "seats left"."""
    data = dict(schedule_data or {})
    data["capacity_pricing"] = {**(data.get("capacity_pricing") or {}), "seats_available": seats}
    return data


def lock_date(db: Session, *conditions) -> EventSchedule | None:
    """The date as it is right now; others wait until this change is saved."""
    return db.query(EventSchedule).filter(*conditions).populate_existing().with_for_update().first()


def _held(db: Session, booking: Booking) -> int | None:
    """What the database says now (another request may have just saved it)."""
    return db.query(Booking.seats_held).filter(Booking.id == booking.id).scalar()


def take_seats(db: Session, booking: Booking) -> None:
    """Call when a booking becomes confirmed. Safe to call twice."""
    try:
        with db.begin_nested():
            date = lock_date(db, EventSchedule.schedule_id == booking.schedule_id)
            if date and (date.schedule_data or {}).get("pickups"):
                booking.seats_held = booking.number_of_people
                count_seats(db, date)
                return
            left = seats_left(date.schedule_data) if date else None
            if left is None or _held(db, booking) is not None:
                return
            taken = min(booking.number_of_people, max(left, 0))
            booking.seats_held = taken
            date.schedule_data = with_seats(date.schedule_data, max(left, 0) - taken)
            if taken < booking.number_of_people:
                logger.warning("Overbooked: booking %s needed %s seats, %s were left", booking.booking_id, booking.number_of_people, taken)
    except Exception:  # noqa: BLE001
        logger.exception("Couldn't take seats for booking %s", booking.booking_id)


def give_back_seats(db: Session, booking: Booking) -> int:
    """Call when a booking is cancelled. Returns how many seats opened again."""
    try:
        with db.begin_nested():
            date = lock_date(db, EventSchedule.schedule_id == booking.schedule_id)
            if date and (date.schedule_data or {}).get("pickups"):
                booking.seats_held = None
                before = sum(p.get("people") or 0 for p in date.schedule_data["pickups"])
                count_seats(db, date)
                return max(before - sum(p["people"] for p in date.schedule_data["pickups"]), 0)
            free = _held(db, booking) or 0
            if not date or not free:
                return 0
            booking.seats_held = None

            # Overbooked? Those people get these seats first.
            short = (
                db.query(Booking)
                .filter(
                    Booking.schedule_id == booking.schedule_id,
                    Booking.id != booking.id,
                    Booking.booking_status == "CONFIRMED",
                    Booking.seats_held < Booking.number_of_people,
                )
                .order_by(Booking.id)
                .all()
            )
            for other in short:
                extra = min(free, other.number_of_people - other.seats_held)
                other.seats_held += extra
                free -= extra

            left = seats_left(date.schedule_data)
            if left is None or not free:
                return 0
            date.schedule_data = with_seats(date.schedule_data, max(left, 0) + free)
            return free
    except Exception:  # noqa: BLE001
        logger.exception("Couldn't give back seats of booking %s", booking.booking_id)
        return 0
