from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from database.database import get_db
from admin.service.access import effective_areas, load_admin, require_area

from event.auto_state import sync_event_states
from metadata.service.analytics import get_analytics
from metadata.service.overview import get_overview
from metadata.service.service import get_event_metadata,get_user_metadata
from metadata.schema.schema import EventMetadataOut, UserMetadataOut

router = APIRouter(
    prefix="/metadata",
    tags=["Metadata"]
)

@router.get(
    "/events",
    response_model=EventMetadataOut
)
def read_event_metadata(
    db: Session = Depends(get_db),
    admin_id: str = Depends(require_area("insights"))
):
    return get_event_metadata(db)

@router.get(
    "/users",
    response_model=UserMetadataOut,
)
def read_user_metadata(
    db: Session = Depends(get_db),
    admin_id: str = Depends(require_area("insights")),
):
    return get_user_metadata(db)


@router.get("/overview")
def read_overview(
    db: Session = Depends(get_db),
    admin_id: str = Depends(require_area("insights")),
):
    """The admin Dashboard. Bringing trip states up to date first (finished trips -> Completed)."""
    sync_event_states(db)
    return get_overview(db, effective_areas(load_admin(db, admin_id)))


@router.get("/analytics", dependencies=[Depends(require_area("insights"))])
def read_analytics(db: Session = Depends(get_db)):
    """The admin Analytics page: bookings, trip dates, enquiries and reviews, without personal details."""
    return get_analytics(db)
