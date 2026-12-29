"""What the admin Analytics page works with (GET /metadata/analytics).

One small line per booking, trip date, enquiry and review, without names, phone
numbers or emails (a customer is only a number). The page adds them up itself, so
changing the time or the kind of trip needs no new request.

Money counts like on the Dashboard: payments that stand (SUCCESS), on the day they
were paid. Days and times are India time.
"""
from datetime import date, datetime, timedelta

from sqlalchemy import func
from sqlalchemy.orm import Session

from enquiries.model import Enquiry
from event.auto_state import _span
from event.model.model import Event
from metadata.service.overview import IST, customers_overview, small_photo
from part_payment.service import balance_left, today_ist
from payment.model.Booking import Booking
from payment.model.Payment import Payment
from reviews.model import TripReview
from schedule.model.model import EventSchedule
from schedule.seats import seats_left
from seat_alerts.email import display_title

STATUS = {"SUCCESS": "paid", "PARTIALLY_REFUNDED": "refunded", "REFUNDED": "refunded"}


def _india(value: datetime | None) -> datetime | None:
    """Bookings and payments are saved in UTC."""
    return value + IST if value else None


def _day(value: date | datetime | None) -> str | None:
    return value.isoformat()[:10] if value else None


def _city(schedule: EventSchedule | None, pickup_uuid) -> str | None:
    pickups = ((schedule.schedule_data if schedule else None) or {}).get("pickups") or []
    pickup = next((p for p in pickups if isinstance(p, dict) and str(p.get("pickup_uuid")) == str(pickup_uuid)), {})
    return str(pickup.get("city_name") or "").strip() or None


def _bookings(db: Session, schedules: dict) -> list[dict]:
    rows = db.query(Booking, Payment).outerjoin(Payment, Payment.booking_id == Booking.booking_id).order_by(Booking.id.desc()).all()
    status = lambda p: STATUS.get(p.payment_status if p else None, "unpaid")  # noqa: E731
    settled = {(b.user_id, b.schedule_id) for b, p in rows if status(p) != "unpaid"}
    customers: dict = {}
    out = []
    for b, p in rows:
        state, who = status(p), (b.user_id, b.schedule_id)
        if state == "unpaid":
            # Trying three times, or paying in the end, is one person who started.
            if who in settled:
                continue
            settled.add(who)
        schedule = schedules.get(b.schedule_id)
        start = _span(schedule)[0] if schedule else None
        paid = state != "unpaid"
        out.append({
            "status": state,
            "started": _india(b.created_at).isoformat()[:16],
            "day": _day(_india((p.paid_at if paid else None) or b.created_at)),
            "event_id": str(b.event_id),
            "customer": customers.setdefault(b.user_id, len(customers)),
            "people": b.number_of_people or 0,
            "money": round(float(p.amount_paid or 0), 2) if paid else 0,
            "price": round(float(b.subtotal or 0), 2),
            "group_discount": round(float(b.discount_amount or 0), 2),
            "coupon_discount": round(float(b.coupon_discount or 0), 2),
            "coupon": b.coupon_code or None,
            "to_pay": round(balance_left(b, p), 2) if state == "paid" else 0,
            "refunded": round(float(p.refunded_amount or 0), 2) if paid else 0,
            "refund_day": _day(_india(p.refunded_at)) if paid else None,
            "method": (p.payment_method or "").strip().lower() or None if paid else None,
            "by_team": (b.source or "").upper() == "OFFLINE",
            "city": _city(schedule, b.pickup_uuid),
            "trip_day": _day(start),
        })
    return out


def _dates(db: Session, schedules: dict) -> list[dict]:
    """Every trip date with a seat number: who is going, and how many could."""
    going = dict(
        db.query(Booking.schedule_id, func.sum(Booking.number_of_people))
        .filter(Booking.booking_status == "CONFIRMED").group_by(Booking.schedule_id).all()
    )
    out = []
    for schedule in schedules.values():
        start, left = _span(schedule)[0], seats_left(schedule.schedule_data)
        if start and left is not None and (schedule.status or "active").lower() == "active":
            people = int(going.get(schedule.schedule_id) or 0)
            out.append({"event_id": str(schedule.event_id), "day": _day(start), "people": people, "seats": people + max(left, 0)})
    return out


def _days_of(db: Session, model, *conditions) -> list:
    return db.query(func.date(func.timezone("Asia/Kolkata", model.created_at)), model).filter(*conditions).all()


def get_analytics(db: Session) -> dict:
    schedules = {s.schedule_id: s for s in db.query(EventSchedule).filter(EventSchedule.schedule_id.isnot(None)).all()}
    return {
        "today": today_ist().isoformat(),
        "trips": [
            {
                "id": str(e.event_id),
                "title": display_title(e.title),
                "type": {"peek": "peak"}.get(t := (e.event_type or "other").strip().lower(), t),
                "photo": small_photo(e),
                "live": e.status == "published",
            }
            for e in db.query(Event).all()
        ],
        "bookings": _bookings(db, schedules),
        "dates": _dates(db, schedules),
        "enquiries": [
            {"day": _day(day), "event_id": str(e.event_id) if e.event_id else None, "kind": e.kind, "status": e.status}
            for day, e in _days_of(db, Enquiry)
        ],
        "reviews": [
            {"day": _day(day), "event_id": str(r.event_id), "rating": r.rating}
            for day, r in _days_of(db, TripReview, TripReview.status == "APPROVED")
        ],
        "customers": customers_overview(db),
    }
