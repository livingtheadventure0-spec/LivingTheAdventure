"""Everything the admin Dashboard shows, in one answer (GET /metadata/overview).

- sales:      paid bookings per day and trip, so the page can switch between periods by itself.
              Counted like the Analytics page: payments that stand (SUCCESS), on the day they were paid.
- waiting:    things the team has to do. Only what this admin's areas cover.
- departures: trips running now and the next ones, with seats, people and coordinator.
- latest:     the newest paid bookings.
- catalogue, customers, rating: the shape of the website.

Days and times are India time. Trip dates are saved as India time, everything else as UTC.
"""
from datetime import datetime, timedelta

from sqlalchemy import func
from sqlalchemy.orm import Session

from authentication.model.model import User
from cancel_requests.model import CancelRequest
from enquiries.model import Enquiry
from event.auto_state import _now_ist, _span, events_needing_dates
from event.model.model import Event
from finish_booking.service import tries
from part_payment.service import balance_left, today_ist
from payment.model.Booking import Booking
from payment.model.Payment import Payment
from reviews.model import TripReview
from schedule.booking_window import booking_closed, departure_of
from schedule.model.model import EventSchedule
from schedule.seats import seats_left
from seat_alerts.email import display_title
from trips.model import TripSheet
from upload.card_photo import card_photo_path
from upload.s3 import private_media_url
from vendors.model import PartnerMessage, Vendor

SALES_DAYS = 730       # two years, so "last 12 months" can be compared with the 12 before
DEPARTURES = 6
LATEST = 6
PREVIEW = 10           # how many of each waiting thing are sent along to look at
SOON_DAYS = 7          # a trip this close needs a coordinator
IST = timedelta(hours=5, minutes=30)


def small_photo(event: Event) -> str | None:
    """A small photo: a link, or a path on this server."""
    return (
        card_photo_path(event.id, "tall", event.poster_vertical_3_url)
        or card_photo_path(event.id, "cover", event.cover_image_url)
        or private_media_url(event.poster_vertical_3_url or event.cover_image_url)
    )


def _name(user: User | None) -> str | None:
    return " ".join(p.strip() for p in (user.first_name, user.last_name) if p and p.strip()) or None if user else None


def _sales(db: Session) -> list[dict]:
    day = func.date(func.coalesce(Payment.paid_at, Booking.created_at) + IST)
    rows = (
        db.query(day, Booking.event_id, func.count(Booking.id), func.sum(Booking.number_of_people), func.sum(Payment.amount_paid))
        .join(Payment, Payment.booking_id == Booking.booking_id)
        .filter(Payment.payment_status == "SUCCESS", day > today_ist() - timedelta(days=SALES_DAYS))
        .group_by(day, Booking.event_id)
        .order_by(day)
        .all()
    )
    return [
        {"day": d.isoformat(), "event_id": str(event_id), "bookings": count, "people": int(people or 0), "money": round(float(money or 0), 2)}
        for d, event_id, count, people, money in rows
    ]


def _dates(db: Session) -> list[dict]:
    """Every trip date that is on and not over yet, soonest first."""
    now, out = _now_ist(), []
    for schedule in db.query(EventSchedule).filter(EventSchedule.schedule_id.isnot(None)).all():
        if (schedule.status or "active").lower() != "active":
            continue
        start, end = _span(schedule)
        if not start or not end or end < now:
            continue
        leaves = departure_of(schedule.schedule_data)
        out.append({"schedule": schedule, "start": start, "end": end, "leaves": min(start, leaves.replace(tzinfo=None)) if leaves else start})
    out.sort(key=lambda d: d["leaves"])
    return out


def _departures(db: Session, dates: list[dict], events: dict) -> list[dict]:
    """The dates with who is going. Dates of drafts and deleted trips only when somebody booked them."""
    ids = [d["schedule"].schedule_id for d in dates]
    if not ids:
        return []
    going = dict(
        db.query(Booking.schedule_id, func.sum(Booking.number_of_people))
        .filter(Booking.schedule_id.in_(ids), Booking.booking_status == "CONFIRMED")
        .group_by(Booking.schedule_id).all()
    )
    sheets = {s.schedule_id: s for s in db.query(TripSheet).filter(TripSheet.schedule_id.in_(ids)).all()}
    now, out = _now_ist(), []
    for d in dates:
        schedule = d["schedule"]
        event, people = events.get(schedule.event_id), int(going.get(schedule.schedule_id) or 0)
        if not people and (not event or event.status != "published"):
            continue
        sheet, left = sheets.get(schedule.schedule_id), seats_left(schedule.schedule_data)
        out.append({
            "schedule_id": str(schedule.schedule_id),
            "event_id": str(schedule.event_id),
            "title": display_title(event.title) if event else "Deleted event",
            "location": event.location if event else None,
            "photo": small_photo(event) if event else None,
            "leaves": d["leaves"].isoformat(),
            "start": d["start"].isoformat(),
            "end": d["end"].isoformat(),
            "running": d["leaves"] <= now,
            "people": people,
            "seats_left": max(left, 0) if left is not None else None,
            "open": bool(event and event.status == "published" and left != 0 and not booking_closed(schedule.schedule_data)),
            "coordinator": (sheet.coordinator_name or "").strip() or None if sheet else None,
        })
    return out


