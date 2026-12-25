"""Website filters per page, managed from the admin (area "events").

Each filter has sub-filters (options). Events store the ids of the options they
belong to in `events.filter_tags`; the website reads both to show the filters.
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
from event_filters.model import EventFilter
from logs.service.service import create_user_action_log
from website_tabs.model import WebsiteTab

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/event-filters", tags=["event filters"])

PAGES = ("trip", "trek", "adventure", "peak", "special_event")
MAX_OPTIONS = 40


class OptionIn(BaseModel):
    id: Optional[str] = Field(None, max_length=40)
    label: str = Field(..., min_length=1, max_length=60)

    @field_validator("label")
    @classmethod
    def strip_label(cls, value: str) -> str:
        value = " ".join(value.split())
        if not value:
            raise ValueError("Sub-filter name can't be empty.")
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


def _out(f: EventFilter) -> dict:
    return {
        "id": f.id,
        "event_type": f.event_type,
        "name": f.name,
        "position": f.position,
        "visible": bool(f.visible),
        "match_pickup_city": bool(f.match_pickup_city),
        "options": list(f.options or []),
    }


def _clean_options(options: list[OptionIn], existing_ids: set[str]) -> list[dict]:
    """Keep known ids (so ticked events stay ticked); give new sub-filters a fresh id."""
    out, seen_labels, used = [], set(), set()
    for opt in options:
        key = opt.label.lower()
        if key in seen_labels:
            raise HTTPException(status_code=422, detail=f'"{opt.label}" is listed twice.')
        seen_labels.add(key)
        oid = opt.id if opt.id and opt.id in existing_ids and opt.id not in used else None
        while not oid or oid in used:
            oid = secrets.token_hex(4)
        used.add(oid)
        out.append({"id": oid, "label": opt.label})
    return out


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
    return {"filters": [_out(f) for f in rows if f.options]}


@router.get("/all")
def all_filters(db: Session = Depends(get_db), _: str = Depends(require_area("events"))):
    rows = db.query(EventFilter).order_by(EventFilter.event_type, EventFilter.position, EventFilter.id).all()
    return {"filters": [_out(f) for f in rows]}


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
        options=_clean_options(payload.options, set()),
    )
    db.add(f)
    db.commit()
    db.refresh(f)
    _safe_log(db, admin_id, "FILTER_CREATED", f, f'Created website filter "{f.name}"')
    return _out(f)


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
    existing = {str(o.get("id")) for o in (f.options or []) if isinstance(o, dict)}
    f.name = payload.name
    f.visible = payload.visible
    f.match_pickup_city = payload.match_pickup_city
    f.options = _clean_options(payload.options, existing)
    if f.event_type != payload.event_type:
        f.event_type = payload.event_type
    db.commit()
    db.refresh(f)
    _safe_log(db, admin_id, "FILTER_UPDATED", f, f'Updated website filter "{f.name}"')
    return _out(f)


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
