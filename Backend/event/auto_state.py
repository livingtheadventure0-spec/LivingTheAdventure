"""Keep each event's state in step with its trip dates.

Rules, for published events that have at least one active date (India time):
- the last trip is running right now  -> "In Progress"
- the last date has finished          -> "Completed"
- new dates were added after that     -> "Launched Now!" (booking open again)

"Upcoming", "Sold Out" and "Launched Now!" are left alone while future dates
exist, and "Upcoming" (Coming soon) is never changed, so a state the team picked
by hand is kept. Events with no dates at all
are never touched.

Runs daily from Vercel cron, whenever trip dates are added/changed/removed, and
when an admin opens the Dashboard. The Dashboard also lists finished events that
still need their next dates.
"""

import hmac
import os
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from event.model.model import Event
from schedule.model.model import EventSchedule
from trips.api import _parse_dt

IST = timezone(timedelta(hours=5, minutes=30))

IN_PROGRESS = "In Progress"
COMPLETED = "Completed"
OPEN = "Launched Now!"
# States that mean "this trip is over or running": reopen these when new dates arrive.
REOPEN_FROM = {COMPLETED.lower(), IN_PROGRESS.lower(), ""}


def _now_ist() -> datetime:
    return datetime.now(IST).replace(tzinfo=None)


def _span(schedule: EventSchedule):
    basic = ((schedule.schedule_data or {}).get("basic_details") or {})
    start = _parse_dt(basic.get("start_datetime"))
    end = _parse_dt(basic.get("end_datetime")) or start
    if start and end and end.time() == datetime.min.time() and len(str(basic.get("end_datetime") or "")) <= 10:
        end = end + timedelta(days=1)  # a date with no time means "until the end of that day"
    return start, end


def _active_spans(db: Session, event_ids=None) -> dict:
    q = db.query(EventSchedule)
    if event_ids is not None:
        q = q.filter(EventSchedule.event_id.in_(list(event_ids)))
    spans: dict = {}
    for schedule in q.all():
        if str(schedule.status or "active").lower() != "active":
            continue
        start, end = _span(schedule)
        if start and end:
            spans.setdefault(schedule.event_id, []).append((start, end))
    return spans


def wanted_state(current: str, spans: list, now: datetime):
    """The state an event should have now, or None to leave it as it is."""
    if not spans:
        return None
    state = (current or "").strip().lower()
    if any(start > now for start, _ in spans):
        # More dates ahead: keep booking open, reopen a finished event.
        return OPEN if state in REOPEN_FROM else None
    if any(start <= now <= end for start, end in spans):
        return IN_PROGRESS
    if state.startswith("upcoming"):
        return None  # "Coming soon" picked by hand: keep it (it still shows in "needs dates")
    return COMPLETED


def sync_event_states(db: Session, event_ids=None) -> list[dict]:
    """Update states that are out of date. Returns what changed."""
    q = db.query(Event).filter(Event.status == "published")
    if event_ids is not None:
        ids = [i for i in event_ids if i]
        if not ids:
            return []
        q = q.filter(Event.event_id.in_(ids))
    events = q.all()
    if not events:
        return []
    spans = _active_spans(db, [e.event_id for e in events])
    now = _now_ist()
    changes = []
    for event in events:
        target = wanted_state(event.state, spans.get(event.event_id, []), now)
        if target and target != (event.state or ""):
            changes.append({"event_id": str(event.event_id), "title": event.title, "from": event.state, "to": target})
            event.state = target
    if changes:
        db.commit()
    return changes


def events_needing_dates(db: Session) -> list[dict]:
    """Published events whose dates have all finished: they need new dates."""
    events = db.query(Event).filter(Event.status == "published").all()
    spans = _active_spans(db, [e.event_id for e in events])
    now = _now_ist()
    out = []
    for event in events:
        own = spans.get(event.event_id, [])
        if own and all(end < now for _, end in own):
            out.append({
                "id": event.id,
                "event_id": str(event.event_id),
                "title": event.title,
                "event_type": event.event_type,
                "state": event.state,
                "last_trip_ended": max(end for _, end in own).isoformat(),
            })
    out.sort(key=lambda e: e["last_trip_ended"], reverse=True)
    return out


def cron_allowed(headers) -> bool:
    secret = os.getenv("CRON_SECRET") or ""
    if secret:
        return hmac.compare_digest(headers.get("authorization") or "", f"Bearer {secret}")
    # Without CRON_SECRET only Vercel's scheduler; the worst a copy can do is
    # bring states up to date a little early, which is harmless.
    return (headers.get("user-agent") or "").startswith("vercel-cron")
