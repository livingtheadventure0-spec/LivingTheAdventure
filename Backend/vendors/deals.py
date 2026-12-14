"""Event deals for travel partners.

The team sets a deal on an event for ALL partners, or for one partner (share_event in
vendors/api.py). Either way every partner ends up with their own coupon for the event,
so checkout, part payment and reports work the same for both.

- A partner's own running deal is never changed by the "all partners" deal.
- Partners added later get the running "all partners" deals when they are saved.
- A partner can be left out of one (PartnerDeal.excluded_vendor_ids).
"""
from __future__ import annotations

import re
import uuid
from datetime import date
from typing import Iterable, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from admin.service.access import require_area
from coupons.model import Coupon
from coupons.service import today_ist
from database.database import get_db
from event.model.model import Event
from logs.service.service import create_user_action_log
from part_payment.service import settings_for_event
from payment.model.Booking import Booking
from schedule.booking_window import booking_closed
from schedule.model.model import EventSchedule
from vendors.model import PartnerDeal, Vendor

router = APIRouter(prefix="/vendors/deals", tags=["vendors"])
ACCESS = require_area("bookings")


class DealTerms(BaseModel):
    commission_type: Literal["percent", "fixed"]
    commission_value: float = Field(..., gt=0, le=100000, allow_inf_nan=False)
    ends_on: date
    # Pay part now, rest later, only for partners. Empty advance = no own part payment.
    part_advance: Optional[int] = Field(None, ge=100, le=100000)
    part_due_days: Optional[int] = Field(None, ge=1, le=60)


class IncludeIn(BaseModel):
    included: bool


def open_dates(db: Session, event_ids: Optional[Iterable] = None) -> list[EventSchedule]:
    """Dates that can be booked on the website right now."""
    query = db.query(EventSchedule).filter(EventSchedule.schedule_id.isnot(None))
    if event_ids is not None:
        query = query.filter(EventSchedule.event_id.in_(list(event_ids)))
    return [
        s for s in query.all()
        if str(s.status or "active").lower() == "active" and not booking_closed(s.schedule_data)
    ]


def pickup_price(pickup: dict) -> float:
    try:
        return max(float(pickup.get("price_per_person") or 0), 0.0)
    except (TypeError, ValueError):
        return 0.0


def lowest_price(db: Session, event_id) -> Optional[float]:
    prices = [pickup_price(p) for s in open_dates(db, [event_id]) for p in (s.schedule_data or {}).get("pickups") or []]
    return min((p for p in prices if p > 0), default=None)


def check_terms(db: Session, event_id, terms) -> None:
    """Stop a deal that can't work, before a partner sees it."""
    if terms.commission_type == "percent" and terms.commission_value > 100:
        raise HTTPException(status_code=400, detail="A percentage can't be more than 100.")
    if terms.ends_on < today_ist():
        raise HTTPException(status_code=400, detail="The last day has already passed. Choose a later one.")
    low = lowest_price(db, event_id)
    too_much = terms.commission_value >= 100 if terms.commission_type == "percent" else low is not None and terms.commission_value >= low
    if too_much:
        raise HTTPException(status_code=400, detail="This takes off the whole price. The partner price must be more than ₹0 on every date.")


def put_terms(db: Session, target, event_id, terms) -> None:
    """Copy the deal's terms onto a coupon or an "all partners" deal (same column names)."""
    target.discount_type = "percentage" if terms.commission_type == "percent" else "fixed"
    target.value = terms.commission_value
    target.ends_on = terms.ends_on
    if "part_advance" in terms.model_fields_set:  # an admin page opened before this existed doesn't send it
        target.part_advance = terms.part_advance
        target.part_due_days = (
            terms.part_due_days or settings_for_event(db, event_id)["due_days_before"]
        ) if terms.part_advance else None


def drop_coupon(db: Session, coupon: Coupon) -> None:
    """Delete a code nobody has used; keep a used one (bookings show it) but switch it off."""
    if db.query(Booking.id).filter(Booking.coupon_code == coupon.code).first():
        coupon.is_active = False
    else:
        db.delete(coupon)


