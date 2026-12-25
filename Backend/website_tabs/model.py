from sqlalchemy import Boolean, Column, DateTime, Integer, String, Text
from sqlalchemy.sql import func

from database.database import Base


class WebsiteTab(Base):
    """One tab of the website: its place in the menu and its row of posters on the home page.

    The first tabs (Tours, Treks…) have their pages in the website's code and are `builtin`.
    Tabs added in the admin's Tab manager, e.g. Camping, open at /explore/<key>.
    `key` is also saved on the tab's events (events.event_type), banners (heroes.hero_type)
    and filters (event_filters.event_type), so it never changes.
    """

    __tablename__ = "website_tabs"

    id = Column(Integer, primary_key=True, index=True)
    key = Column(String, nullable=False, unique=True, index=True)
    name = Column(String, nullable=False)
    builtin = Column(Boolean, nullable=False, default=False)
    icon = Column(String, nullable=False, default="tent")
    heading = Column(String, nullable=True)  # the page's main heading; the name when empty
    description = Column(Text, nullable=True)  # shown on the page and to Google
    poster_shape = Column(String, nullable=False, default="vertical")  # vertical | horizontal; chosen once
    poster_size = Column(String, nullable=False, default="medium")  # small | medium | large
    show_on_home = Column(Boolean, nullable=False, default=True)
    show_in_menu = Column(Boolean, nullable=False, default=True)
    visible = Column(Boolean, nullable=False, default=False)
    position = Column(Integer, nullable=False, default=0)  # 0 is the top of the home page and the menu
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
