from sqlalchemy import JSON, Boolean, Column, DateTime, Integer, String, Text
from sqlalchemy.sql import func

from database.database import Base


class Service(Base):
    """One service on the website's Development page (school camp, adventure park…).

    Marathi text is kept beside the English in fields ending in `_mr`; the website
    shows its language switch only when a service has some.
    """

    __tablename__ = "services"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String, nullable=False, unique=True, index=True)  # the page address; never changes
    name = Column(String, nullable=False)
    name_mr = Column(String, nullable=True)
    tagline = Column(String, nullable=True)
    tagline_mr = Column(String, nullable=True)
    description = Column(Text, nullable=True)
    description_mr = Column(Text, nullable=True)
    cover_url = Column(String, nullable=True)
    facts = Column(JSON, nullable=False, default=list)  # [{label, value, label_mr, value_mr}]
    sections = Column(JSON, nullable=False, default=list)  # [{title, title_mr, text, text_mr, items: [{name, name_mr, text, text_mr, photo_url, session}]}]
    safety = Column(JSON, nullable=False, default=list)  # [{text, text_mr}]
    questions = Column(JSON, nullable=False, default=list)  # [{question, answer, question_mr, answer_mr}]
    gallery = Column(JSON, nullable=False, default=list)  # [url]
    # The website makes a PDF and a PPT from this page by itself; a file uploaded here is used instead.
    brochure_url = Column(String, nullable=True)  # PDF
    presentation_url = Column(String, nullable=True)  # PPT
    form_type = Column(String, nullable=False, default="general")  # school | company | site | general
    show_attractions = Column(Boolean, nullable=False, default=False)  # the adventure park catalogue
    featured = Column(Boolean, nullable=False, default=False)  # larger card on the main page
    position = Column(Integer, nullable=False, default=0)
    status = Column(String, nullable=False, default="draft", index=True)  # draft | published
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class Attraction(Base):
    """Something we build in an adventure park (zipline, climbing wall…). One shared
    list, shown by every service with `show_attractions`."""

    __tablename__ = "service_attractions"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    group_name = Column(String, nullable=False, default="")  # heading it is listed under
    text = Column(Text, nullable=True)
    facts = Column(JSON, nullable=False, default=list)  # [{label, value}]
    photo_url = Column(String, nullable=True)
    position = Column(Integer, nullable=False, default=0)
    status = Column(String, nullable=False, default="draft", index=True)  # draft | published
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