def lock_partner(db: Session, vendor_id: int) -> None:
    """Two admins changing the same partner wait for each other, so an event never gets two codes."""
    db.query(Vendor.id).filter(Vendor.id == vendor_id).with_for_update().first()


def partner_coupon(db: Session, vendor_id: int, event_id) -> Optional[Coupon]:
    mine = db.query(Coupon).filter(Coupon.vendor_id == vendor_id).order_by(Coupon.id).populate_existing().all()
    return next((c for c in mine if c.event_ids == [str(event_id)]), None)


def is_running(deal: Optional[PartnerDeal]) -> bool:
    return bool(deal and deal.is_active and deal.ends_on >= today_ist())


def deal_dict(deal: PartnerDeal) -> dict:
    return {
        "event_id": str(deal.event_id),
        "commission_type": "percent" if deal.discount_type == "percentage" else "fixed",
        "commission_value": deal.value,
        "ends_on": deal.ends_on,
        "part_advance": deal.part_advance,
        "part_due_days": deal.part_due_days,
        "status": "active" if is_running(deal) else "expired" if deal.is_active else "paused",
        "left_out": list(deal.excluded_vendor_ids or []),
    }


def _new_code(db: Session, vendor: Vendor, event: Event) -> str:
    """"Sample Travels" + "Kalu Waterfall" = "SAMPLE-KALU", with -2, -3… when taken.
    Without the amount: the deal can change later, the code can't."""
    def word(text: str) -> str:
        return next((w for w in re.split(r"[^A-Z0-9]+", (text or "").upper()) if re.fullmatch(r"[A-Z]{3,}", w)), "")[:10]

    base = f"{word(vendor.name) or 'B2B'}-{word(event.title) or f'EVENT{event.id}'}"[:26]
    taken = {row[0] for row in db.query(Coupon.code).filter(Coupon.code.like(f"{base}%")).all()}
    code, n = base, 2
    while code in taken:
        code, n = f"{base}-{n}", n + 1
    return code


def apply_deal(db: Session, deal: PartnerDeal, vendor: Vendor, event: Event, replace_own: bool = False) -> None:
    """Give one partner their coupon for an "all partners" deal (the caller commits)."""
    lock_partner(db, vendor.id)
    coupon = partner_coupon(db, vendor.id, deal.event_id)
    own_running = coupon and not coupon.partner_deal_id and coupon.is_active and (not coupon.ends_on or coupon.ends_on >= today_ist())
    if own_running and not replace_own:
        return  # their own deal wins
    if not coupon:
        coupon = Coupon(
            code=_new_code(db, vendor, event), vendor_id=vendor.id, event_ids=[str(deal.event_id)],
            audience="selected", show_to_customers=True,
        )
        db.add(coupon)
    coupon.partner_deal_id = deal.id
    coupon.is_active = True
    coupon.description = f"Travel partner: {vendor.name}"
    for field in ("discount_type", "value", "ends_on", "part_advance", "part_due_days"):
        setattr(coupon, field, getattr(deal, field))
    db.flush()  # the next partner's code must not repeat this one


def lock_deals(db: Session) -> None:
    """Before saving a partner: no deal may change until their coupons are made."""
    db.query(PartnerDeal.id).filter(PartnerDeal.is_active.is_(True)).order_by(PartnerDeal.id).with_for_update().all()


def apply_running_deals(db: Session, vendor: Vendor) -> None:
    """A partner was just saved: give them every running "all partners" deal."""
    if vendor.kind != "b2b" or vendor.is_active is False:
        return
    deals = [d for d in db.query(PartnerDeal).filter(PartnerDeal.is_active.is_(True)).order_by(PartnerDeal.id).all() if is_running(d)]
    events = {e.event_id: e for e in db.query(Event).filter(Event.event_id.in_([d.event_id for d in deals])).all()} if deals else {}
    for deal in deals:
        if deal.event_id in events and vendor.id not in (deal.excluded_vendor_ids or []):
            apply_deal(db, deal, vendor, events[deal.event_id])


