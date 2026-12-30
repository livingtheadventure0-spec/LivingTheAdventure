"""Website filters per page, managed from the admin (area "events").

Each filter has choices (options). Events store the ids of the options they
belong to in `events.filter_tags`; the website reads both to show the filters.
An option with a `group` has the trips of that group (trip_groups) instead.
"""
from __future__ import annotations

import logging
import secrets
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from admin.service.access import require_area
from database.database import get_db
from event.model.model import Event
from event_filters.model import EventFilter
from logs.service.service import create_user_action_log
from schedule.booking_window import booking_closed, open_pickups
from schedule.model.model import EventSchedule
from trip_groups.model import TripGroup
from website_tabs.model import WebsiteTab

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/event-filters", tags=["event filters"])

PAGES = ("trip", "trek", "adventure", "peak", "special_event")
MAX_OPTIONS = 40


class OptionIn(BaseModel):
    id: Optional[str] = Field(None, max_length=40)
    label: str = Field(..., min_length=1, max_length=60)
    # Both can be left out: they stay as they are.
    group: Optional[str] = Field(None, max_length=40)  # key of a trip group that fills this choice
    event_ids: Optional[list[int]] = Field(None, max_length=1000)  # the page's events ticked for it

    @field_validator("label")
    @classmethod
    def strip_label(cls, value: str) -> str:
        value = " ".join(value.split())
        if not value:
            raise ValueError("Choice name can't be empty.")
        return value


class FilterIn(BaseModel):
    event_type: str
    name: str = Field(..., min_length=1, max_length=60)
    visible: bool = True
    match_pickup_city: bool = False
    options: list[OptionIn] = Field(default_factory=list, max_length=MAX_OPTIONS)

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        value = " ".join(value.split())
        if not value:
            raise ValueError("Filter name can't be empty.")
        return value


class OrderIn(BaseModel):
    event_type: str
    ids: list[int]


def _check_page(db: Session, event_type: str) -> None:
    """A filter belongs to one of the website's own tabs or to a tab made in the admin."""
    if event_type not in PAGES and not db.query(WebsiteTab.id).filter(WebsiteTab.key == event_type).first():
        raise HTTPException(status_code=422, detail="Choose one of the website's pages for this filter.")


def _groups(db: Session) -> dict[str, list[int]]:
    """The groups a choice can use: the ones whose trips are ticked by the team."""
    return {g.key: list(g.event_ids or []) for g in db.query(TripGroup).filter(TripGroup.kind == "picked").all()}


def _out(f: EventFilter, groups: dict[str, list[int]]) -> dict:
    """For the website. A choice filled by a group has its `event_ids`; the others go by the events' own ticks."""
    options = []
    for o in f.options or []:
        option = {"id": o.get("id"), "label": o.get("label")}
        if o.get("group") in groups:  # a deleted group: back to the ticks
            option.update(group=o["group"], event_ids=groups[o["group"]])
        options.append(option)
    return {
        "id": f.id,
        "event_type": f.event_type,
        "name": f.name,
        "position": f.position,
        "visible": bool(f.visible),
        "match_pickup_city": bool(f.match_pickup_city),
        "options": options,
    }


# Adventure events without a Water / Land / Air tick are sorted by their words.
# The same as ACTIVITY_GROUPS in Frontend/myapp/src/components/View/ViewAll.jsx.
ACTIVITY_WORDS = {
    "water": ("water", "rafting", "kayak", "canoe", "boat", "scuba", "snorkel", "swim", "river", "lake", "jet ski", "surf",
              "banana ride", "cliff jump"),
    "land": ("climb", "rappel", "trek", "hik", "camp", "valley", "pinnacle", "fort", "jungle", "cycl", "atv", "bouldering",
             "caving", "via ferrata", "zorb"),
    "air": ("paraglid", "parasail", "paramotor", "skydiv", "zipline", "zip line", "flying fox", "bungee", "hot air",
            "giant swing", "sky cycl"),
}


def _ticks(event) -> list[str]:
    """The choices an event is in on the website, not counting groups and pickup cities."""
    ticks = list(dict.fromkeys([*(event.filter_tags or []), *(event.activity_types or [])]))
    if event.event_type == "adventure" and not any(t in ACTIVITY_WORDS for t in ticks):
        text = f"{event.adventure_activity_category or ''} {event.title}".lower()
        ticks += [key for key, words in ACTIVITY_WORDS.items() if any(w in text for w in words)] or ["land"]
    return ticks


