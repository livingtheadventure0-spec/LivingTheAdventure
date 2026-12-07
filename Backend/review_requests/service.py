"""'Rate your trip' email: after a trip ends, ask each traveller for a review.

The email has a private link (/rate/<token>) that opens the review form on the
website without signing in. The token is signed with ADMIN_SECRET_KEY and only
works for that one booking.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import html
import logging
import os
import uuid
from datetime import date, datetime, timedelta, timezone
from email.message import EmailMessage
from email.utils import make_msgid, parseaddr
from typing import Optional

from sqlalchemy.orm import Session

from authentication.model.model import User
from cancel_requests.emails import _page
from event.model.model import Event
from part_payment.model import SiteSetting
from payment.model.Booking import Booking
from payment.service.booking_email import CONTACT_EMAIL, SITE_URL
from reviews.model import TripReview
from schedule.model.model import EventSchedule
from seat_alerts.email import display_title, trip_dates
from trips.api import GOING, _parse_dt

logger = logging.getLogger(__name__)
IST = timezone(timedelta(hours=5, minutes=30))

KEY = "review_requests"
DEFAULTS = {"enabled": False, "days_after": 1}
AUTO_WINDOW_DAYS = 10  # the automatic email only goes to trips that ended in the last 10 days
LIST_DAYS = 60  # admin sees (and can email) trips that ended in the last 60 days
# "Write a review" box on our Google Maps listing ("LIVING THE ADVENTURE", Dhayari, Pune).
GOOGLE_REVIEW_URL = "https://search.google.com/local/writereview?placeid=ChIJmxsI_o_zwjsRqScnWcm6afA"
STAR_WORDS = {1: "Not good", 2: "Could be better", 3: "Good", 4: "Very good", 5: "Amazing"}


def today_ist() -> date:
    return datetime.now(IST).date()


# ------------------------------------------------------------------
# Settings
# ------------------------------------------------------------------


def get_settings(db: Session) -> dict:
    row = db.get(SiteSetting, KEY)
    value = row.value if row and isinstance(row.value, dict) else {}
    out = {**DEFAULTS, **{k: value[k] for k in DEFAULTS if k in value}}
    return {"enabled": bool(out["enabled"]), "days_after": int(out["days_after"])}


def save_settings(db: Session, values: dict, by: Optional[str]) -> dict:
    row = db.get(SiteSetting, KEY)
    if not row:
        row = SiteSetting(key=KEY)
        db.add(row)
    row.value = {**get_settings(db), **values}
    row.updated_by = by
    db.commit()
    return get_settings(db)


# ------------------------------------------------------------------
# Private review link
# ------------------------------------------------------------------


def _secret() -> bytes:
    secret = os.getenv("ADMIN_SECRET_KEY") or ""
    if not secret:
        raise RuntimeError("ADMIN_SECRET_KEY is not set")
    return secret.encode()


def _sign(booking_hex: str) -> str:
    digest = hmac.new(_secret(), f"review-link:{booking_hex}".encode(), hashlib.sha256).digest()[:16]
    return base64.urlsafe_b64encode(digest).decode().rstrip("=")


def make_token(booking_id) -> str:
    booking_hex = uuid.UUID(str(booking_id)).hex
    return f"{booking_hex}.{_sign(booking_hex)}"


def read_token(token: str) -> Optional[uuid.UUID]:
    """The booking id the link belongs to, or None if the link isn't ours."""
    try:
        booking_hex, sig = str(token).split(".", 1)
        booking_id = uuid.UUID(hex=booking_hex)
    except (ValueError, AttributeError):
        return None
    return booking_id if hmac.compare_digest(sig, _sign(booking_id.hex)) else None


def rate_url(booking_id, stars: Optional[int] = None) -> str:
    url = f"{SITE_URL}/rate/{make_token(booking_id)}"
    return f"{url}?stars={stars}" if stars else url


# ------------------------------------------------------------------
# Who should get it
# ------------------------------------------------------------------


def _end(schedule: EventSchedule) -> Optional[datetime]:
    basic = ((schedule.schedule_data or {}).get("basic_details") or {})
    return _parse_dt(basic.get("end_datetime") or basic.get("start_datetime"))


