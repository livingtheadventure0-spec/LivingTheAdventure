"""Coupon codes.

Website:  POST /coupons/check   (signed-in customer: does this code work, and how much off?)
          GET  /coupons/mine    (signed-in customer: offers they can use, for Profile and checkout)
Admin:    GET/POST /coupons, PUT/PATCH/DELETE /coupons/{id}   area "bookings"
The code is applied for real when the payment order is made
(payment/service/service.py, CreateOrderRequest.coupon_code).
"""
from __future__ import annotations

import re
from datetime import date
from typing import Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from admin.model.model import Admin
from admin.service.access import require_area
from authentication.service.service import firebase_auth_dep
from coupons.model import Coupon
from coupons.service import (
    AUDIENCE_LABELS,
    AUDIENCES,
    CODE_RE,
    USED_STATUSES,
    audience_count,
    audience_of,
    b2b_client,
    check_coupon,
    _uuids,
    fmt_day,
    is_for_user,
    normalize_code,
    offer_text,
    status_of,
    today_ist,
)
from database.database import get_db
from event.model.model import Event
from part_payment.service import partner_terms
from payment.model.Booking import Booking
from payment.service.service import get_current_user
from payment.utils.utils import calculate_discount, calculate_subtotal, find_best_discount, find_pickup
from schedule.model.model import EventSchedule
from authentication.model.model import User
from vendors.model import Vendor

router = APIRouter(prefix="/coupons", tags=["coupons"])
ADMIN = require_area("bookings")


class CouponIn(BaseModel):
    code: str = Field(..., min_length=3, max_length=40)
    description: Optional[str] = Field(None, max_length=500)
    discount_type: Literal["percentage", "fixed"] = "percentage"
    value: float = Field(..., gt=0)
    max_discount: Optional[float] = Field(None, gt=0)
    min_people: Optional[int] = Field(None, ge=1, le=20)
    min_amount: Optional[float] = Field(None, gt=0)
    event_ids: Optional[list[str]] = None
    starts_on: Optional[date] = None
    ends_on: Optional[date] = None
    max_uses: Optional[int] = Field(None, ge=1)
    per_customer: Optional[int] = Field(1, ge=1)
    is_active: bool = True
    audience: Literal[AUDIENCES] = "everyone"  # type: ignore[valid-type]
    audience_event_ids: Optional[list[str]] = None
    audience_user_ids: Optional[list[str]] = Field(None, max_length=500)
    show_to_customers: bool = False


class ActiveIn(BaseModel):
    is_active: bool


class CheckIn(BaseModel):
    code: str = Field(..., max_length=40)
    event_id: UUID
    schedule_id: UUID
    pickup_uuid: str
    number_of_people: int = Field(..., gt=0, le=20)


# ------------------------------------------------------------------
# Website
# ------------------------------------------------------------------


@router.post("/check")
def check(payload: CheckIn, decoded=Depends(firebase_auth_dep), db: Session = Depends(get_db)):
    user = get_current_user(decoded, db)
    schedule = (
        db.query(EventSchedule)
        .filter(EventSchedule.schedule_id == payload.schedule_id, EventSchedule.event_id == payload.event_id)
        .first()
    )
    if not schedule:
        raise HTTPException(status_code=404, detail="Trip date not found.")
    pickup = find_pickup(schedule.schedule_data or {}, payload.pickup_uuid)
    price = float(pickup.get("price_per_person", 0))
    subtotal = calculate_subtotal(price, payload.number_of_people)
    group = find_best_discount(pickup.get("discounts", []), payload.number_of_people)
    group_off = calculate_discount(subtotal=subtotal, price_per_person=price, people=payload.number_of_people, discount=group)
    after_group = max(subtotal - group_off, 0)

    coupon, off = check_coupon(
        db, payload.code, event_id=payload.event_id, people=payload.number_of_people,
        amount=after_group, user_id=user.user_id,
    )
    return {
        "code": coupon.code,
        "offer": offer_text(coupon),
        "subtotal": subtotal,
        "group_discount": group_off,
        "coupon_discount": off,
        "final_amount": round(after_group - off, 2),
        "part_payment": partner_terms(coupon),  # only on a travel partner's code, else None
    }