def _page_types(event_type: str) -> tuple[str, ...]:
    return ("peak", "peek") if event_type == "peak" else (event_type,)


def _pickup_cities(db: Session) -> dict:
    """{event uuid: cities with a pickup on a date that can still be booked}, as the website reads them."""
    out: dict = {}
    for event_id, status, data in db.query(EventSchedule.event_id, EventSchedule.status, EventSchedule.schedule_data).all():
        if str(status or "active").lower() == "active" and not booking_closed(data):
            cities = out.setdefault(event_id, set())
            cities.update(str(p.get("city_name") or "").strip().lower() for p in open_pickups(data))
    return out


def _for_admin(db: Session, filters: list[EventFilter]) -> list[dict]:
    """With each choice's trips: `event_ids` (ticked, or of its group) and `city_ids` (added by their pickup city)."""
    groups = _groups(db)
    events = db.query(Event.id, Event.event_id, Event.event_type, Event.title, Event.adventure_activity_category,
                      Event.filter_tags, Event.activity_types).order_by(Event.id).all()
    cities = _pickup_cities(db) if any(f.match_pickup_city for f in filters) else {}
    ticks = {e.id: set(_ticks(e)) for e in events}
    out = []
    for f in filters:
        here = [e for e in events if e.event_type in _page_types(f.event_type)]
        row = _out(f, groups)
        for option in row["options"]:
            if "group" in option:
                option["event_ids"] = [e.id for e in here if e.id in set(option["event_ids"])]
                option["city_ids"] = []
                continue
            city = str(option["label"]).strip().lower()
            option["event_ids"] = [e.id for e in here if option["id"] in ticks[e.id]]
            option["city_ids"] = [e.id for e in here if f.match_pickup_city and city in cities.get(e.event_id, ())]
        out.append(row)
    return out


def _clean_options(options: list[OptionIn], before: list[dict]) -> list[dict]:
    """Keep known ids (so ticked events stay ticked); give new choices a fresh id."""
    known = {str(o.get("id")): o for o in before if isinstance(o, dict)}
    out, seen_labels, used = [], set(), set()
    for opt in options:
        key = opt.label.lower()
        if key in seen_labels:
            raise HTTPException(status_code=422, detail=f'"{opt.label}" is listed twice.')
        seen_labels.add(key)
        oid = opt.id if opt.id and opt.id in known and opt.id not in used else None
        group = opt.group if "group" in opt.model_fields_set else known.get(oid, {}).get("group")
        while not oid or oid in used:
            oid = secrets.token_hex(4)
        used.add(oid)
        out.append({"id": oid, "label": opt.label, **({"group": group} if group else {})})
    return out


def _tick_events(db: Session, f: EventFilter, sent: list[OptionIn]) -> None:
    """Save the trips ticked for each choice on the events themselves, where the event form keeps them too."""
    picks = {saved["id"]: set(opt.event_ids) for saved, opt in zip(f.options, sent)
             if opt.event_ids is not None and not saved.get("group")}
    if not picks:
        return
    for event in db.query(Event).filter(Event.event_type.in_(_page_types(f.event_type))).with_for_update().all():
        ticks = _ticks(event)
        add = [oid for oid, ids in picks.items() if event.id in ids and oid not in ticks]
        drop = {oid for oid, ids in picks.items() if event.id not in ids and oid in ticks}
        if not add and not drop:
            continue
        activities = [t for t in event.activity_types or [] if t not in drop]
        event.activity_types = activities
        event.filter_tags = [t for t in [*ticks, *add] if t not in drop and t not in activities]


def _safe_log(db: Session, admin_id: str, action: str, f: EventFilter, description: str) -> None:
    try:
        create_user_action_log(db=db, user_id=admin_id, action=action, entity="EVENT_FILTER",
                               entity_id=str(f.id), description=description)
    except Exception:  # noqa: BLE001 - the change is saved; the log is a nicety
        db.rollback()
        logger.exception("Filter log failed (%s)", action)


