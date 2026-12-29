"""An event's name drawn as a picture (a see-through PNG), shown on posters instead of plain text.

The written name is always kept: Google, tickets, emails and search use it, and the
website goes back to it when the picture is switched off or cannot load.
"""

import logging
from typing import Literal, Optional

from pydantic import AnyUrl, BaseModel, Field
from sqlalchemy.orm import Session

from event.model.model import Event
from upload.s3 import private_media_url

logger = logging.getLogger(__name__)

# The same words as in Frontend/myapp/src/components/Common/TitleArt.jsx
# and AdminFrontend/my-project/src/CreateEvent/TitleArtPicker.jsx.
Place = Literal[
    "top-left", "top-center", "top-right",
    "middle-left", "middle-center", "middle-right",
    "bottom-left", "bottom-center", "bottom-right",
]


class Spot(BaseModel):
    """Where the picture sits on a poster, and how big it is."""
    place: Place = "bottom-center"
    size: Literal["small", "medium", "large"] = "medium"
    # Fine changes on top of the place and size.
    scale: int = Field(100, ge=50, le=200)  # % of the chosen size
    x: int = Field(0, ge=-50, le=50)  # % of the poster's width; minus = left
    y: int = Field(0, ge=-50, le=50)  # % of the poster's height; minus = up
    shadow: int = Field(50, ge=0, le=100)  # around the letters
    shade: int = Field(100, ge=0, le=100)  # darkness of the photo behind the name


class TitleArt(BaseModel):
    show: Literal["text", "image"] = "text"
    url: Optional[AnyUrl] = None
    vertical: Spot = Spot()
    horizontal: Spot = Spot(place="bottom-left")


def title_arts(db: Session) -> dict:
    """Every event's name picture, by event_id. One small query per request.

    Read apart from the event itself, so a release that has not added the column
    yet only means "show the written name", never a broken page or booking.
    """
    if "title_arts" not in db.info:
        try:
            with db.begin_nested():
                rows = db.query(Event.event_id, Event.title_art_data).filter(Event.title_art_data.isnot(None)).all()
            db.info["title_arts"] = {event_id: art for event_id, art in rows}
        except Exception as exc:  # noqa: BLE001
            logger.warning("Could not read name pictures: %s", exc)
            db.info["title_arts"] = {}
    return db.info["title_arts"]


def title_art_out(db: Session | None, event_id) -> dict | None:
    art = title_arts(db).get(event_id) if db is not None else None
    return {**art, "url": private_media_url(art.get("url"))} if art else None


def save_title_art(db: Session, event: Event, art: dict | None) -> None:
    event.title_art_data = TitleArt.model_validate(art).model_dump(mode="json") if art else None
    db.info.pop("title_arts", None)
