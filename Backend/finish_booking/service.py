"""'Finish your booking' email: when someone starts paying but doesn't finish,
send one friendly email after a while with a link back to the same trip date.

Rules (per person + trip date, at most one email ever):
- the booking is still PENDING (not paid, not cancelled) and was made online
- it was made at least `wait_minutes` ago and less than 24 hours ago
- the person hasn't paid for that same date since, and has an email
- the trip hasn't started and isn't marked full (seats_available = 0)
"""
from __future__ import annotations

import html
import logging
from datetime import datetime, timedelta
from email.message import EmailMessage
from email.utils import make_msgid, parseaddr
from typing import Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from authentication.model.model import User
from cancel_requests.emails import _page, _rows, rupees
from event.model.model import Event
from part_payment.model import SiteSetting
from payment.model.Booking import Booking
from payment.service.booking_email import CONTACT_EMAIL, SITE_URL
from schedule.booking_window import booking_closed, pickup_closed
from schedule.model.model import EventSchedule
from seat_alerts.api import IST, _start, seats_of
from seat_alerts.email import display_title, trip_dates

logger = logging.getLogger(__name__)

KEY = "finish_booking"
RUN_KEY = "finish_booking_last_run"
DEFAULTS = {"enabled": False, "wait_minutes": 60}
WAIT_CHOICES = (30, 60, 120, 180, 360)
LOOKBACK_HOURS = 24  # never email about tries older than a day
LIST_DAYS = 7  # admin sees the last week
MIN_GAP_SECONDS = 240  # the timer may call often; real work at most every 4 minutes
RUN_LIMIT = 30  # emails per run


# ------------------------------------------------------------------
# Settings
# ------------------------------------------------------------------


def get_settings(db: Session) -> dict:
    row = db.get(SiteSetting, KEY)
    value = row.value if row and isinstance(row.value, dict) else {}
    out = {**DEFAULTS, **{k: value[k] for k in DEFAULTS if k in value}}
    wait = int(out["wait_minutes"])
    return {"enabled": bool(out["enabled"]), "wait_minutes": wait if wait in WAIT_CHOICES else 60}


def save_settings(db: Session, values: dict, by: Optional[str]) -> dict:
    row = db.get(SiteSetting, KEY)
    if not row:
        row = SiteSetting(key=KEY)
        db.add(row)
    row.value = {**get_settings(db), **values}
    row.updated_by = by
    db.commit()
    return get_settings(db)


def claim_run(db: Session) -> bool:
    """True if enough time passed since the last automatic run (and records this one)."""
    now = datetime.now(IST)
    row = db.get(SiteSetting, RUN_KEY)
    last = None
    if row and isinstance(row.value, dict) and row.value.get("at"):
        try:
            last = datetime.fromisoformat(row.value["at"])
        except ValueError:
            last = None
    if last and (now - last).total_seconds() < MIN_GAP_SECONDS:
        return False
    if not row:
        row = SiteSetting(key=RUN_KEY)
        db.add(row)
    row.value = {"at": now.isoformat(timespec="seconds")}
    db.commit()
    return True


def last_run(db: Session) -> Optional[str]:
    row = db.get(SiteSetting, RUN_KEY)
    return row.value.get("at") if row and isinstance(row.value, dict) else None


# ------------------------------------------------------------------
# Who
# ------------------------------------------------------------------


def _name(user: Optional[User]) -> str:
    if not user:
        return ""
    return " ".join(p.strip() for p in (user.first_name, user.last_name) if p and p.strip())


