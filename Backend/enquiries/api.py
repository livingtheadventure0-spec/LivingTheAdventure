"""Enquiries: the website's "Interested" button and Contact us form are saved
here (they are still emailed too), so the team can follow each one up.

Website:  POST /enquiries/interest  (signed-in user, one per trip)
          POST /enquiries/contact   (anyone; limited per IP)
          POST /enquiries/service   (anyone; limited per IP)  Development pages
Admin:    GET  /enquiries, PATCH /enquiries/{id}   area "bookings" or "customers"
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from admin.model.model import Admin
from admin.service.access import require_area
from authentication.model.model import User
from authentication.service.service import firebase_auth_dep
from database.database import get_db
from enquiries.model import Enquiry
from event.model.model import Event
from payment.model.Booking import Booking
from services.model import Attraction, Service

router = APIRouter(prefix="/enquiries", tags=["enquiries"])
ADMIN = require_area("bookings", "customers")
STATUSES = ("NEW", "CONTACTED", "BOOKED", "CLOSED")
CONTACT_LIMIT_PER_HOUR = 5


class InterestIn(BaseModel):
    event_id: str


class ContactIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    email: Optional[str] = Field(None, max_length=200)
    phone: Optional[str] = Field(None, max_length=30)
    subject: Optional[str] = Field(None, max_length=200)
    message: str = Field(..., min_length=1, max_length=5000)
    website: Optional[str] = None  # hidden field: people leave it empty, spam bots fill it


class ServiceEnquiryIn(BaseModel):
    service: Optional[str] = Field(None, max_length=80)  # slug; empty = not sure yet
    name: str = Field(..., min_length=1, max_length=120)
    phone: str = Field(..., min_length=1, max_length=30)
    email: Optional[str] = Field(None, max_length=200)
    organisation: Optional[str] = Field(None, max_length=160)
    people: Optional[int] = Field(None, ge=1, le=100_000)
    month: Optional[str] = Field(None, max_length=40)
    city: Optional[str] = Field(None, max_length=160)
    attractions: list[int] = Field(default_factory=list, max_length=100)
    message: Optional[str] = Field(None, max_length=5000)
    website: Optional[str] = None  # hidden field, as in ContactIn


class EnquiryUpdate(BaseModel):
    status: Optional[Literal["NEW", "CONTACTED", "BOOKED", "CLOSED"]] = None
    admin_note: Optional[str] = Field(None, max_length=3000)


def _client_ip(request: Request) -> Optional[str]:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else None


def _clean(value: Optional[str]) -> Optional[str]:
    value = (value or "").strip()
    return value or None


def _check_hourly_limit(db: Session, kind: str, ip: Optional[str]) -> None:
    if not ip:
        return
    since = datetime.now(timezone.utc) - timedelta(hours=1)
    recent = db.query(Enquiry).filter(Enquiry.kind == kind, Enquiry.ip == ip, Enquiry.created_at >= since).count()
    if recent >= CONTACT_LIMIT_PER_HOUR:
        raise HTTPException(status_code=429, detail="Too many messages. Please try again later or call us.")


# ------------------------------------------------------------------
# Website
# ------------------------------------------------------------------


@router.post("/interest")
def register_interest(
    payload: InterestIn,
    request: Request,
    decoded=Depends(firebase_auth_dep),
    db: Session = Depends(get_db),
):
    phone = decoded.get("phone_number")
    user = db.query(User).filter(User.phone == phone).first() if phone else None
    if not user:
        raise HTTPException(status_code=401, detail="Please log in again.")

    try:
        event = db.query(Event).filter(Event.event_id == payload.event_id).first()
    except Exception:  # noqa: BLE001 - not a valid id
        db.rollback()
        event = None
    if not event:
        raise HTTPException(status_code=404, detail="Trip not found.")

    existing = (
        db.query(Enquiry)
        .filter(Enquiry.kind == "INTEREST", Enquiry.user_id == user.user_id, Enquiry.event_id == event.event_id)
        .first()
    )
    if existing:
        return {"saved": True, "already": True}

    db.add(Enquiry(
        kind="INTEREST",
        user_id=user.user_id,
        event_id=event.event_id,
        event_title=event.title,
        name=" ".join(p for p in (user.first_name, user.last_name) if p).strip() or None,
        phone=user.phone,
        email=user.email,
        ip=_client_ip(request),
    ))
    db.commit()
    return {"saved": True, "already": False}


@router.post("/contact")
def contact_us(payload: ContactIn, request: Request, db: Session = Depends(get_db)):
    if payload.website:  # a bot filled the hidden field: pretend it worked
        return {"saved": True}
    if not _clean(payload.email) and not _clean(payload.phone):
        raise HTTPException(status_code=400, detail="Please give an email or phone number so we can reply.")

    ip = _client_ip(request)
    _check_hourly_limit(db, "CONTACT", ip)

    db.add(Enquiry(
        kind="CONTACT",
        name=payload.name.strip(),
        email=_clean(payload.email),
        phone=_clean(payload.phone),
        subject=_clean(payload.subject),
        message=payload.message.strip(),
        ip=ip,
    ))
    db.commit()
    return {"saved": True}


@router.post("/service")
def service_enquiry(payload: ServiceEnquiryIn, request: Request, db: Session = Depends(get_db)):
    """Enquiry from a Development page: a school camp, an adventure park…"""
    if payload.website:
        return {"saved": True}
    name = _clean(payload.name)
    if not name:
        raise HTTPException(status_code=400, detail="Please give your name.")
    if not 10 <= sum(ch.isdigit() for ch in payload.phone) <= 15:
        raise HTTPException(status_code=400, detail="Please give a phone number with at least 10 digits.")

    ip = _client_ip(request)
    _check_hourly_limit(db, "SERVICE", ip)

    service = db.query(Service).filter(Service.slug == payload.service, Service.status == "published").first() if payload.service else None
    chosen = (
        [a.name for a in db.query(Attraction).filter(Attraction.id.in_(payload.attractions), Attraction.status == "published").order_by(Attraction.position, Attraction.id)]
        if payload.attractions else []
    )
    details = {
        "service_slug": service.slug if service else None,
        "organisation": _clean(payload.organisation), "people": payload.people,
        "month": _clean(payload.month), "city": _clean(payload.city), "attractions": chosen,
    }
    db.add(Enquiry(
        kind="SERVICE",
        name=name,
        email=_clean(payload.email),
        phone=payload.phone.strip(),
        subject=service.name if service else "Development enquiry",
        message=_clean(payload.message),
        details={key: value for key, value in details.items() if value},
        ip=ip,
    ))
    db.commit()
    return {"saved": True}


# ------------------------------------------------------------------
# Admin
# ------------------------------------------------------------------


def _phone_key(phone: Optional[str]) -> Optional[str]:
    digits = "".join(ch for ch in (phone or "") if ch.isdigit())
    return digits[-10:] if len(digits) >= 10 else None


def _booked_after(db: Session, rows: list[Enquiry]) -> dict[int, str]:
    """Enquiries whose person later made a paid booking: {enquiry id: trip title}."""
    keys = {_phone_key(e.phone) for e in rows if e.phone} - {None}
    user_ids = {e.user_id for e in rows if e.user_id}
    by_key = {}
    if keys:
        for u in db.query(User).filter(User.phone.isnot(None)).all():
            k = _phone_key(u.phone)
            if k in keys:
                by_key[k] = u.user_id
    all_ids = user_ids | set(by_key.values())
    if not all_ids:
        return {}
    bookings = (
        db.query(Booking.user_id, Booking.event_id, Booking.created_at)
        .filter(Booking.user_id.in_(all_ids), Booking.booking_status == "CONFIRMED")
        .all()
    )
    titles = {e.event_id: e.title for e in db.query(Event.event_id, Event.title).filter(Event.event_id.in_({b.event_id for b in bookings})).all()} if bookings else {}

    out = {}
    for e in rows:
        if e.kind == "SERVICE":
            continue  # camps and parks aren't booked on the website
        uid = e.user_id or by_key.get(_phone_key(e.phone))
        if not uid:
            continue
        created = e.created_at.replace(tzinfo=None) if e.created_at else datetime.min
        for b in bookings:
            if b.user_id != uid or (b.created_at and b.created_at < created):
                continue
            if e.kind == "INTEREST" and e.event_id and b.event_id != e.event_id:
                continue  # interested in a different trip
            out[e.id] = titles.get(b.event_id) or "a trip"
            break
    return out


def _dict(e: Enquiry, booked: dict[int, str]) -> dict:
    return {
        "id": e.id,
        "kind": e.kind,
        "status": e.status,
        "name": e.name,
        "phone": e.phone,
        "email": e.email,
        "subject": e.subject,
        "message": e.message,
        "details": e.details or {},
        "event_id": str(e.event_id) if e.event_id else None,
        "event_title": e.event_title,
        "admin_note": e.admin_note,
        "handled_by": e.handled_by,
        "created_at": e.created_at,
        "updated_at": e.updated_at,
        "booked_trip": booked.get(e.id),
    }


@router.get("")
def list_enquiries(
    status: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    _: str = Depends(ADMIN),
):
    rows = db.query(Enquiry).order_by(Enquiry.created_at.desc()).limit(1000).all()
    booked = _booked_after(db, rows)
    counts = {s: 0 for s in STATUSES}
    for e in rows:
        counts[e.status] = counts.get(e.status, 0) + 1
    if status:
        rows = [e for e in rows if e.status == status.upper()]

    # Event page ids for "open the trip" links.
    event_ids = {e.event_id for e in rows if e.event_id}
    page_ids = {ev.event_id: ev.id for ev in db.query(Event.event_id, Event.id).filter(Event.event_id.in_(event_ids)).all()} if event_ids else {}
    items = []
    for e in rows:
        item = _dict(e, booked)
        item["event_page_id"] = page_ids.get(e.event_id)
        items.append(item)
    return {"enquiries": items, "counts": counts}


@router.patch("/{enquiry_id}")
def update_enquiry(enquiry_id: int, payload: EnquiryUpdate, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    enquiry = db.query(Enquiry).filter(Enquiry.id == enquiry_id).first()
    if not enquiry:
        raise HTTPException(status_code=404, detail="Enquiry not found.")
    if payload.status:
        enquiry.status = payload.status
    if payload.admin_note is not None:
        enquiry.admin_note = _clean(payload.admin_note)
    admin = db.query(Admin).filter(Admin.admin_id == admin_id).first()
    enquiry.handled_by = (admin.name or admin.email) if admin else None
    db.commit()
    return _dict(enquiry, _booked_after(db, [enquiry]))
