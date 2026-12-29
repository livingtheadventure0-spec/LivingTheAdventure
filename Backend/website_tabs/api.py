"""The website's tabs, managed in the admin's Tab manager: Tours, Treks… and new ones such as Camping.

Website:  GET /tabs              the visible ones; their order is the order of the menu and of the home page rows.
                               Also the trip groups (Near Pune…), see trip_groups/api.py
Admin:    GET /tabs/all, POST, PUT /{id}, PUT /order, DELETE /{id}     area "events"
"""
from __future__ import annotations

import logging
import re
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from admin.service.access import require_area
from app.cache import public_cache
from database.database import get_db
from event.model.model import Event
from event_filters.model import EventFilter
from hero.model.model import Hero
from logs.service.service import create_user_action_log
from trip_groups.model import TripGroup
from trip_groups.service import public_groups
from website_tabs.model import WebsiteTab

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/tabs", tags=["website tabs"])
ADMIN = require_area("events")

# The website's own tabs. Their pages are in the website's code (Frontend/myapp/src/tabs/tabs.js).
BUILTIN = (
    {"key": "trip", "name": "Tours", "icon": "bag"},
    {"key": "trek", "name": "Treks", "icon": "hike"},
    {"key": "adventure", "name": "Adventure Activity", "icon": "tent"},
    {"key": "peak", "name": "Peak Expedition", "icon": "peak"},
    {"key": "special_event", "name": "Special Event", "icon": "star", "poster_shape": "horizontal", "show_in_menu": False},
    {"key": "best_of_the_year", "name": "Best Of The Year", "icon": "star", "poster_shape": "horizontal", "show_in_menu": False},
    # Camps and parks have their own page, not events, so no row on the home page.
    {"key": "development", "name": "Development", "icon": "tree", "show_on_home": False},
)
MENU_ONLY = {"development"}

# Words already used by the website's own tabs, pages and home page rows.
RESERVED = {
    "home", "all", "order", "trek", "treks", "trip", "trips", "tour", "tours", "track", "adventure", "adventures",
    "adventure-activity", "adventure-activities", "peak", "peaks", "peek", "peak-expedition", "peak-expeditions",
    "special-event", "special-events", "best-of-the-year", "development", "events", "event", "upcoming-dates", "popular",
}
Icon = Literal["tent", "campfire", "water", "boat", "bike", "car", "camera", "beach", "snow", "star", "map",
               "parachute", "horse", "family", "school", "food"]

Shape = Literal["vertical", "horizontal"]  # of the posters in the tab's home page row

# Home page row names typed on events that mean one of the website's own tabs.
# The same as `rows` in Frontend/myapp/src/tabs/tabs.js.
ROWS = {
    "trip": "trip", "trips": "trip", "tour": "trip", "tours": "trip", "trek": "trek", "treks": "trek",
    "adventure": "adventure", "adventure activity": "adventure", "adventure activities": "adventure",
    "peak": "peak", "peak expedition": "peak", "peak expeditions": "peak",
    "special event": "special_event", "special events": "special_event", "best of the year": "best_of_the_year",
}


class TabUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    name: str = Field(..., min_length=2, max_length=30)
    icon: Icon = "tent"
    heading: str = Field("", max_length=90)
    description: str = Field("", max_length=600)
    poster_size: Literal["small", "medium", "large"] = "medium"
    show_on_home: bool = True
    show_in_menu: bool = True
    visible: bool = False
    poster_shape: Shape | None = None  # left out: stays as it is

    @field_validator("name")
    @classmethod
    def one_line(cls, value: str) -> str:
        return " ".join(value.split())


class TabIn(TabUpdate):
    poster_shape: Shape


class BuiltinUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    poster_size: Literal["small", "medium", "large"] = "medium"
    show_on_home: bool = True
    show_in_menu: bool = True
    visible: bool = True
    poster_shape: Shape | None = None


class OrderIn(BaseModel):
    ids: list[int] = Field(..., max_length=200)


def seed_builtin_tabs(db: Session) -> None:
    """The website's own tabs, added once. Order and choices made later in the admin are kept."""
    have = {key for (key,) in db.query(WebsiteTab.key).all()}
    last = db.query(func.max(WebsiteTab.position)).scalar()
    position = -1 if last is None else last
    for tab in BUILTIN:
        if tab["key"] not in have:
            position += 1
            db.add(WebsiteTab(builtin=True, visible=True, position=position, **tab))
    db.commit()