def ended_trips(db: Session, *, within_days: int = LIST_DAYS, schedule_id=None) -> list[dict]:
    """Trips that have ended (in India time) in the last `within_days` days,
    each with its travellers and who has been emailed or has reviewed."""
    now = datetime.now(IST).replace(tzinfo=None)
    earliest = now.date() - timedelta(days=within_days)
    q = db.query(EventSchedule, Event).outerjoin(Event, Event.event_id == EventSchedule.event_id)
    if schedule_id is not None:
        q = q.filter(EventSchedule.schedule_id == schedule_id)
    trips = []
    for schedule, event in q.all():
        end = _end(schedule)
        if not end or end > now or end.date() < earliest:
            continue
        basic = ((schedule.schedule_data or {}).get("basic_details") or {})
        trips.append({
            "schedule": schedule,
            "schedule_id": str(schedule.schedule_id),
            "event_title": display_title(event.title) if event else "Deleted trip",
            "event_page_id": event.id if event else None,
            "start_datetime": basic.get("start_datetime"),
            "end_datetime": basic.get("end_datetime"),
            "ended_on": end.date(),
            "travellers": [],
        })
    if not trips:
        return []

    ids = [t["schedule"].schedule_id for t in trips]
    rows = (
        db.query(Booking, User)
        .outerjoin(User, User.user_id == Booking.user_id)
        .filter(Booking.schedule_id.in_(ids))
        .all()
    )
    booking_ids = [b.booking_id for b, _ in rows]
    reviews = {
        r.booking_id: r
        for r in db.query(TripReview).filter(TripReview.booking_id.in_(booking_ids)).all()
    } if booking_ids else {}
    by_trip = {t["schedule_id"]: t for t in trips}
    for booking, user in rows:
        if (booking.booking_status or "").upper() not in GOING or booking.attended is False:
            continue
        name = " ".join(p.strip() for p in ((user.first_name if user else None), (user.last_name if user else None)) if p and p.strip())
        review = reviews.get(booking.booking_id)
        by_trip[str(booking.schedule_id)]["travellers"].append({
            "booking": booking,
            "booking_id": str(booking.booking_id),
            "name": name or "Traveller",
            "email": ((user.email if user else None) or "").strip() or None,
            "people": booking.number_of_people or 0,
            "emailed_at": booking.review_requested_at,
            "rating": review.rating if review else None,
            "review_status": review.status if review else None,
        })
    return sorted(trips, key=lambda t: t["ended_on"], reverse=True)


def waiting(trip: dict) -> list[dict]:
    """Travellers who could get the email now: have an email, not emailed, not reviewed."""
    return [t for t in trip["travellers"] if t["email"] and not t["emailed_at"] and not t["rating"]]


def trip_summary(trip: dict, settings: dict) -> dict:
    travellers = trip["travellers"]
    rated = [t["rating"] for t in travellers if t["rating"]]
    auto_on = trip["ended_on"] + timedelta(days=settings["days_after"])
    return {
        "schedule_id": trip["schedule_id"],
        "event_title": trip["event_title"],
        "event_page_id": trip["event_page_id"],
        "start_datetime": trip["start_datetime"],
        "end_datetime": trip["end_datetime"],
        "ended_on": trip["ended_on"].isoformat(),
        "travellers": len(travellers),
        "no_email": sum(1 for t in travellers if not t["email"]),
        "emailed": sum(1 for t in travellers if t["emailed_at"]),
        "reviewed": len(rated),
        "average": round(sum(rated) / len(rated), 1) if rated else None,
        "waiting": len(waiting(trip)),
        "auto_on": auto_on.isoformat(),
        "auto_window_over": (today_ist() - trip["ended_on"]).days > AUTO_WINDOW_DAYS,
        "people": [
            {
                "booking_id": t["booking_id"],
                "name": t["name"],
                "has_email": bool(t["email"]),
                "emailed_at": t["emailed_at"].isoformat(timespec="minutes") if t["emailed_at"] else None,
                "rating": t["rating"],
                "review_status": t["review_status"],
            }
            for t in travellers
        ],
    }


# ------------------------------------------------------------------
# The email
# ------------------------------------------------------------------


