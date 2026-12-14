"""One search box for the admin: customers, bookings, trips, enquiries and
coupon codes, so the team can help a customer fast (by name, phone, email,
booking ID or code).

Admin:  GET /admin-search?q=...   any signed-in admin; each kind of result
        only shows if the admin has that area.
"""
from __future__ import annotations

import re
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import String, cast, func, or_
from sqlalchemy.orm import Session

from admin.service.access import effective_areas, load_admin
from admin.service.service import get_current_admin
from authentication.model.model import User
from coupons.model import Coupon
from coupons.service import offer_text
from database.database import get_db
from enquiries.model import Enquiry
from event.model.model import Event
from payment.model.Booking import Booking
from schedule.model.model import EventSchedule

router = APIRouter(prefix="/admin-search", tags=["admin search"])
LIMIT = 6


def _like(text: str) -> str:
    """Safe ILIKE pattern: the typed text anywhere."""
    return "%" + text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def _name(first: Optional[str], last: Optional[str]) -> str:
    return " ".join(x for x in ((first or "").strip(), (last or "").strip()) if x)


def _title(value: Optional[str]) -> str:
    value = (value or "").strip()
    return value.title() if value.isupper() else value


def _trip_start(schedule: Optional[EventSchedule]) -> Optional[str]:
    data = (schedule.schedule_data or {}) if schedule else {}
    return (data.get("basic_details") or {}).get("start_datetime")


def _user_filter(q: str, digits: str):
    like = _like(q)
    full = func.concat(func.coalesce(User.first_name, ""), " ", func.coalesce(User.last_name, ""))
    parts = [full.ilike(like), User.email.ilike(like)]
    if len(digits) >= 4:
        parts.append(func.regexp_replace(User.phone, r"\D", "", "g").ilike(_like(digits)))
    return or_(*parts)


def search_customers(db: Session, q: str, digits: str) -> list[dict]:
    users = (
        db.query(User)
        .filter(_user_filter(q, digits))
        .order_by(User.created_at.desc().nullslast())
        .limit(LIMIT)
        .all()
    )
    counts = dict(
        db.query(Booking.user_id, func.count(Booking.id))
        .filter(Booking.user_id.in_([u.user_id for u in users]))
        .group_by(Booking.user_id)
        .all()
    ) if users else {}
    out = []
    for u in users:
        n = counts.get(u.user_id, 0)
        out.append({
            "id": str(u.user_id),
            "title": _name(u.first_name, u.last_name) or u.phone or "Customer",
            "subtitle": " · ".join(x for x in (u.phone, u.email, f"{n} booking{'s' if n != 1 else ''}") if x),
            "to": f"/admin/users/{u.user_id}",
        })
    return out


def search_bookings(db: Session, q: str, digits: str, can_customers: bool) -> list[dict]:
    like = _like(q)
    compact = q.replace("-", "").lower()
    id_text = func.replace(cast(Booking.booking_id, String), "-", "")
    parts = [Booking.coupon_code.ilike(like), Booking.traveller_name.ilike(like), _user_filter(q, digits)]
    if len(digits) >= 4:
        parts.append(Booking.traveller_phone.ilike(_like(digits)))
    if len(compact) >= 4 and re.fullmatch(r"[0-9a-f]+", compact):
        parts.append(id_text.ilike(compact + "%"))
    rows = (
        db.query(Booking, User, Event, EventSchedule)
        .outerjoin(User, User.user_id == Booking.user_id)
        .outerjoin(Event, Event.event_id == Booking.event_id)
        .outerjoin(EventSchedule, EventSchedule.schedule_id == Booking.schedule_id)
        .filter(or_(*parts))
        .order_by(Booking.created_at.desc().nullslast())
        .limit(LIMIT)
        .all()
    )
    out = []
    for b, u, e, s in rows:
        short = str(b.booking_id).split("-")[0].upper()
        who = (_name(u.first_name, u.last_name) or u.phone) if u else "Customer"
        start = _trip_start(s)
        out.append({
            "id": str(b.booking_id),
            "title": f"{_title(e.title) if e else 'Trip'} · {who}",
            "subtitle": " · ".join(x for x in (
                f"#{short}",
                (start or "")[:10] or None,
                f"{b.number_of_people} {'person' if b.number_of_people == 1 else 'people'}" if b.number_of_people else None,
                f"₹{float(b.final_amount or 0):,.0f}",
            ) if x),
            "status": b.booking_status,
            "to": f"/admin/users/{b.user_id}" if (can_customers and b.user_id) else f"/admin/bookings?q={short.lower()}",
        })
    return out


def search_trips(db: Session, q: str) -> list[dict]:
    events = (
        db.query(Event)
        .filter(or_(Event.title.ilike(_like(q)), Event.event_type.ilike(_like(q))))
        .order_by(Event.id.desc())
        .limit(LIMIT)
        .all()
    )
    return [{
        "id": str(e.id),
        "title": _title(e.title),
        "subtitle": " · ".join(x for x in (_title(e.event_type), (e.status or "").lower() or None) if x),
        "to": f"/admin/events/{e.event_id}",  # the event page reads the long ID
    } for e in events]


