"""When booking closes: 1 hour before departure, separately for each pickup.

Pune can be closed while Mumbai or the base village is still open. The whole date
is closed when its last pickup has closed. Times are saved as India time without an offset ("2026-11-01T04:00").
The website shows the same rule: Frontend/myapp/src/utils/bookingWindow.js.
"""
from datetime import datetime, timedelta, timezone
from typing import Optional

IST = timezone(timedelta(hours=5, minutes=30))
CLOSES_BEFORE = timedelta(hours=1)
# A pickup this long before the start is an old date left on the form, not a real pickup.
PICKUP_LIMIT = timedelta(days=3)
CLOSED_MESSAGE = "Booking for this date is closed. It closes 1 hour before departure. Please choose another date."
PICKUP_CLOSED_MESSAGE = "Booking from this pickup is closed. It closes 1 hour before departure. Please choose another pickup or date."


def _parse(value) -> Optional[datetime]:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=IST)


def departure_of(schedule_data: Optional[dict]) -> Optional[datetime]:
    """When the first group leaves."""
    data = schedule_data or {}
    start = _parse((data.get("basic_details") or {}).get("start_datetime"))
    if not start:
        return None
    pickups = (_parse(p.get("pickup_datetime")) for p in data.get("pickups") or [])
    return min([start, *(p for p in pickups if p and start - PICKUP_LIMIT <= p)])


def pickup_closed(schedule_data: Optional[dict], pickup: Optional[dict], now: Optional[datetime] = None) -> bool:
    """True from 1 hour before this pickup leaves (never later than 1 hour before the trip starts)."""
    start = _parse(((schedule_data or {}).get("basic_details") or {}).get("start_datetime"))
    if not start:
        return True
    leaves = _parse((pickup or {}).get("pickup_datetime"))
    if not leaves or leaves < start - PICKUP_LIMIT:
        leaves = start
    return (now or datetime.now(IST)) >= min(leaves, start) - CLOSES_BEFORE


def open_pickups(schedule_data: Optional[dict], now: Optional[datetime] = None) -> list[dict]:
    """The pickups that can still be booked."""
    now = now or datetime.now(IST)
    return [p for p in (schedule_data or {}).get("pickups") or [] if not pickup_closed(schedule_data, p, now)]


def booking_closed(schedule_data: Optional[dict], now: Optional[datetime] = None) -> bool:
    """True when no pickup can be booked any more (and when the date has no start time)."""
    if (schedule_data or {}).get("pickups"):
        return not open_pickups(schedule_data, now)
    return pickup_closed(schedule_data, None, now)


def is_night_before(pickup, start) -> bool:
    """The pickup is in the evening (5 pm or later) of the day just before the trip starts."""
    return bool(pickup and start and (start.date() - pickup.date()).days == 1 and pickup.hour >= 17)
