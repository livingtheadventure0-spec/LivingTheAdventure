from sqlalchemy import Boolean, Column, DateTime, Integer, JSON, String
from sqlalchemy.sql import func

from database.database import Base


class TripGroup(Base):
    """A group of trips the team makes itself, e.g. "Near Pune", "Sahyadri" or "Upcoming events".

    It can be a row on the home page, a button inside the pages (Treks, Tours…) or both.
    `key` is its address, /explore/<key>, so it never changes and is never a website tab's key.
    """

    __tablename__ = "trip_groups"

    id = Column(Integer, primary_key=True, index=True)
    key = Column(String, nullable=False, unique=True, index=True)
    name = Column(String, nullable=False)
    kind = Column(String, nullable=False, default="picked")  # picked: event_ids | dates: every trip with an open date
    event_ids = Column(JSON, nullable=False, default=list)  # events.id
    show_on_home = Column(Boolean, nullable=False, default=True)
    home_place = Column(String, nullable=False, default="top")  # top: above the tabs' rows | bottom: below them | a tab's key: right after its row
    home_order = Column(Integer, nullable=True)  # among the groups in the same place; `position` when empty
    show_on_pages = Column(Boolean, nullable=False, default=True)  # for every page not in `pages`
    pages = Column(JSON, nullable=True)  # {tab key: its place on that page, or -1 when hidden there}
    poster_shape = Column(String, nullable=False, default="vertical")  # vertical | horizontal; home page only
    poster_size = Column(String, nullable=False, default="medium")  # small | medium | large
    visible = Column(Boolean, nullable=False, default=True)
    position = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
