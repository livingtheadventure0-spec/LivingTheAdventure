from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session
from typing import List
from uuid import UUID

from app.cache import public_cache
from database.database import get_db

from schedule.service.service import (
    get_event_schedules,
    get_event_schedule_by_id,
    get_event_schedule_by_uuid,
    create_event_schedule,
    update_event_schedule,
    confirmed_on,
    delete_event_schedule,
    why_not_delete,
    get_event_schedules_by_event_id,
)

from schedule.schema.schema import (
    EventScheduleOut,
    EventScheduleCreate,
    EventScheduleUpdate,
)

from admin.service.access import require_area
from schedule.seats import counted, open_seats
from logs.service.service import create_user_action_log


def _refresh_event_state(db: Session, event_id) -> None:
    """New, changed or removed dates can change the event's state (e.g. Completed -> open)."""
    try:
        from event.auto_state import sync_event_states
        sync_event_states(db, [event_id])
    except Exception:
        db.rollback()  # never fail the date change because of this

router = APIRouter(
    prefix="/event-schedules",
    tags=["Event Schedules"],
)


@router.get(
    "/",
    dependencies=[Depends(public_cache)],
    response_model=List[EventScheduleOut],
)
def list_event_schedules(
    skip: int = 0,
    limit: int = 50,
    db: Session = Depends(get_db),
):
    return get_event_schedules(db, skip, limit)


@router.get(
    "/by-uuid/{schedule_uuid}",
    dependencies=[Depends(public_cache)],
    response_model=EventScheduleOut,
)
def read_event_schedule_by_uuid(
    schedule_uuid: UUID,
    db: Session = Depends(get_db),
):
    db_schedule = get_event_schedule_by_uuid(db, schedule_uuid)

    if not db_schedule:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Schedule not found",
        )

    return db_schedule


@router.get(
    "/by-event/{event_id}",
    dependencies=[Depends(public_cache)],
    response_model=List[EventScheduleOut],
)
def read_event_schedules_by_event_id(
    event_id: UUID,
    db: Session = Depends(get_db),
):
    schedules = get_event_schedules_by_event_id(db, event_id)

    if not schedules:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No schedules found for this event",
        )

    return schedules


@router.get("/seats/{event_id}")
def read_seats_left(event_id: UUID, response: Response, db: Session = Depends(get_db)):
    """Seats left on each date right now. The dates themselves come from a saved
    copy (see app/cache.py), which can be hours old."""
    response.headers["Cache-Control"] = "no-store"
    seats = {}
    for s in get_event_schedules_by_event_id(db, event_id):
        seats[str(s.schedule_id)] = open_seats(s.schedule_data)
        if counted(s.schedule_data):
            # Each pickup has its own vehicle: "date:pickup" -> its seats.
            for p in s.schedule_data["pickups"]:
                seats[f"{s.schedule_id}:{p.get('pickup_uuid')}"] = {"seats_left": p["seats_left"], "room": p["room"]}
    return seats


@router.get(
    "/{schedule_id}",
    dependencies=[Depends(public_cache)],
    response_model=EventScheduleOut,
)
def read_event_schedule(
    schedule_id: int,
    db: Session = Depends(get_db),
):
    db_schedule = get_event_schedule_by_id(db, schedule_id)

    if not db_schedule:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Schedule not found",
        )

    return db_schedule


@router.post(
    "/",
    response_model=EventScheduleOut,
    status_code=status.HTTP_201_CREATED,
)
def create_new_event_schedule(
    payload: EventScheduleCreate,
    db: Session = Depends(get_db),
    admin_id: str = Depends(require_area("events")),
):
    try:
        created = create_event_schedule(db, payload)

        create_user_action_log(
            db=db,
            user_id=admin_id,
            action="EVENT_SCHEDULE_CREATED",
            entity="EVENT_SCHEDULE",
            entity_id=str(created.id),
            description=(f"Event schedule '{created.id}' " "was created successfully"),
        )
        _refresh_event_state(db, created.event_id)

        return created

    except Exception:
        db.rollback()

        create_user_action_log(
            db=db,
            user_id=admin_id,
            action="EVENT_SCHEDULE_CREATED",
            entity="EVENT_SCHEDULE",
            description="Failed to create event schedule",
        )

        raise


@router.put(
    "/{schedule_id}",
    response_model=EventScheduleOut,
)
def update_existing_event_schedule(
    schedule_id: int,
    payload: EventScheduleUpdate,
    db: Session = Depends(get_db),
    admin_id: str = Depends(require_area("events")),
):
    db_schedule = get_event_schedule_by_id(db, schedule_id)

    if not db_schedule:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Schedule not found",
        )

    # Cancelling a booked date needs a reason, and its customers must be told.
    if (payload.status or "").lower() == "cancelled" and (db_schedule.status or "").lower() != "cancelled":
        booked = confirmed_on(db, db_schedule.schedule_id)
        if booked:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"{booked} {'booking uses' if booked == 1 else 'bookings use'} this date. Use the Cancel trip link to cancel it: you give a reason there and settle each customer.",
            )

    try:
        updated = update_event_schedule(
            db,
            db_schedule,
            payload,
        )

        create_user_action_log(
            db=db,
            user_id=admin_id,
            action="EVENT_SCHEDULE_UPDATED",
            entity="EVENT_SCHEDULE",
            entity_id=str(updated.id),
            description=(f"Event schedule '{updated.id}' " "was updated successfully"),
        )

        # Seats open again on a full date: email the people waiting for one.
        from seat_alerts.api import notify_after_schedule_change
        notify_after_schedule_change(db, updated)
        _refresh_event_state(db, updated.event_id)

        return updated

    except Exception:
        db.rollback()

        create_user_action_log(
            db=db,
            user_id=admin_id,
            action="EVENT_SCHEDULE_UPDATED",
            entity="EVENT_SCHEDULE",
            entity_id=str(schedule_id),
            description=(f"Failed to update event schedule '{schedule_id}'"),
        )

        raise


@router.delete(
    "/{schedule_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def remove_event_schedule(
    schedule_id: int,
    db: Session = Depends(get_db),
    admin_id: str = Depends(require_area("events")),
):
    db_schedule = get_event_schedule_by_id(db, schedule_id)

    if not db_schedule:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Schedule not found",
        )

    blocked = why_not_delete(db, db_schedule.schedule_id)
    if blocked:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=blocked)

    event_id = db_schedule.event_id
    try:
        delete_event_schedule(db, db_schedule)
        _refresh_event_state(db, event_id)

        create_user_action_log(
            db=db,
            user_id=admin_id,
            action="EVENT_SCHEDULE_DELETED",
            entity="EVENT_SCHEDULE",
            entity_id=str(schedule_id),
            description=(f"Event schedule '{schedule_id}' " "was deleted successfully"),
        )

        return

    except Exception:
        db.rollback()

        create_user_action_log(
            db=db,
            user_id=admin_id,
            action="EVENT_SCHEDULE_DELETED",
            entity="EVENT_SCHEDULE",
            entity_id=str(schedule_id),
            description=(f"Failed to delete event schedule '{schedule_id}'"),
        )

        raise