def _key(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:40].strip("-")


def _public(t: WebsiteTab) -> dict:
    return {
        "key": t.key, "name": t.name, "builtin": bool(t.builtin), "icon": t.icon,
        "heading": t.heading or "", "description": t.description or "",
        "poster_shape": t.poster_shape, "poster_size": t.poster_size,
        "show_on_home": bool(t.show_on_home), "show_in_menu": bool(t.show_in_menu),
    }


def _counts(db: Session, model, column, *only) -> dict[str, int]:
    out: dict[str, int] = {}
    for value, n in db.query(column, func.count(model.id)).filter(*only).group_by(column).all():
        key = str(value or "").strip().lower()
        key = "peak" if key == "peek" else key  # the Peak page's banners are saved as "peek"
        out[key] = out.get(key, 0) + n
    return out


def home_row(label: str | None, kind: str | None, added: dict[str, str]) -> str | None:
    """The key of the tab whose home page row an event is in. `added`: {name in small letters: key} of tabs made in the admin."""
    label = (label or "").strip().lower()
    kind = (kind or "").strip().lower()
    return (ROWS.get(label) or added.get(label)) if label else ("peak" if kind == "peek" else kind.replace(" ", "_"))


def _missing_posters(db: Session) -> dict[str, dict[str, list[str]]]:
    """Per tab, the live events in its home page row without a vertical or a horizontal poster."""
    added = {t.name.lower(): t.key for t in all_tabs(db) if not t.builtin}
    out: dict[str, dict[str, list[str]]] = {}
    for title, label, kind, tall, wide in db.query(
        Event.title, Event.label, Event.event_type, Event.poster_vertical_3_url, Event.poster_horizontal_1_url,
    ).filter(Event.status == "published").order_by(Event.title).all():
        row = out.setdefault(home_row(label, kind, added) or "", {"vertical": [], "horizontal": []})
        if not tall:
            row["vertical"].append(title)
        if not wide:
            row["horizontal"].append(title)
    return out


def _for_admin(db: Session, tabs: list[WebsiteTab]) -> list[dict]:
    events = _counts(db, Event, Event.event_type)
    live = _counts(db, Event, Event.event_type, Event.status == "published")
    banners = _counts(db, Hero, Hero.hero_type)
    filters = _counts(db, EventFilter, EventFilter.event_type)
    missing = _missing_posters(db)
    return [{
        **_public(t), "missing_posters": missing.get(t.key, {"vertical": [], "horizontal": []}), "id": t.id, "visible": bool(t.visible), "position": t.position, "menu_only": t.key in MENU_ONLY,
        "events": events.get(t.key, 0), "live_events": live.get(t.key, 0),
        "banners": banners.get(t.key, 0), "filters": filters.get(t.key, 0),
    } for t in tabs]


def all_tabs(db: Session) -> list[WebsiteTab]:
    return db.query(WebsiteTab).order_by(WebsiteTab.position, WebsiteTab.id).all()


def added_tabs(db: Session) -> list[WebsiteTab]:
    """Visible tabs made in the admin (the website's own ones have their pages in the code)."""
    return [t for t in all_tabs(db) if t.visible and not t.builtin]


def _find(db: Session, tab_id: int) -> WebsiteTab:
    tab = db.query(WebsiteTab).filter(WebsiteTab.id == tab_id).first()
    if not tab:
        raise HTTPException(status_code=404, detail="Tab not found.")
    return tab


def _check_name(db: Session, name: str, own_id: int | None = None) -> str:
    key = _key(name)
    if not key:
        raise HTTPException(status_code=422, detail="Use English letters or numbers in the name, e.g. Camping.")
    if key in RESERVED:
        raise HTTPException(status_code=409, detail=f'The website already uses "{name}". Choose another name.')
    for other in db.query(WebsiteTab).all():
        if other.id != own_id and (other.key == key or other.name.lower() == name.lower()):
            raise HTTPException(status_code=409, detail=f'There is already a tab called "{other.name}".')
    if db.query(TripGroup.id).filter((TripGroup.key == key) | (func.lower(TripGroup.name) == name.lower())).first():
        raise HTTPException(status_code=409, detail=f'There is already a group called "{name}". Choose another name.')
    return key


