"""One note about the whole event ("Carry your ID card"), shown with its day-by-day plan."""

import logging

from sqlalchemy.orm import Session

from event.model.model import Event

logger = logging.getLogger(__name__)


def general_notes(db: Session) -> dict:
    """Every event's note, by event_id. One small query per request.

    Read apart from the event itself, like the name pictures (event/title_art.py): a release that
    has not added the column yet only means "no note", never a broken page or booking.
    """
    if "general_notes" not in db.info:
        try:
            with db.begin_nested():
                rows = db.query(Event.event_id, Event.general_note_data).filter(Event.general_note_data.isnot(None)).all()
            db.info["general_notes"] = dict(tuple(row) for row in rows)
        except Exception as exc:  # noqa: BLE001
            logger.warning("Could not read general notes: %s", exc)
            db.info["general_notes"] = {}
    return db.info["general_notes"]


def general_note_out(db: Session | None, event_id) -> str | None:
    return general_notes(db).get(event_id) if db is not None else None


def save_general_note(db: Session, event: Event, note: str | None) -> None:
    event.general_note_data = (note or "").strip() or None
    db.info.pop("general_notes", None)
