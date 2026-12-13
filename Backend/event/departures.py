"""Upcoming departures for the website's /events page: every future trip date,
soonest first, with what a visitor needs to choose (price, cities, seats).

GET /events/departures   (public, cached at the CDN like the other listings)
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.cache import public_cache
from database.database import get_db
from event.model.model import Event
from event.service.service import serialize_event_media
from schedule.booking_window import booking_closed
from schedule.model.model import EventSchedule

router = APIRouter(prefix="/events", tags=["events"])
IST = timezone(timedelta(hours=5, minutes=30))


def _parse(value):
    """Schedule times are saved as India time without an offset ("2026-11-01T04:00")."""
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=IST)


@router.get("/departures", dependencies=[Depends(public_cache)])
def upcoming_departures(db: Session = Depends(get_db)):
    now = datetime.now(IST)
    rows = (
        db.query(EventSchedule, Event)
        .join(Event, Event.event_id == EventSchedule.event_id)
        .filter(Event.status == "published")
        .all()
    )

    media = {}
    out = []
    for schedule, event in rows:
        if str(schedule.status or "active").lower() != "active":
            continue
        if str(event.state or "").strip().lower().startswith("complete"):
            continue  # the trip page says Completed: an old date left on it
        data = schedule.schedule_data or {}
        basic = data.get("basic_details") or {}
        start = _parse(basic.get("start_datetime"))
        if not start or booking_closed(data, now):
            continue
        end = _parse(basic.get("end_datetime")) or start
        capacity = data.get("capacity_pricing") or {}
        pickups = data.get("pickups") or []

        prices = [float(p.get("price_per_person") or 0) for p in pickups]
        prices = [p for p in prices if p > 0]
        cities = []
        for p in sorted(pickups, key=lambda p: p.get("order_number") or 0):
            city = str(p.get("city_name") or "").strip()
            if city and city.lower() not in {c.lower() for c in cities}:
                cities.append(city)
        if not prices:
            continue  # no price yet: nothing a visitor can book

        if event.id not in media:
            m = serialize_event_media(event)
            media[event.id] = {
                "image": m.get("cover_image_url") or m.get("poster_horizontal_1_url"),
                "image_webp": (m.get("webp_urls") or {}).get("cover_image_url") or (m.get("webp_urls") or {}).get("poster_horizontal_1_url"),
            }

        seats = capacity.get("seats_available")
        out.append({
            "schedule_id": str(schedule.schedule_id),
            "event_id": str(event.event_id),
            "event_page_id": event.id,
            "title": event.title,
            "event_type": event.event_type,
            "state": event.state,
            "location": event.location,
            "difficulty": event.trek_difficulty_level or event.adventure_difficulty_level or event.peak_difficulty_level,
            "duration_days": basic.get("duration_days") or event.duration_days,
            "duration_nights": event.duration_nights,
            "start_datetime": basic.get("start_datetime"),
            "end_datetime": basic.get("end_datetime") or basic.get("start_datetime"),
            "nights_away": max((end.date() - start.date()).days, 0),
            "from_price": min(prices),
            "cities": cities,
            "seats_available": int(seats) if isinstance(seats, (int, float)) else None,
            "max_participants": capacity.get("max_participants"),
            "group_discount": any(p.get("discounts") for p in pickups),
            **media[event.id],
        })

    out.sort(key=lambda d: (_parse(d["start_datetime"]), d["title"]))
    return {"departures": out}