def _log(db: Session, admin_id: str, action: str, tab_id, description: str) -> None:
    try:
        create_user_action_log(db=db, user_id=admin_id, action=action, entity="WEBSITE_TAB",
                               entity_id=str(tab_id), description=description)
    except Exception:  # noqa: BLE001 - the change is saved; the log is a nicety
        db.rollback()
        logger.exception("Tab log failed (%s)", action)


@router.get("", dependencies=[Depends(public_cache)])
def public_tabs(db: Session = Depends(get_db)):
    tabs = all_tabs(db)
    return {"tabs": [_public(t) for t in tabs if t.visible], "groups": public_groups(db, tabs)}


@router.get("/all")
def admin_tabs(db: Session = Depends(get_db), _: str = Depends(require_area("events", "heroes"))):
    return {"tabs": _for_admin(db, all_tabs(db))}


@router.post("", status_code=201)
def create_tab(payload: TabIn, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    key = _check_name(db, payload.name)
    # Events already saved under this word would appear in the new tab by surprise.
    if db.query(Event.id).filter(func.lower(Event.event_type) == key).first():
        raise HTTPException(status_code=409, detail=f'Some events already use the type "{key}". Choose another name.')
    last = db.query(func.max(WebsiteTab.position)).scalar()
    tab = WebsiteTab(key=key, builtin=False, position=0 if last is None else last + 1, **payload.model_dump())
    db.add(tab)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="There is already a tab with this name.")
    db.refresh(tab)
    out = _for_admin(db, [tab])[0]
    _log(db, admin_id, "TAB_CREATED", tab.id, f'Created website tab "{payload.name}" ({payload.poster_shape} posters)')
    return out


@router.put("/order")
def reorder_tabs(payload: OrderIn, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    tabs = all_tabs(db)
    place = {tab_id: i for i, tab_id in enumerate(payload.ids)}
    # A tab another admin added meanwhile isn't in the list yet: it stays after the others.
    tabs.sort(key=lambda t: place.get(t.id, len(place)))
    for position, tab in enumerate(tabs):
        tab.position = position
    db.commit()
    out = {"tabs": _for_admin(db, tabs)}
    _log(db, admin_id, "TABS_REORDERED", "order", "Changed the website tab order: " + ", ".join(t["name"] for t in out["tabs"]))
    return out


@router.put("/{tab_id}")
def update_tab(tab_id: int, payload: TabUpdate | BuiltinUpdate, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    tab = _find(db, tab_id)
    before = tab.name
    if bool(tab.builtin) != isinstance(payload, BuiltinUpdate):
        raise HTTPException(status_code=422, detail=(
            f'The name and texts of "{tab.name}" are part of the website and can\'t be changed here.' if tab.builtin
            else "Give the tab a name."))
    values = payload.model_dump(exclude_none=True)
    if tab.key in MENU_ONLY:
        values["show_on_home"] = False
    if values.get("name", before) != before:
        _check_name(db, values["name"], own_id=tab.id)
        # The home page row is named on each event: keep those in the row that was just renamed.
        db.query(Event).filter(Event.event_type == tab.key, func.lower(Event.label) == before.lower()).update(
            {Event.label: values["name"]}, synchronize_session=False)
    for field, value in values.items():
        setattr(tab, field, value)
    db.commit()
    db.refresh(tab)
    out = _for_admin(db, [tab])[0]
    renamed = f' (was "{before}")' if before != out["name"] else ""
    _log(db, admin_id, "TAB_UPDATED", tab.id, f'Updated website tab "{out["name"]}"{renamed}')
    return out


@router.delete("/{tab_id}")
def delete_tab(tab_id: int, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    tab = _find(db, tab_id)
    if tab.builtin:
        raise HTTPException(status_code=409, detail=f'"{tab.name}" is part of the website. You can hide it instead.')
    counts = _for_admin(db, [tab])[0]
    used = [f"{counts[what]} {what if counts[what] != 1 else what[:-1]}" for what in ("events", "banners", "filters") if counts[what]]
    if used:
        listed = " and ".join(filter(None, [", ".join(used[:-1]), used[-1]]))
        raise HTTPException(status_code=409, detail=(
            f'"{tab.name}" still has {listed}. Move or delete them first, or hide the tab instead.'))
    name = tab.name
    db.delete(tab)
    db.commit()
    _log(db, admin_id, "TAB_DELETED", tab_id, f'Deleted website tab "{name}"')
    return {"deleted": tab_id}