def build_email(trip: dict, traveller: dict) -> tuple[str, str, str]:
    """Return (subject, plain_text, html)."""
    e = html.escape
    title = trip["event_title"] or "your trip"
    first = (traveller["name"] or "").split(" ")[0] or "Explorer"
    if first == "Traveller":
        first = "Explorer"
    dates = trip_dates(trip["start_datetime"], trip["end_datetime"])
    booking_id = traveller["booking_id"]
    subject = f"How was {title}?"
    preheader = "Tap a star to tell us. It takes a minute and helps other travellers."

    stars = "".join(
        f'<td align="center" style="padding:0 3px;">'
        f'<a href="{e(rate_url(booking_id, n))}" title="{n} {"star" if n == 1 else "stars"}: {STAR_WORDS[n]}" '
        f'style="display:block;width:48px;height:48px;line-height:48px;border-radius:12px;border:1px solid #e4e4e7;'
        f'background:#fffbeb;color:#f59e0b;font-size:28px;text-decoration:none;">&#9733;</a>'
        f'<div style="margin-top:4px;font-size:11px;color:#71717a;">{n}</div></td>'
        for n in range(1, 6)
    )
    body = (
        '<tr><td style="padding:28px 28px 6px;">'
        f'<p style="margin:0 0 12px;font-size:20px;font-weight:700;color:#111111;">Hi {e(first)}, how was your trip?</p>'
        f'<p style="margin:0;font-size:15px;line-height:1.6;color:#3f3f46;">Thanks for travelling with us on '
        f'<strong style="color:#111111;">{e(title)}</strong> ({e(dates)}). We\'d love to hear how it went.</p>'
        '</td></tr>'
        '<tr><td style="padding:18px 28px 6px;">'
        '<p style="margin:0 0 10px;font-size:13px;font-weight:600;color:#111111;">Tap a star to rate it:</p>'
        f'<table role="presentation" cellpadding="0" cellspacing="0"><tr>{stars}</tr></table>'
        '</td></tr>'
        '<tr><td style="padding:16px 28px 4px;">'
        '<p style="margin:0;font-size:14px;line-height:1.6;color:#3f3f46;">'
        'You can add a few words and your best photos too. Your review helps other travellers pick their next adventure, '
        'and tells our guides what you loved.</p>'
        '</td></tr>'
        '<tr><td style="padding:14px 28px 4px;">'
        '<p style="margin:0;font-size:13px;line-height:1.6;color:#71717a;">Loved it? Please also '
        f'<a href="{e(GOOGLE_REVIEW_URL)}" style="color:#b45309;font-weight:600;">review us on Google</a>. '
        'It helps other travellers find us.</p>'
        '</td></tr>'
    )
    html_body = _page(subject, preheader, "RATE YOUR TRIP", body, ("Write a review", rate_url(booking_id)))
    text = "\n".join([
        f"Hi {first},",
        "",
        f"Thanks for travelling with us on {title} ({dates}). How was it?",
        "",
        f"Rate your trip and add photos here: {rate_url(booking_id)}",
        "",
        "Your review helps other travellers pick their next adventure.",
        "",
        f"Loved it? Please also review us on Google: {GOOGLE_REVIEW_URL}",
        "",
        "Living The Adventure",
    ])
    return subject, text, html_body


def send_batch(db: Session, trip: dict, travellers: list[dict], smtp) -> tuple[int, list[str]]:
    """Email each traveller over one open connection. Marks who got it."""
    server, settings = smtp
    from_addr = parseaddr(settings["from"])[1] or settings["user"]
    sent, failed = 0, []
    for t in travellers:
        try:
            subject, text, html_body = build_email(trip, t)
            msg = EmailMessage()
            msg["Subject"] = subject
            msg["From"] = settings["from"]
            msg["To"] = t["email"]
            msg["Reply-To"] = CONTACT_EMAIL
            msg["Message-ID"] = make_msgid(domain=from_addr.split("@")[-1] or "livingtheadventure.in")
            msg.set_content(text)
            msg.add_alternative(html_body, subtype="html")
            server.send_message(msg, from_addr=from_addr, to_addrs=[t["email"]])
            t["booking"].review_requested_at = datetime.now(timezone.utc).replace(tzinfo=None)
            db.commit()  # save each one, so a timeout never sends the same email twice
            sent += 1
        except Exception:  # noqa: BLE001 - one bad address must not stop the rest
            db.rollback()
            logger.exception("Review request for booking %s failed", t["booking_id"])
            failed.append(t["name"])
    return sent, failed
