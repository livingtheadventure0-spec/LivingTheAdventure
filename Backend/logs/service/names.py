"""Turn the IDs stored in activity logs into names people recognise.

Logs keep only IDs (who did it, what it was done to). For the admin Logs page
we look those up in one batch per page: the admin or customer behind user_id,
and the event / banner / customer behind entity_id. Anything deleted since
simply has no name; the page then says so.
"""
from __future__ import annotations

import uuid

from sqlalchemy.orm import Session

from admin.model.model import Admin
from authentication.model.model import User
from event.model.model import Event
from hero.model.model import Hero
from schedule.model.model import EventSchedule
from special.model.model import BestOFTheYear, UpcommingEvents


def _split_ids(values) -> tuple[set[int], set[uuid.UUID]]:
    ints, uuids = set(), set()
    for value in values:
        text = str(value or "").strip()
        if text.isdigit():
            ints.add(int(text))
        else:
            try:
                uuids.add(uuid.UUID(text))
            except ValueError:
                pass
    return ints, uuids


def _person_name(first, last, fallback) -> str:
    name = " ".join(p for p in (first, last) if p and str(p).strip()).strip()
    return name or fallback or "Customer"


def _event_titles(db: Session, event_uuids: set) -> dict[str, str]:
    if not event_uuids:
        return {}
    rows = db.query(Event.event_id, Event.title).filter(Event.event_id.in_(event_uuids)).all()
    return {str(eid): title for eid, title in rows}


def _rows_by_id(db: Session, model, uuid_column, ids) -> dict[str, object]:
    """Rows matched by integer primary key or by their UUID column, keyed by the logged text."""
    ints, uuids = _split_ids(ids)
    found = {}
    if ints:
        for row in db.query(model).filter(model.id.in_(ints)).all():
            found[str(row.id)] = row
    if uuids:
        for row in db.query(model).filter(uuid_column.in_(uuids)).all():
            found[str(getattr(row, uuid_column.key))] = row
    return found


def describe_logs(db: Session, items: list[dict]) -> list[dict]:
    """Adds `actor` ({name, email, kind}) and `target_name` to each log dict."""
    try:
        return _describe(db, items)
    except Exception:  # noqa: BLE001 - names are a nicety; never break the Logs page
        db.rollback()
        return items


def _describe(db: Session, items: list[dict]) -> list[dict]:
    user_ids = {str(i.get("user_id")) for i in items if i.get("user_id")}

    admins = {}
    if user_ids:
        for a in db.query(Admin).filter(Admin.admin_id.in_(user_ids)).all():
            admins[str(a.admin_id)] = a
    customers = {}
    _, customer_uuids = _split_ids(user_ids - set(admins))
    if customer_uuids:
        for u in db.query(User).filter(User.user_id.in_(customer_uuids)).all():
            customers[str(u.user_id)] = u

    by_entity: dict[str, set[str]] = {}
    for i in items:
        if i.get("entity") and i.get("entity_id"):
            by_entity.setdefault(i["entity"].upper(), set()).add(str(i["entity_id"]))

    targets: dict[tuple[str, str], str] = {}

    # Events: logged with the number ID (admin pages) or the UUID (favourites).
    events = _rows_by_id(db, Event, Event.event_id, by_entity.get("EVENT", set()))
    for key, ev in events.items():
        targets[("EVENT", key)] = ev.title

    heroes = _rows_by_id(db, Hero, Hero.hero_id, by_entity.get("HERO", set()))
    hero_events = _event_titles(db, {h.event_id for h in heroes.values() if not h.title and h.event_id})
    for key, h in heroes.items():
        targets[("HERO", key)] = h.title or hero_events.get(str(h.event_id)) or "Home banner"

    linked = (
        ("EVENT_SCHEDULE", EventSchedule, EventSchedule.schedule_id),
        ("BEST_OF_THE_YEAR", BestOFTheYear, BestOFTheYear.bestoftheyear_id),
        ("UPCOMING_EVENT", UpcommingEvents, UpcommingEvents.upcomming_event_id),
    )
    for entity, model, uuid_col in linked:
        rows = _rows_by_id(db, model, uuid_col, by_entity.get(entity, set()))
        titles = _event_titles(db, {r.event_id for r in rows.values() if r.event_id})
        for key, r in rows.items():
            if titles.get(str(r.event_id)):
                targets[(entity, key)] = titles[str(r.event_id)]

    _, target_users = _split_ids(by_entity.get("USER", set()))
    if target_users:
        for u in db.query(User).filter(User.user_id.in_(target_users)).all():
            targets[("USER", str(u.user_id))] = _person_name(u.first_name, u.last_name, u.phone)
    for eid in by_entity.get("ADMIN", set()):
        a = admins.get(eid) or db.query(Admin).filter(Admin.admin_id == eid).first()
        if a:
            targets[("ADMIN", eid)] = a.name or a.email

    for i in items:
        uid = str(i.get("user_id") or "")
        if uid in admins:
            a = admins[uid]
            i["actor"] = {"kind": "admin", "name": a.name or a.email, "email": a.email}
        elif uid in customers:
            u = customers[uid]
            i["actor"] = {"kind": "customer", "name": _person_name(u.first_name, u.last_name, u.phone), "email": u.email, "phone": u.phone}
        else:
            i["actor"] = None
        key = ((i.get("entity") or "").upper(), str(i.get("entity_id") or ""))
        i["target_name"] = targets.get(key)
    return items