# Starting filters, created once per page while that page has none (all editable in the admin).
# Adventure "Activity" keeps the old fixed Water / Land / Air ids so existing events stay grouped.
DEFAULT_FILTERS = {
    "adventure": [
        {"name": "Activity", "options": [("water", "Water sports"), ("land", "Land activities"), ("air", "Air sports")]},
        {"name": "Area", "options": [("sahyadri", "Sahyadri"), ("himalaya", "Himalaya")]},
    ],
    "trip": [
        {"name": "Trip type", "options": [("weekend", "Weekend trip"), ("north-india", "North India"),
                                          ("south-india", "South India"), ("international", "International")]},
        {"name": "Starting from", "match_pickup_city": True,
         "options": [("pune", "Pune"), ("mumbai", "Mumbai"), ("delhi", "Delhi")]},
    ],
}


def seed_default_filters(db: Session) -> None:
    added = False
    for event_type, groups in DEFAULT_FILTERS.items():
        if db.query(EventFilter).filter(EventFilter.event_type == event_type).first():
            continue  # the page already has filters (or the admin made their own)
        for position, group in enumerate(groups):
            db.add(EventFilter(
                event_type=event_type, name=group["name"], position=position, visible=True,
                match_pickup_city=group.get("match_pickup_city", False),
                options=[{"id": oid, "label": label} for oid, label in group["options"]],
            ))
            added = True
    if added:
        db.commit()


@router.get("")
def public_filters(event_type: str = Query(...), db: Session = Depends(get_db)):
    rows = (
        db.query(EventFilter)
        .filter(EventFilter.event_type == event_type, EventFilter.visible.is_(True))
        .order_by(EventFilter.position, EventFilter.id)
        .all()
    )
    groups = _groups(db) if any(o.get("group") for f in rows for o in f.options or []) else {}
    return {"filters": [_out(f, groups) for f in rows if f.options]}


@router.get("/all")
def all_filters(db: Session = Depends(get_db), _: str = Depends(require_area("events"))):
    rows = db.query(EventFilter).order_by(EventFilter.event_type, EventFilter.position, EventFilter.id).all()
    return {"filters": _for_admin(db, rows)}


@router.post("")
def create_filter(payload: FilterIn, db: Session = Depends(get_db), admin_id: str = Depends(require_area("events"))):
    _check_page(db, payload.event_type)
    last = (
        db.query(EventFilter.position).filter(EventFilter.event_type == payload.event_type)
        .order_by(EventFilter.position.desc()).first()
    )
    f = EventFilter(
        event_type=payload.event_type, name=payload.name, visible=payload.visible,
        match_pickup_city=payload.match_pickup_city, position=(last[0] + 1) if last else 0,
        options=_clean_options(payload.options, []),
    )
    db.add(f)
    _tick_events(db, f, payload.options)
    db.commit()
    db.refresh(f)
    _safe_log(db, admin_id, "FILTER_CREATED", f, f'Created website filter "{f.name}"')
    return _for_admin(db, [f])[0]


@router.put("/order")
def reorder_filters(payload: OrderIn, db: Session = Depends(get_db), _: str = Depends(require_area("events"))):
    rows = {f.id: f for f in db.query(EventFilter).filter(EventFilter.event_type == payload.event_type).all()}
    for pos, fid in enumerate(payload.ids):
        if fid in rows:
            rows[fid].position = pos
    db.commit()
    return {"ok": True}


@router.put("/{filter_id}")
def update_filter(filter_id: int, payload: FilterIn, db: Session = Depends(get_db),
                  admin_id: str = Depends(require_area("events"))):
    f = db.query(EventFilter).filter(EventFilter.id == filter_id).first()
    if not f:
        raise HTTPException(status_code=404, detail="Filter not found.")
    _check_page(db, payload.event_type)
    f.name = payload.name
    f.visible = payload.visible
    f.match_pickup_city = payload.match_pickup_city
    f.options = _clean_options(payload.options, f.options or [])
    if f.event_type != payload.event_type:
        f.event_type = payload.event_type
    _tick_events(db, f, payload.options)
    db.commit()
    db.refresh(f)
    _safe_log(db, admin_id, "FILTER_UPDATED", f, f'Updated website filter "{f.name}"')
    return _for_admin(db, [f])[0]


@router.delete("/{filter_id}")
def delete_filter(filter_id: int, db: Session = Depends(get_db), admin_id: str = Depends(require_area("events"))):
    f = db.query(EventFilter).filter(EventFilter.id == filter_id).first()
    if not f:
        raise HTTPException(status_code=404, detail="Filter not found.")
    name = f.name
    db.delete(f)
    db.commit()
    _safe_log(db, admin_id, "FILTER_DELETED", f, f'Deleted website filter "{name}"')
    return {"deleted": filter_id}