@router.get("/mine")
def my_coupons(
    event_id: Optional[UUID] = None,
    decoded=Depends(firebase_auth_dep),
    db: Session = Depends(get_db),
):
    """Offers this customer can use now (only coupons marked "show to customers").
    With event_id: only the ones that work for that trip."""
    user = get_current_user(decoded, db)
    today = today_ist()
    coupons = (
        db.query(Coupon)
        .filter(Coupon.is_active.is_(True), Coupon.show_to_customers.is_(True))
        .filter(or_(Coupon.starts_on.is_(None), Coupon.starts_on <= today))
        .filter(or_(Coupon.ends_on.is_(None), Coupon.ends_on >= today))
        .order_by(Coupon.ends_on.asc().nullslast(), Coupon.created_at.desc())
        .all()
    )
    if not coupons:
        return {"coupons": []}

    codes = [c.code for c in coupons]
    used_all = dict(
        db.query(Booking.coupon_code, func.count(Booking.id))
        .filter(Booking.coupon_code.in_(codes), Booking.booking_status.in_(USED_STATUSES))
        .group_by(Booking.coupon_code)
        .all()
    )
    used_mine = dict(
        db.query(Booking.coupon_code, func.count(Booking.id))
        .filter(
            Booking.coupon_code.in_(codes),
            Booking.user_id == user.user_id,
            Booking.booking_status.in_(USED_STATUSES),
        )
        .group_by(Booking.coupon_code)
        .all()
    )
    titles = _titles(db)
    out = []
    for c in coupons:
        if c.max_uses is not None and used_all.get(c.code, 0) >= c.max_uses:
            continue
        if c.per_customer is not None and used_mine.get(c.code, 0) >= c.per_customer:
            continue
        trips = [str(e) for e in (c.event_ids or [])]
        if event_id and trips and str(event_id) not in trips:
            continue
        if not is_for_user(db, c, user.user_id):
            continue
        out.append({
            "code": c.code,
            "offer": offer_text(c),
            "description": c.description,
            "ends_on": c.ends_on,
            "ends_text": f"Valid till {fmt_day(c.ends_on)}" if c.ends_on else None,
            "min_people": c.min_people,
            "min_amount": c.min_amount,
            "part_payment": partner_terms(c),
            "partner": bool(c.vendor_id),  # a travel partner's own price: applied by itself at checkout
            "event_ids": trips,
            "event_titles": [titles[e] for e in trips if e in titles],
        })
    return {"coupons": out}


# ------------------------------------------------------------------
# Admin
# ------------------------------------------------------------------


def _clean(payload: CouponIn) -> dict:
    code = normalize_code(payload.code)
    if not CODE_RE.match(code):
        raise HTTPException(status_code=400, detail="Use 3–30 letters or numbers for the code (- and _ are fine, no spaces).")
    if payload.discount_type == "percentage" and payload.value > 100:
        raise HTTPException(status_code=400, detail="A percentage can't be more than 100.")
    if payload.starts_on and payload.ends_on and payload.ends_on < payload.starts_on:
        raise HTTPException(status_code=400, detail="The last day is before the first day.")
    data = payload.model_dump()
    data["code"] = code
    data["description"] = (payload.description or "").strip() or None
    data["event_ids"] = sorted({str(e) for e in payload.event_ids or []}) or None
    if payload.discount_type == "fixed":
        data["max_discount"] = None
    data["audience_event_ids"] = sorted({str(e) for e in payload.audience_event_ids or []}) or None
    data["audience_user_ids"] = sorted({str(u) for u in payload.audience_user_ids or []}) or None
    if payload.audience == "booked_events" and not data["audience_event_ids"]:
        raise HTTPException(status_code=400, detail="Pick at least one trip for \"People who booked these trips\".")
    if payload.audience == "selected" and not data["audience_user_ids"]:
        raise HTTPException(status_code=400, detail="Add at least one customer for \"Chosen customers\".")
    if payload.audience != "booked_events":
        data["audience_event_ids"] = None
    if payload.audience != "selected":
        data["audience_user_ids"] = None
    return data


def _admin_name(db: Session, admin_id: str) -> Optional[str]:
    admin = db.query(Admin).filter(Admin.admin_id == admin_id).first()
    return (admin.name or admin.email) if admin else None


