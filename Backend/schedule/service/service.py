from sqlalchemy.orm import Session
from uuid import uuid4
from schedule.model.model import EventSchedule
from schedule.schema.schema import EventScheduleCreate, EventScheduleUpdate
from schedule.seats import count_seats, lock_date, seats_left, with_seats

def get_event_schedules(db: Session, skip: int = 0, limit: int = 50):
    return db.query(EventSchedule).offset(skip).limit(limit).all()

def get_event_schedule_by_id(db: Session, schedule_id: int):
    return db.query(EventSchedule).filter(EventSchedule.id == schedule_id).first()

def get_event_schedule_by_uuid(db: Session, schedule_uuid):
    return db.query(EventSchedule).filter(EventSchedule.schedule_id == schedule_uuid).first()

def create_event_schedule(db: Session, payload: EventScheduleCreate):
    schedule_uuid = payload.schedule_id or uuid4()
    db_schedule = EventSchedule(
        schedule_id=schedule_uuid,
        event_id=payload.event_id,
        schedule_data=payload.schedule_data,
        status=payload.status,
    )
    db.add(db_schedule)
    count_seats(db, db_schedule)
    db.commit()
    db.refresh(db_schedule)
    return db_schedule

def update_event_schedule(db: Session, db_schedule: EventSchedule, payload: EventScheduleUpdate):
    lock_date(db, EventSchedule.id == db_schedule.id)  # refreshes db_schedule too
    data = payload.schedule_data
    now = seats_left(db_schedule.schedule_data)
    if now is not None and payload.seats_seen is not None and seats_left(data) == payload.seats_seen:
        data = with_seats(data, now)
    db_schedule.schedule_data = data
    db_schedule.status = payload.status
    count_seats(db, db_schedule)  # with pickups, seats come from the bookings, not from the form
    db.commit()
    db.refresh(db_schedule)
    return db_schedule

def confirmed_on(db: Session, *schedule_ids) -> int:
    from payment.model.Booking import Booking

    return db.query(Booking).filter(Booking.schedule_id.in_(schedule_ids), Booking.booking_status == "CONFIRMED").count()

def why_not_delete(db: Session, *schedule_ids) -> str | None:
    """Deleting a booked date leaves those customers with no date and no pickup."""
    from datetime import datetime, timedelta
    from payment.model.Booking import Booking

    on_it = db.query(Booking).filter(Booking.schedule_id.in_(schedule_ids))
    booked = confirmed_on(db, *schedule_ids)
    if booked:
        return (
            f"{booked} {'booking uses' if booked == 1 else 'bookings use'} this date, so it can't be deleted. "
            "Cancelling the trip? Use Cancel a trip. Trip is over? Leave it: it is marked as happened by itself."
        )
    if on_it.filter(Booking.booking_status == "PENDING", Booking.created_at > datetime.utcnow() - timedelta(minutes=30)).count():
        return "Someone started paying for this date in the last 30 minutes, so it can't be deleted yet. Edit it and choose Hidden, then try again later."
    return None


def delete_event_schedule(db: Session, db_schedule: EventSchedule):
    db.delete(db_schedule)
    db.commit()

def get_event_schedules_by_event_id(db: Session, event_id):
    return db.query(EventSchedule).filter(EventSchedule.event_id == event_id).all()
