"""When booking closes for a trip date: 1 hour before the group leaves.

The group leaves at the first pickup, which is often the night before the trip
starts. Times are saved as India time without an offset ("2026-11-01T04:00").
The website shows the same rule: Frontend/myapp/src/utils/bookingWindow.js.
"""
from datetime import datetime, timedelta, timezone
from typing import Optional

IST = timezone(timedelta(hours=5, minutes=30))
CLOSES_BEFORE = timedelta(hours=1)
# A pickup this long before the start is an old date left on the form, not a real pickup.
PICKUP_LIMIT = timedelta(days=3)
CLOSED_MESSAGE = "Booking for this date is closed. It closes 1 hour before departure. Please choose another date."


def _parse(value) -> Optional[datetime]:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=IST)


def departure_of(schedule_data: Optional[dict]) -> Optional[datetime]:
    data = schedule_data or {}
    start = _parse((data.get("basic_details") or {}).get("start_datetime"))
    if not start:
        return None
    pickups = (_parse(p.get("pickup_datetime")) for p in data.get("pickups") or [])
    return min([start, *(p for p in pickups if p and start - PICKUP_LIMIT <= p)])


def booking_closed(schedule_data: Optional[dict], now: Optional[datetime] = None) -> bool:
    """True from 1 hour before departure (and when the date has no start time)."""
    departure = departure_of(schedule_data)
    return not departure or (now or datetime.now(IST)) >= departure - CLOSES_BEFORE


def is_night_before(pickup, start) -> bool:
    """The pickup is in the evening (5 pm or later) of the day just before the trip starts."""
    return bool(pickup and start and (start.date() - pickup.date()).days == 1 and pickup.hour >= 17)