def tries(db: Session, *, hours: int) -> list[dict]:
    """Unpaid online tries in the last `hours`, one per person + date (newest try),
    with what happened next (emailed? paid later?)."""
    rows = (
        db.query(Booking, User, Event, EventSchedule)
        .outerjoin(User, User.user_id == Booking.user_id)
        .outerjoin(Event, Event.event_id == Booking.event_id)
        .outerjoin(EventSchedule, EventSchedule.schedule_id == Booking.schedule_id)
        .filter(Booking.created_at >= func.now() - timedelta(hours=hours))
        .order_by(Booking.created_at.desc())
        .all()
    )
    if not rows:
        return []
    keys = {(b.user_id, b.schedule_id) for b, *_ in rows}
    user_ids = {k[0] for k in keys}
    schedule_ids = {k[1] for k in keys}
    # Everything these people did for these dates (any age), to see who paid / was emailed.
    related = (
        db.query(Booking.user_id, Booking.schedule_id, Booking.booking_status, Booking.finish_reminded_at, Booking.created_at)
        .filter(Booking.user_id.in_(user_ids), Booking.schedule_id.in_(schedule_ids))
        .all()
    )
    paid_at, reminded_at = {}, {}
    for r in related:
        key = (r.user_id, r.schedule_id)
        if (r.booking_status or "").upper() == "CONFIRMED":
            paid_at[key] = max(paid_at.get(key) or r.created_at, r.created_at)
        if r.finish_reminded_at:
            reminded_at[key] = max(reminded_at.get(key) or r.finish_reminded_at, r.finish_reminded_at)

    out, seen = [], set()
    for booking, user, event, schedule in rows:
        key = (booking.user_id, booking.schedule_id)
        if key in seen or (booking.booking_status or "").upper() != "PENDING":
            continue
        if (booking.source or "ONLINE").upper() == "OFFLINE" or not event or not schedule:
            continue
        seen.add(key)
        basic = (schedule.schedule_data or {}).get("basic_details") or {}
        start = _start(schedule)
        pickup = next((p for p in (schedule.schedule_data or {}).get("pickups") or [] if str(p.get("pickup_uuid")) == str(booking.pickup_uuid)), None)
        emailed = reminded_at.get(key)
        paid = paid_at.get(key)
        out.append({
            "booking": booking,
            "booking_id": str(booking.booking_id),
            "user_id": str(booking.user_id) if booking.user_id else None,
            "name": _name(user) or "Traveller",
            "email": ((user.email if user else None) or "").strip() or None,
            "phone": user.phone if user else None,
            "event_title": display_title(event.title),
            "event_page_id": event.id,
            "schedule_id": str(booking.schedule_id),
            "start_datetime": basic.get("start_datetime"),
            "end_datetime": basic.get("end_datetime"),
            "started": bool(start and start <= datetime.now(IST)),
            "closed": booking_closed(schedule.schedule_data) or pickup_closed(schedule.schedule_data, pickup),
            "full": seats_of(schedule) == 0 or (pickup or {}).get("room") == 0,
            "people": booking.number_of_people or 1,
            "final_amount": booking.final_amount,
            "created_at": booking.created_at,
            "emailed_at": emailed,
            "paid_at": paid,
            "paid_after_email": bool(paid and emailed and paid >= emailed),
        })
    return out


def due(db: Session, settings: dict) -> list[dict]:
    """Tries that should get the email now."""
    cutoff = db.query(func.now() - timedelta(minutes=settings["wait_minutes"])).scalar()
    cutoff = cutoff.replace(tzinfo=None) if cutoff and cutoff.tzinfo else cutoff
    return [t for t in tries(db, hours=LOOKBACK_HOURS) if why_not(t) is None and t["created_at"] and t["created_at"] <= cutoff]


def why_not(t: dict) -> Optional[str]:
    """Why this person can't be emailed (None = they can)."""
    if t["paid_at"]:
        return "Paid since"
    if t["emailed_at"]:
        return "Already emailed"
    if not t["email"]:
        return "No email address"
    if t["started"]:
        return "Trip already started"
    if t["closed"]:
        return "Booking closed (1 hour before departure)"
    if t["full"]:
        return "Trip is full"
    return None


# ------------------------------------------------------------------
# The email
# ------------------------------------------------------------------


