"""Seats left on a trip date, kept right as bookings come and go.

"Seats left" is the number the team types on the date
(schedule_data.capacity_pricing.seats_available).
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

from sqlalchemy.orm import Session

from payment.model.Booking import Booking
from schedule.model.model import EventSchedule

logger = logging.getLogger(__name__)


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
