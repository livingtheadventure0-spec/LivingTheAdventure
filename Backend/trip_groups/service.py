"""Reading trip groups for the website. Kept apart from the API, so website_tabs can use it too."""
from __future__ import annotations

import logging

from sqlalchemy.orm import Session

from trip_groups.model import TripGroup

logger = logging.getLogger(__name__)


def all_groups(db: Session) -> list[TripGroup]:
    return db.query(TripGroup).order_by(TripGroup.position, TripGroup.id).all()


def visible_groups(db: Session) -> list[TripGroup]:
    """For visitors. Before a release has made the table there are no groups, never a broken page."""
    try:
        with db.begin_nested():
            return [g for g in all_groups(db) if g.visible]
    except Exception as exc:  # noqa: BLE001
        logger.warning("Could not read trip groups: %s", exc)
        return []


def public_group(g: TripGroup) -> dict:
    return {
        "key": g.key, "name": g.name, "kind": g.kind, "event_ids": g.event_ids or [],
        "show_on_home": bool(g.show_on_home), "home_place": g.home_place, "show_on_pages": bool(g.show_on_pages),
        "poster_shape": g.poster_shape, "poster_size": g.poster_size,
    }