def _latest(db: Session) -> list[dict]:
    paid = func.coalesce(Payment.paid_at, Booking.created_at)
    rows = (
        db.query(Booking, Payment, User, Event)
        .join(Payment, Payment.booking_id == Booking.booking_id)
        .outerjoin(User, User.user_id == Booking.user_id)
        .outerjoin(Event, Event.event_id == Booking.event_id)
        .filter(Payment.payment_status == "SUCCESS")
        .order_by(paid.desc()).limit(LATEST).all()
    )
    return [
        {
            "booking_id": str(b.booking_id),
            "name": (b.traveller_name or "").strip() or _name(u) or "Traveller",
            "title": display_title(e.title) if e else "Deleted event",
            "people": b.number_of_people,
            "money": p.amount_paid,
            "part": balance_left(b, p) > 0,
            "at": f"{(p.paid_at or b.created_at).isoformat()}Z",
        }
        for b, p, u, e in rows
    ]


def _short(text: str | None, size: int = 90) -> str | None:
    text = " ".join((text or "").split())
    return (text if len(text) <= size else f"{text[:size - 1].rstrip()}…") or None


def _at(value: datetime | None) -> str | None:
    """A saved time, always with its zone (times without one are UTC)."""
    return (value.isoformat() if value.tzinfo else f"{value.isoformat()}Z") if value else None


def _booking_previews(db: Session, late: list, unpaid: list[dict]) -> dict:
    """The newest of each waiting thing: who, which trip, a few words. The page links to the thing itself."""
    enquiries = db.query(Enquiry).filter(Enquiry.status == "NEW").order_by(Enquiry.created_at.desc()).limit(PREVIEW).all()
    # Who has waited longest comes first.
    cancels = (
        db.query(CancelRequest, Booking).outerjoin(Booking, Booking.booking_id == CancelRequest.booking_id)
        .filter(CancelRequest.status == "PENDING").order_by(CancelRequest.created_at).limit(PREVIEW).all()
    )
    reviews = db.query(TripReview).filter(TripReview.status == "PENDING").order_by(TripReview.created_at.desc()).limit(PREVIEW).all()
    messages = (
        db.query(PartnerMessage, Vendor).join(Vendor, Vendor.id == PartnerMessage.vendor_id)
        .filter(PartnerMessage.from_partner.is_(True), PartnerMessage.read_at.is_(None))
        .order_by(PartnerMessage.created_at.desc()).limit(PREVIEW).all()
    )
    late = sorted(late, key=lambda row: row[0].balance_due_by)[:PREVIEW]

    user_ids = {c.user_id for c, _ in cancels} | {r.user_id for r in reviews} | {b.user_id for b, _ in late}
    event_ids = {b.event_id for _, b in cancels if b} | {r.event_id for r in reviews} | {b.event_id for b, _ in late}
    names = {u.user_id: _name(u) for u in db.query(User).filter(User.user_id.in_(user_ids)).all()} if user_ids else {}
    titles = dict(db.query(Event.event_id, Event.title).filter(Event.event_id.in_(event_ids)).all()) if event_ids else {}

    def trip(event_id):
        return display_title(titles[event_id]) if titles.get(event_id) else None

    return {
        "enquiries": [
            {
                "id": e.id, "name": _short(e.name) or "No name given", "at": _at(e.created_at),
                "text": display_title(e.event_title) if e.kind == "INTEREST" and e.event_title
                else _short(e.message) or _short(e.subject) or _short((e.details or {}).get("organisation")),
            }
            for e in enquiries
        ],
        "cancel_requests": [
            {"id": c.id, "name": names.get(c.user_id) or "Customer", "trip": trip(b.event_id) if b else None, "text": _short(c.reason), "at": _at(c.created_at)}
            for c, b in cancels
        ],
        "reviews": [
            {"id": r.id, "name": r.display_name or names.get(r.user_id) or "Traveller", "rating": r.rating, "trip": trip(r.event_id), "text": _short(r.text), "at": _at(r.created_at)}
            for r in reviews
        ],
        "partner_messages": [
            {"id": m.id, "vendor_id": v.id, "name": v.name, "text": _short(m.body), "at": _at(m.created_at)} for m, v in messages
        ],
        "balance_late": [
            {"id": str(b.booking_id), "name": (b.traveller_name or "").strip() or names.get(b.user_id) or "Traveller", "trip": trip(b.event_id), "money": left, "due": b.balance_due_by.isoformat()}
            for b, left in late
        ],
        "unpaid": [
            {"id": t["booking_id"], "name": t["name"], "trip": t["event_title"], "money": round(float(t["final_amount"] or 0), 2), "at": _at(t["created_at"])}
            for t in unpaid[:PREVIEW]
        ],
    }


