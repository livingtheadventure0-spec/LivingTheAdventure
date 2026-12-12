from sqlalchemy import JSON, Column, DateTime, Integer, String, Text
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.sql import func

from database.database import Base


class Enquiry(Base):
    """A question or "I'm interested" from the website, kept so none get lost.

    kind:   INTEREST = "Interested" button on a launched trip (signed-in user)
            CONTACT  = Contact us form (anyone)
            SERVICE  = Development pages: school camp, adventure park… (anyone)
    status: NEW -> CONTACTED -> BOOKED or CLOSED (set by admins)
    """

    __tablename__ = "enquiries"

    id = Column(Integer, primary_key=True, index=True)
    kind = Column(String, nullable=False, index=True)
    status = Column(String, nullable=False, default="NEW", server_default="NEW", index=True)

    user_id = Column(PG_UUID(as_uuid=True), nullable=True, index=True)
    event_id = Column(PG_UUID(as_uuid=True), nullable=True, index=True)
    event_title = Column(String, nullable=True)  # kept even if the trip is renamed or deleted

    name = Column(String, nullable=True)
    phone = Column(String, nullable=True)
    email = Column(String, nullable=True)
    subject = Column(String, nullable=True)
    message = Column(Text, nullable=True)
    # SERVICE only: {service_slug, organisation, people, month, city, attractions: [name]}
    details = Column(JSON, nullable=True)

    admin_note = Column(Text, nullable=True)
    handled_by = Column(String, nullable=True)
    ip = Column(String, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