def set_left_out(db: Session, event_id, vendor_id: int, left_out: bool) -> Optional[PartnerDeal]:
    """Remember that this partner is (not) part of the event's "all partners" deal.
    Leaving out only counts while that deal runs; a new deal later starts with everyone."""
    deal = db.query(PartnerDeal).filter(PartnerDeal.event_id == event_id).populate_existing().with_for_update().first()
    if deal and (not left_out or is_running(deal)):
        others = [v for v in (deal.excluded_vendor_ids or []) if v != vendor_id]
        deal.excluded_vendor_ids = others + [vendor_id] if left_out else others
    return deal


def _event_or_404(db: Session, event_id) -> Event:
    event = db.query(Event).filter(Event.event_id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")
    return event


def _log(db: Session, admin_id: str, action: str, event_id, text: str) -> None:
    try:
        create_user_action_log(db=db, user_id=admin_id, action=action, entity="PARTNER_DEAL", entity_id=str(event_id), description=text)
    except Exception:  # noqa: BLE001 - the change is saved; the log is a nicety
        db.rollback()


def _partners(db: Session) -> list[Vendor]:
    """Active partners, always in the same order so two saves can't block each other."""
    return db.query(Vendor).filter(Vendor.kind == "b2b", Vendor.is_active.isnot(False)).order_by(Vendor.id).all()


@router.put("/{event_id}")
def save_deal(event_id: uuid.UUID, payload: DealTerms, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    """One deal on this event for all travel partners."""
    event = _event_or_404(db, event_id)
    check_terms(db, event_id, payload)
    title = event.title
    try:
        deal = db.query(PartnerDeal).filter(PartnerDeal.event_id == event_id).with_for_update().first()
        if not deal:
            deal = PartnerDeal(event_id=event_id)
            db.add(deal)
        deal.is_active = True
        put_terms(db, deal, event_id, payload)
        db.flush()
        for vendor in _partners(db):
            if vendor.id not in (deal.excluded_vendor_ids or []):
                apply_deal(db, deal, vendor, event)
        db.commit()
    except IntegrityError:  # another admin saved the same event at that moment
        db.rollback()
        raise HTTPException(status_code=409, detail="Someone else just changed this deal. Please check it and save again.")
    _log(db, admin_id, "PARTNER_DEAL_SAVED", event_id, f"Saved the deal for all travel partners on {title}")
    return deal_dict(deal)


@router.delete("/{event_id}")
def stop_deal(event_id: uuid.UUID, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    """Stop the "all partners" deal. Partners with their own deal keep it."""
    deal = db.query(PartnerDeal).filter(PartnerDeal.event_id == event_id).with_for_update().first()
    if not deal:
        raise HTTPException(status_code=404, detail="There is no deal for all partners on this event.")
    deal.is_active = False
    deal.excluded_vendor_ids = None
    for coupon in db.query(Coupon).filter(Coupon.partner_deal_id == deal.id).all():
        drop_coupon(db, coupon)
    db.commit()
    _log(db, admin_id, "PARTNER_DEAL_STOPPED", event_id, "Stopped the deal for all travel partners")
    return {"stopped": str(event_id)}


@router.put("/{event_id}/partners/{vendor_id}")
def include_partner(event_id: uuid.UUID, vendor_id: int, payload: IncludeIn, db: Session = Depends(get_db), admin_id: str = Depends(ACCESS)):
    """Leave one partner out of the "all partners" deal, or give it (back) to them."""
    event = _event_or_404(db, event_id)
    vendor = db.query(Vendor).filter(Vendor.id == vendor_id, Vendor.kind == "b2b").first()
    if not vendor:
        raise HTTPException(status_code=404, detail="Travel partner not found.")
    deal = set_left_out(db, event_id, vendor_id, not payload.included)
    if not is_running(deal):
        raise HTTPException(status_code=400, detail="The deal for all partners isn't running on this event.")
    if payload.included:
        apply_deal(db, deal, vendor, event, replace_own=True)
    else:
        lock_partner(db, vendor_id)
        coupon = partner_coupon(db, vendor_id, event_id)
        if coupon and coupon.partner_deal_id:
            coupon.partner_deal_id = None
            drop_coupon(db, coupon)
    name = vendor.name
    db.commit()
    _log(db, admin_id, "PARTNER_DEAL_CHANGED", event_id, f"{'Gave' if payload.included else 'Removed'} the all-partners deal {'to' if payload.included else 'from'} {name}")
    return deal_dict(deal)