def _usage(db: Session) -> dict[str, dict]:
    """Per code: paid uses, money taken off, money collected and the latest uses."""
    rows = (
        db.query(Booking, User.first_name, User.last_name, Event.title)
        .outerjoin(User, User.user_id == Booking.user_id)
        .outerjoin(Event, Event.event_id == Booking.event_id)
        .filter(Booking.coupon_code.isnot(None), Booking.booking_status.in_(USED_STATUSES))
        .order_by(Booking.created_at.desc())
        .all()
    )
    out: dict[str, dict] = {}
    for booking, first, last, title in rows:
        u = out.setdefault(booking.coupon_code, {"uses": 0, "discount_given": 0.0, "revenue": 0.0, "people": 0, "recent": []})
        u["uses"] += 1
        u["discount_given"] += float(booking.coupon_discount or 0)
        u["revenue"] += float(booking.final_amount or 0)
        u["people"] += int(booking.number_of_people or 0)
        if len(u["recent"]) < 5:
            u["recent"].append({
                "booking_id": str(booking.booking_id),
                "user_id": str(booking.user_id),
                "name": " ".join(p.strip() for p in (first, last) if p and p.strip()) or "Customer",
                "event_title": title or "Trip",
                "people": booking.number_of_people,
                "discount": booking.coupon_discount,
                "at": booking.created_at,
            })
    return out


def _dict(c: Coupon, usage: dict, titles: dict, client: Optional[Vendor] = None) -> dict:
    u = usage.get(c.code) or {"uses": 0, "discount_given": 0.0, "revenue": 0.0, "people": 0, "recent": []}
    return {
        "id": c.id,
        "code": c.code,
        # Codes made before the rename were saved as "B2B client: …".
        "description": re.sub(r"^B2B client:", "Travel partner:", c.description) if c.vendor_id and c.description else c.description,
        "discount_type": c.discount_type,
        "value": c.value,
        "max_discount": c.max_discount,
        "min_people": c.min_people,
        "min_amount": c.min_amount,
        "event_ids": c.event_ids or [],
        "event_titles": [titles.get(e, "Deleted trip") for e in (c.event_ids or [])],
        "starts_on": c.starts_on,
        "ends_on": c.ends_on,
        "max_uses": c.max_uses,
        "per_customer": c.per_customer,
        "is_active": c.is_active,
        "audience": audience_of(c),
        "audience_label": AUDIENCE_LABELS[audience_of(c)],
        "audience_event_ids": c.audience_event_ids or [],
        "audience_event_titles": [titles.get(e, "Deleted trip") for e in (c.audience_event_ids or [])],
        "audience_user_ids": c.audience_user_ids or [],
        "show_to_customers": bool(c.show_to_customers),
        "created_by": c.created_by,
        "created_at": c.created_at,
        "offer": offer_text(c),
        "client_name": client.name if client else None,  # a travel partner's own code
        "status": "paused" if c.vendor_id and not client else status_of(c, u["uses"]),
        **{k: (round(v, 2) if isinstance(v, float) else v) for k, v in u.items()},
    }


def _titles(db: Session) -> dict[str, str]:
    return {str(e.event_id): e.title for e in db.query(Event.event_id, Event.title).filter(Event.event_id.isnot(None)).all()}


def _one(db: Session, coupon: Coupon) -> dict:
    return _dict(coupon, _usage(db), _titles(db), b2b_client(db, coupon) if coupon.vendor_id else None)


@router.get("")
def list_coupons(db: Session = Depends(get_db), _: str = Depends(ADMIN)):
    coupons = db.query(Coupon).order_by(Coupon.created_at.desc()).all()
    usage = _usage(db)
    titles = _titles(db)
    trips = [
        {"event_id": str(e.event_id), "title": e.title, "status": e.status}
        for e in db.query(Event.event_id, Event.title, Event.status).filter(Event.event_id.isnot(None)).order_by(Event.title).all()
    ]
    clients = {v.id: v for v in db.query(Vendor).filter(Vendor.kind == "b2b", Vendor.is_active.isnot(False)).all()}
    return {"coupons": [_dict(c, usage, titles, clients.get(c.vendor_id)) for c in coupons], "trips": trips, "today": today_ist()}