def _waiting(db: Session, areas: set[str], departures: list[dict]) -> dict:
    out: dict = {}
    preview: dict = {}
    if "bookings" in areas:
        def count(model, *conditions):
            return db.query(func.count(model.id)).filter(*conditions).scalar() or 0

        balances = [
            (b, balance_left(b, p))
            for b, p in db.query(Booking, Payment).join(Payment, Payment.booking_id == Booking.booking_id)
            .filter(Booking.payment_plan == "PART", Booking.booking_status == "CONFIRMED").all()
        ]
        balances = [(b, left) for b, left in balances if left > 0]
        late = [(b, left) for b, left in balances if b.balance_due_by and b.balance_due_by < today_ist()]
        unpaid = [t for t in tries(db, hours=24 * 7) if not (t["paid_at"] or t["closed"] or t["full"] or t["booking"].followup_status)]
        soon = _now_ist() + timedelta(days=SOON_DAYS)
        out |= {
            "cancel_requests": count(CancelRequest, CancelRequest.status == "PENDING"),
            "enquiries": count(Enquiry, Enquiry.status == "NEW"),
            "reviews": count(TripReview, TripReview.status == "PENDING"),
            "partner_messages": count(PartnerMessage, PartnerMessage.from_partner.is_(True), PartnerMessage.read_at.is_(None)),
            "balance_late": {"count": len(late), "money": round(sum(left for _, left in late), 2)},
            "balance_due": {"count": len(balances), "money": round(sum(left for _, left in balances), 2)},
            "unpaid": {"count": len(unpaid), "money": round(sum(float(t["final_amount"] or 0) for t in unpaid), 2)},
            "no_coordinator": [
                {k: d[k] for k in ("schedule_id", "title", "leaves", "people")}
                for d in departures if d["people"] and not d["coordinator"] and datetime.fromisoformat(d["leaves"]) <= soon
            ],
        }
        preview |= _booking_previews(db, late, unpaid)
    if "events" in areas:
        out["needs_dates"] = [{**e, "title": display_title(e["title"])} for e in events_needing_dates(db)]
        out["drafts"] = db.query(func.count(Event.id)).filter(Event.status == "draft").scalar() or 0
        drafts = db.query(Event).filter(Event.status == "draft").order_by(Event.id.desc()).limit(PREVIEW).all()
        preview["drafts"] = [{"id": str(e.event_id), "name": display_title(e.title) if e.title else "No name yet", "text": e.location} for e in drafts]
    return out | {"preview": preview} if out else out


def _catalogue(events: list[Event], departures: list[dict]) -> dict:
    """Live trips per page of the website, and how many of them can be booked right now."""
    bookable = {d["event_id"] for d in departures if d["open"]}
    types: dict = {}
    for event in events:
        if event.status != "published":
            continue
        key = (event.event_type or "").strip().lower()
        row = types.setdefault("peak" if key == "peek" else key or "other", {"live": 0, "bookable": 0})
        row["live"] += 1
        row["bookable"] += str(event.event_id) in bookable
    return {
        "live": sum(t["live"] for t in types.values()),
        "bookable": sum(t["bookable"] for t in types.values()),
        "types": [{"key": key, **row} for key, row in sorted(types.items(), key=lambda t: -t[1]["live"])],
    }


def customers_overview(db: Session) -> dict:
    day = func.date(User.created_at.op("AT TIME ZONE")("Asia/Kolkata"))
    rows = db.query(day, func.count(User.id)).filter(day > today_ist() - timedelta(days=SALES_DAYS)).group_by(day).all()
    return {
        "total": db.query(func.count(User.id)).scalar() or 0,
        "new": [{"day": d.isoformat(), "count": n} for d, n in rows if d],
    }


def get_overview(db: Session, areas: set[str]) -> dict:
    events = db.query(Event).all()
    by_id = {e.event_id: e for e in events}
    departures = _departures(db, _dates(db), by_id)
    sales = _sales(db)
    sold = {row["event_id"] for row in sales}
    rating = db.query(func.count(TripReview.id), func.avg(TripReview.rating)).filter(TripReview.status == "APPROVED").one()
    return {
        "today": today_ist().isoformat(),
        "sales": sales,
        "trips": {str(e.event_id): {"title": display_title(e.title), "photo": small_photo(e)} for e in events if str(e.event_id) in sold},
        "waiting": _waiting(db, areas, departures),
        "departures": departures[:DEPARTURES],
        "departures_total": len(departures),
        "latest": _latest(db),
        "catalogue": _catalogue(events, departures),
        "customers": customers_overview(db),
        "rating": {"count": rating[0], "average": round(float(rating[1]), 1) if rating[0] else None},
    }
