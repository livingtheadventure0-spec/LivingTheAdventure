from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import String, and_, cast, func, or_, select
from sqlalchemy.orm import Session

from admin.model.model import Admin
from admin.service.access import require_area
from authentication.model.model import User
from database.database import get_db
from event.model.model import Event
from logs.model.model import SystemLogs
from logs.schema.scheam import UserActionLogResponse
from logs.service.names import describe_logs
from schedule.model.model import EventSchedule

router = APIRouter(prefix="/logs", tags=["logs"])

# Groups for the Logs page filter: action name prefixes.
LOG_GROUPS = {
    "admins": ("ADMIN_",),
    "events": ("EVENT_", "BEST_OF_THE_YEAR_", "UPCOMING_EVENT_", "TRIP_"),
    "website": ("TAB", "GROUP", "FILTER_", "HERO_", "HOME_ARRANGED", "PAGE_ARRANGED", "SERVICE_", "ATTRACTION_"),
    "partners": ("VENDOR_", "PARTNER_DEAL", "B2B_"),
    "mailbox": ("MAILBOX_",),
    "payments": ("PAYMENT_",),
    "customers": ("USER_", "FAVOURITE_"),
}

# Every place that logs a problem writes it one of these ways. Looking for the word
# "fail" alone would also find an email with the subject "Your payment failed".
FAILED = or_(
    SystemLogs.action.like("%\\_FAILED"),
    SystemLogs.description.ilike("failed to %"),
    SystemLogs.description == "Payment verification failed",
)
# Days are days in India, where the team works (the server's clock is UTC).
DAY = func.date(func.timezone("Asia/Kolkata", SystemLogs.created_at))
PERSON = cast(SystemLogs.user_id, String)  # admins keep their id as text, customers as a UUID


def _matches(term: str, admins: list[Admin]):
    """The words in the log itself, the name of who did it, or the event it was done to."""
    word = term.strip().lower()
    like = "%" + word.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
    events = Event.title.ilike(like)
    event_ids = select(cast(Event.id, String)).where(events).union(select(cast(Event.event_id, String)).where(events))
    dates = select(EventSchedule).join(Event, Event.event_id == EventSchedule.event_id).where(events)
    date_ids = dates.with_only_columns(cast(EventSchedule.id, String)).union(dates.with_only_columns(cast(EventSchedule.schedule_id, String)))
    full_name = func.concat_ws(" ", User.first_name, User.last_name)
    return or_(
        SystemLogs.description.ilike(like),
        SystemLogs.action.ilike(like),
        SystemLogs.entity_id.ilike(like),
        PERSON.in_([a.admin_id for a in admins if word in f"{a.name or ''} {a.email}".lower()]),
        SystemLogs.user_id.in_(select(User.user_id).where(or_(full_name.ilike(like), User.email.ilike(like), User.phone.ilike(like)))),
        and_(SystemLogs.entity == "EVENT", SystemLogs.entity_id.in_(event_ids)),
        and_(SystemLogs.entity == "EVENT_SCHEDULE", SystemLogs.entity_id.in_(date_ids)),
    )


@router.get("/admin")
def list_admin_logs(
    start_date: Optional[date] = Query(None, description="Inclusive start date (YYYY-MM-DD)"),
    end_date: Optional[date] = Query(None, description="Inclusive end date (YYYY-MM-DD)"),
    action: Optional[str] = Query(None, min_length=1, max_length=100),
    entity: Optional[str] = Query(None, min_length=1, max_length=100),
    search: Optional[str] = Query(None, min_length=1, max_length=200),
    group: Optional[str] = Query(None, max_length=30),
    failed_only: bool = Query(False),
    who: Optional[str] = Query(None, max_length=60, description="An admin's id, or 'customers'"),
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    admin_id: str = Depends(require_area("logs")),
):
    """Return paginated audit records to authenticated admins only."""
    if start_date and end_date and start_date > end_date:
        raise HTTPException(status_code=422, detail="start_date must be on or before end_date")

    query = db.query(SystemLogs)
    if start_date:
        query = query.filter(DAY >= start_date)
    if end_date:
        query = query.filter(DAY <= end_date)
    if action:
        query = query.filter(SystemLogs.action.ilike('%' + action.strip() + '%'))
    if group and group in LOG_GROUPS:
        query = query.filter(or_(*[SystemLogs.action.like(prefix + '%') for prefix in LOG_GROUPS[group]]))
    if failed_only:
        query = query.filter(FAILED)
    admins = db.query(Admin).order_by(Admin.id).all()
    if who == "customers":
        query = query.filter(PERSON.notin_([a.admin_id for a in admins]), or_(*[SystemLogs.action.like(p + "%") for p in ("USER_", "FAVOURITE_", "PAYMENT_")]))
    elif who:
        query = query.filter(PERSON == who.lower())
    if entity:
        query = query.filter(SystemLogs.entity.ilike('%' + entity.strip() + '%'))
    if search and search.strip():
        query = query.filter(_matches(search, admins))

    total = query.with_entities(func.count(SystemLogs.id)).scalar() or 0
    records = query.order_by(SystemLogs.created_at.desc(), SystemLogs.id.desc()).offset((page - 1) * limit).limit(limit).all()
    return {
        "items": describe_logs(db, [UserActionLogResponse.model_validate(record).model_dump(mode="json") for record in records]),
        "page": page, "limit": limit, "total": total, "pages": (total + limit - 1) // limit,
        "people": [{"id": a.admin_id, "name": a.name or a.email} for a in admins],
    }