def book_url(t: dict) -> str:
    return f"{SITE_URL}/eventDetails/{t['event_page_id']}?date={t['schedule_id']}"


def build_email(t: dict) -> tuple[str, str, str]:
    """Return (subject, plain_text, html)."""
    e = html.escape
    first = (t["name"] or "").split(" ")[0]
    first = first if first and first != "Traveller" else "there"
    title = t["event_title"] or "your trip"
    dates = trip_dates(t["start_datetime"], t["end_datetime"])
    people = int(t["people"] or 1)
    url = book_url(t)
    subject = f"Your spot on {title} is still open"
    items = [
        ("Trip", title),
        ("Date", dates),
        ("People", f"{people} {'person' if people == 1 else 'people'}"),
        ("Total", rupees(t["final_amount"]) if t.get("final_amount") else None),
    ]
    body = (
        '<tr><td style="padding:28px 28px 6px;">'
        f'<p style="margin:0 0 12px;font-size:20px;font-weight:700;color:#111111;">Hi {e(first)}, you were almost there!</p>'
        '<p style="margin:0;font-size:15px;line-height:1.6;color:#3f3f46;">'
        "You started booking this trip but the payment didn't finish. No money was taken. "
        "If something went wrong with the payment, you can try again below. It only takes a minute.</p>"
        '</td></tr>'
        + _rows(items)
        + '<tr><td style="padding:0 28px 8px;"><p style="margin:0;font-size:13px;line-height:1.6;color:#71717a;">'
        "Seats go to whoever books first. Questions about the trip or payment? Just reply to this email.</p></td></tr>"
    )
    html_body = _page(subject, "No money was taken. Finish your booking in a minute.", "FINISH BOOKING", body, ("Finish my booking", url))
    text = "\n".join([
        f"Hi {first},",
        "",
        f"You started booking {title} ({dates}) but the payment didn't finish. No money was taken.",
        "",
        f"Finish your booking here: {url}",
        "",
        "Seats go to whoever books first. Questions? Just reply to this email.",
        "",
        "Living The Adventure",
    ])
    return subject, text, html_body


def send_batch(db: Session, people: list[dict], smtp) -> tuple[int, list[str]]:
    server, settings = smtp
    from_addr = parseaddr(settings["from"])[1] or settings["user"]
    sent, failed = 0, []
    for t in people:
        try:
            subject, text, html_body = build_email(t)
            msg = EmailMessage()
            msg["Subject"] = subject
            msg["From"] = settings["from"]
            msg["To"] = t["email"]
            msg["Reply-To"] = CONTACT_EMAIL
            msg["Message-ID"] = make_msgid(domain=from_addr.split("@")[-1] or "livingtheadventure.in")
            msg.set_content(text)
            msg.add_alternative(html_body, subtype="html")
            server.send_message(msg, from_addr=from_addr, to_addrs=[t["email"]])
            t["booking"].finish_reminded_at = db.query(func.now()).scalar().replace(tzinfo=None)
            db.commit()  # save each one, so nobody is emailed twice
            sent += 1
        except Exception:  # noqa: BLE001 - one bad address must not stop the rest
            db.rollback()
            logger.exception("Finish-booking email for %s failed", t["booking_id"])
            failed.append(t["name"])
    return sent, failed


def row_dict(t: dict) -> dict:
    iso = lambda v: v.isoformat(timespec="minutes") if v else None  # noqa: E731
    return {
        "booking_id": t["booking_id"],
        "user_id": t["user_id"],
        "name": t["name"],
        "phone": t["phone"],
        "has_email": bool(t["email"]),
        "event_title": t["event_title"],
        "start_datetime": t["start_datetime"],
        "people": t["people"],
        "final_amount": t["final_amount"],
        "created_at": iso(t["created_at"]),
        "emailed_at": iso(t["emailed_at"]),
        "paid_at": iso(t["paid_at"]),
        "paid_after_email": t["paid_after_email"],
        "blocked": why_not(t),
    }