def search_enquiries(db: Session, q: str, digits: str) -> list[dict]:
    like = _like(q)
    parts = [Enquiry.name.ilike(like), Enquiry.email.ilike(like), Enquiry.subject.ilike(like), Enquiry.event_title.ilike(like)]
    if len(digits) >= 4:
        parts.append(func.regexp_replace(Enquiry.phone, r"\D", "", "g").ilike(_like(digits)))
    rows = db.query(Enquiry).filter(or_(*parts)).order_by(Enquiry.created_at.desc()).limit(LIMIT).all()
    return [{
        "id": str(r.id),
        "title": r.name or r.phone or r.email or "Enquiry",
        "subtitle": " · ".join(x for x in (r.subject or _title(r.event_title), r.phone, (r.status or "").lower()) if x),
        "to": f"/admin/enquiries?q={r.phone or r.email or r.name or ''}",
    } for r in rows]


def search_coupons(db: Session, q: str) -> list[dict]:
    like = _like(q)
    rows = (
        db.query(Coupon)
        .filter(or_(Coupon.code.ilike(like), Coupon.description.ilike(like)))
        .order_by(Coupon.id.desc())
        .limit(LIMIT)
        .all()
    )
    return [{
        "id": str(c.id),
        "title": c.code,
        "subtitle": " · ".join(x for x in (
            offer_text(c),
            c.description,
            None if c.is_active else "paused",
        ) if x),
        "to": f"/admin/coupons?q={c.code}",
    } for c in rows]


@router.get("")
def admin_search(
    q: str = Query("", max_length=80),
    admin_id: str = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    areas = effective_areas(load_admin(db, admin_id))
    q = " ".join(q.split())
    if len(q) < 2:
        return {"q": q, "groups": []}
    digits = re.sub(r"\D", "", q)

    groups = []
    if "customers" in areas:
        groups.append(("customers", "Customers", search_customers(db, q, digits)))
    if "bookings" in areas:
        groups.append(("bookings", "Bookings", search_bookings(db, q, digits, "customers" in areas)))
    if "events" in areas:
        groups.append(("trips", "Trips", search_trips(db, q)))
    if "bookings" in areas:
        groups.append(("enquiries", "Enquiries", search_enquiries(db, q, digits)))
        groups.append(("coupons", "Coupon codes", search_coupons(db, q)))

    return {
        "q": q,
        "groups": [{"key": k, "title": t, "items": items} for k, t, items in groups if items],
    }


# ------------------------------------------------------------------
# Menu badges: how many things are waiting for the team
# ------------------------------------------------------------------


@router.get("/counts")
def menu_counts(admin_id: str = Depends(get_current_admin), db: Session = Depends(get_db)):
    """Small numbers next to menu items. Only areas this admin has."""
    from cancel_requests.model import CancelRequest
    from part_payment.service import today_ist
    from payment.model.Payment import Payment
    from reviews.model import TripReview
    from vendors.model import PartnerMessage

    areas = effective_areas(load_admin(db, admin_id))
    out: dict[str, int] = {}
    if "bookings" in areas:
        out["enquiries"] = db.query(func.count(Enquiry.id)).filter(Enquiry.status == "NEW").scalar() or 0
        out["cancel_requests"] = db.query(func.count(CancelRequest.id)).filter(CancelRequest.status == "PENDING").scalar() or 0
        out["reviews"] = db.query(func.count(TripReview.id)).filter(TripReview.status == "PENDING").scalar() or 0
        out["part_payments"] = (
            db.query(func.count(Booking.id))
            .join(Payment, Payment.booking_id == Booking.booking_id)
            .filter(
                Booking.payment_plan == "PART",
                Booking.booking_status == "CONFIRMED",
                Booking.balance_due_by < today_ist(),
                Payment.balance_paid_at.is_(None),
            )
            .scalar()
            or 0
        )
        out["partner_messages"] = (
            db.query(func.count(PartnerMessage.id))
            .filter(PartnerMessage.from_partner.is_(True), PartnerMessage.read_at.is_(None))
            .scalar() or 0
        )
    if "mailbox" in areas:
        unread = _mailbox_unread()
        if unread is not None:
            out["mailbox"] = unread
    return out


_mail_unread = {"at": 0.0, "value": None}


def _mailbox_unread():
    """Unread info@ emails, checked at most once a minute (the mail server is slow)."""
    import time
    from office_mail import service as mail
    if not mail.configured():
        return None
    if time.time() - _mail_unread["at"] < 60:
        return _mail_unread["value"]
    _mail_unread["at"] = time.time()
    try:
        _mail_unread["value"] = mail.unread_count()
    except Exception:
        pass  # keep the last number; the menu must never fail because of email
    return _mail_unread["value"]
