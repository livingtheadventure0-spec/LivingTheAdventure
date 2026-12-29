"""Groups of trips made in the admin's Tab manager: Near Pune, Sahyadri, Upcoming events…

Website:  GET /tabs                 sends the visible groups together with the tabs
Admin:    GET /groups/all, POST, PUT /order, PUT /{id}, DELETE /{id}
          PUT /{id}/events/{event_id}   one trip in or out (the tick on the event form)     area "events"
"""
from __future__ import annotations

import logging
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from admin.service.access import require_area
from database.database import get_db
from event.model.model import Event
from logs.service.service import create_user_action_log
from trip_groups.model import TripGroup
from trip_groups.service import all_groups, public_group
from website_tabs.api import RESERVED, _key
from website_tabs.model import WebsiteTab

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/groups", tags=["trip groups"])
ADMIN = require_area("events")


class GroupIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    name: str = Field(..., min_length=2, max_length=30)
    kind: Literal["picked", "dates"] = "picked"
    event_ids: list[int] = Field(default_factory=list, max_length=500)
    show_on_home: bool = True
    home_place: Literal["top", "bottom"] = "top"
    show_on_pages: bool = True
    poster_shape: Literal["vertical", "horizontal"] = "vertical"
    poster_size: Literal["small", "medium", "large"] = "medium"
    visible: bool = True

    @field_validator("name")
    @classmethod
    def one_line(cls, value: str) -> str:
        return " ".join(value.split())


class OrderIn(BaseModel):
    ids: list[int] = Field(..., max_length=200)


class InsideIn(BaseModel):
    inside: bool


def _for_admin(g: TripGroup) -> dict:
    return {**public_group(g), "id": g.id, "visible": bool(g.visible), "position": g.position}


def _find(db: Session, group_id: int, lock: bool = False) -> TripGroup:
    query = db.query(TripGroup).filter(TripGroup.id == group_id)
    group = (query.with_for_update() if lock else query).first()
    if not group:
        raise HTTPException(status_code=404, detail="Group not found.")
    return group


def _check_name(db: Session, name: str, own_id: int | None = None) -> str:
    key = _key(name)
    if not key:
        raise HTTPException(status_code=422, detail="Use English letters or numbers in the name, e.g. Near Pune.")
    tab = db.query(WebsiteTab).filter((WebsiteTab.key == key) | (func.lower(WebsiteTab.name) == name.lower())).first()
    if key in RESERVED or tab:
        raise HTTPException(status_code=409, detail=f'The website already has a tab or page called "{name}". Choose another name.')
    for other in all_groups(db):
        if other.id != own_id and (other.key == key or other.name.lower() == name.lower()):
            raise HTTPException(status_code=409, detail=f'There is already a group called "{other.name}".')
    return key


def _existing(db: Session, ids: list[int]) -> list[int]:
    """The same ids in the same order, without repeats and without deleted events."""
    have = {i for (i,) in db.query(Event.id).filter(Event.id.in_(ids)).all()} if ids else set()
    return [i for i in dict.fromkeys(ids) if i in have]


def _log(db: Session, admin_id: str, action: str, group_id, description: str) -> None:
    try:
        create_user_action_log(db=db, user_id=admin_id, action=action, entity="TRIP_GROUP",
                               entity_id=str(group_id), description=description)
    except Exception:  # noqa: BLE001 - the change is saved; the log is a nicety
        db.rollback()
        logger.exception("Group log failed (%s)", action)


@router.get("/all")
def admin_groups(db: Session = Depends(get_db), _: str = Depends(ADMIN)):
    events = db.query(Event.id, Event.title, Event.event_type, Event.location, Event.status).order_by(Event.title).all()
    return {
        "groups": [_for_admin(g) for g in all_groups(db)],
        "events": [{"id": i, "title": title, "event_type": kind, "location": location or "", "live": status == "published"}
                   for i, title, kind, location, status in events],
    }


@router.post("", status_code=201)
def create_group(payload: GroupIn, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    key = _check_name(db, payload.name)
    last = db.query(func.max(TripGroup.position)).scalar()
    values = {**payload.model_dump(), "event_ids": _existing(db, payload.event_ids)}
    group = TripGroup(key=key, position=0 if last is None else last + 1, **values)
    db.add(group)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="There is already a group with this name.")
    out = _for_admin(group)
    _log(db, admin_id, "GROUP_CREATED", out["id"], f'Created trip group "{out["name"]}"')
    return out


@router.put("/order")
def reorder_groups(payload: OrderIn, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    groups = all_groups(db)
    place = {group_id: i for i, group_id in enumerate(payload.ids)}
    # A group another admin added meanwhile isn't in the list yet: it stays after the others.
    groups.sort(key=lambda g: place.get(g.id, len(place)))
    for position, group in enumerate(groups):
        group.position = position
    db.commit()
    out = [_for_admin(g) for g in groups]
    _log(db, admin_id, "GROUPS_REORDERED", "order", "Changed the trip group order: " + ", ".join(g["name"] for g in out))
    return {"groups": out}


@router.put("/{group_id}")
def update_group(group_id: int, payload: GroupIn, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    group = _find(db, group_id, lock=True)
    before = group.name
    if payload.name != before:
        _check_name(db, payload.name, own_id=group.id)  # its address stays the same, so shared links keep working
    for field, value in {**payload.model_dump(), "event_ids": _existing(db, payload.event_ids)}.items():
        setattr(group, field, value)
    db.commit()
    out = _for_admin(group)
    renamed = f' (was "{before}")' if before != out["name"] else ""
    _log(db, admin_id, "GROUP_UPDATED", group_id, f'Updated trip group "{out["name"]}"{renamed}')
    return out


@router.put("/{group_id}/events/{event_id}")
def set_event(group_id: int, event_id: int, payload: InsideIn, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    group = _find(db, group_id, lock=True)
    if group.kind != "picked":
        raise HTTPException(status_code=409, detail=f'"{group.name}" fills itself with the trips that have an open date.')
    event = db.query(Event.title).filter(Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")
    rest = [i for i in group.event_ids or [] if i != event_id]
    group.event_ids = [*rest, event_id] if payload.inside else rest
    db.commit()
    out = _for_admin(group)
    _log(db, admin_id, "GROUP_UPDATED", group_id, f'{"Added" if payload.inside else "Removed"} "{event.title}" {"to" if payload.inside else "from"} trip group "{out["name"]}"')
    return out


@router.delete("/{group_id}")
def delete_group(group_id: int, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    group = _find(db, group_id)
    name = group.name
    db.delete(group)
    db.commit()
    _log(db, admin_id, "GROUP_DELETED", group_id, f'Deleted trip group "{name}"')
    return {"deleted": group_id}