class AudienceIn(BaseModel):
    audience: Literal[AUDIENCES] = "everyone"  # type: ignore[valid-type]
    audience_event_ids: Optional[list[str]] = None
    audience_user_ids: Optional[list[str]] = None


@router.post("/audience-count")
def count_audience(payload: AudienceIn, db: Session = Depends(get_db), _: str = Depends(ADMIN)):
    """How many customers a coupon with this audience would reach (None = everyone)."""
    probe = Coupon(
        audience=payload.audience,
        audience_event_ids=payload.audience_event_ids or [],
        audience_user_ids=payload.audience_user_ids or [],
    )
    return {"count": audience_count(db, probe), "label": AUDIENCE_LABELS[payload.audience]}


def _customer(u: User) -> dict:
    name = " ".join(p.strip() for p in (u.first_name, u.last_name) if p and p.strip())
    return {"user_id": str(u.user_id), "name": name or "Customer", "phone": u.phone, "email": u.email}


@router.get("/customers")
def find_customers(q: str = "", ids: str = "", db: Session = Depends(get_db), _: str = Depends(ADMIN)):
    """Customer picker for "Chosen customers": search by name / phone / email, or look up ids."""
    if ids:
        wanted = _uuids(ids.split(",")[:500])
        rows = db.query(User).filter(User.user_id.in_(wanted)).all()
        return {"customers": [_customer(u) for u in rows]}
    q = q.strip()
    if len(q) < 2:
        return {"customers": []}
    like = f"%{q}%"
    rows = (
        db.query(User)
        .filter(or_(
            User.first_name.ilike(like), User.last_name.ilike(like),
            User.phone.ilike(like), User.email.ilike(like),
            func.concat(User.first_name, " ", User.last_name).ilike(like),
        ))
        .order_by(User.first_name)
        .limit(15)
        .all()
    )
    return {"customers": [_customer(u) for u in rows]}


@router.post("")
def create_coupon(payload: CouponIn, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    data = _clean(payload)
    if db.query(Coupon).filter(Coupon.code == data["code"]).first():
        raise HTTPException(status_code=409, detail=f"{data['code']} already exists. Pick another code.")
    coupon = Coupon(**data, created_by=_admin_name(db, admin_id))
    db.add(coupon)
    db.commit()
    db.refresh(coupon)
    return _one(db, coupon)


def _get(db: Session, coupon_id: int) -> Coupon:
    coupon = db.query(Coupon).filter(Coupon.id == coupon_id).first()
    if not coupon:
        raise HTTPException(status_code=404, detail="Coupon not found.")
    return coupon


@router.put("/{coupon_id}")
def update_coupon(coupon_id: int, payload: CouponIn, db: Session = Depends(get_db), _: str = Depends(ADMIN)):
    coupon = _get(db, coupon_id)
    if coupon.vendor_id:
        raise HTTPException(status_code=400, detail="This code belongs to a travel partner. Change it on the Vendors & Partners page.")
    data = _clean(payload)
    if data["code"] != coupon.code:
        if _usage(db).get(coupon.code):
            raise HTTPException(status_code=400, detail="This code has been used, so its name can't change. Make a new code instead.")
        if db.query(Coupon).filter(Coupon.code == data["code"], Coupon.id != coupon.id).first():
            raise HTTPException(status_code=409, detail=f"{data['code']} already exists. Pick another code.")
    for key, value in data.items():
        setattr(coupon, key, value)
    db.commit()
    db.refresh(coupon)
    return _one(db, coupon)


@router.patch("/{coupon_id}")
def set_active(coupon_id: int, payload: ActiveIn, db: Session = Depends(get_db), _: str = Depends(ADMIN)):
    coupon = _get(db, coupon_id)
    coupon.is_active = payload.is_active
    db.commit()
    db.refresh(coupon)
    return _one(db, coupon)


@router.delete("/{coupon_id}")
def delete_coupon(coupon_id: int, db: Session = Depends(get_db), _: str = Depends(ADMIN)):
    coupon = _get(db, coupon_id)
    used = db.query(Booking.id).filter(Booking.coupon_code == coupon.code).first()
    if used:
        raise HTTPException(status_code=400, detail="Bookings have used this code, so it can't be deleted. Pause it instead.")
    db.delete(coupon)
    db.commit()
    return {"deleted": True}
