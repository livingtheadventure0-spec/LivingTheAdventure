from pydantic import BaseModel, Field
from typing import Optional, Any, Dict
from uuid import UUID
from datetime import datetime

class EventScheduleBase(BaseModel):
    event_id: UUID
    schedule_data: Dict[str, Any]
    status: Optional[str] = None

class EventScheduleCreate(EventScheduleBase):
    schedule_id: Optional[UUID] = None

class EventScheduleUpdate(EventScheduleBase):
    # "Seats left" when the form was opened. If the team didn't change it, bookings
    # made while the form was open must not be undone by saving.
    seats_seen: Optional[int] = None

class EventScheduleOut(EventScheduleBase):
    id: int
    schedule_id: Optional[UUID] = None
    created_at: Optional[datetime]
    updated_at: Optional[datetime]

    class Config:
        from_attributes = True
