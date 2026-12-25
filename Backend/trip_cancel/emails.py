"""Emails when the team cancels a trip date: "your trip is cancelled" or "you're on a new date"."""
from __future__ import annotations

import html
from typing import Optional

from cancel_requests.emails import ADMIN_URL, _page, _rows, rupees
from payment.service.booking_email import SITE_URL, format_datetime
from seat_alerts.email import display_title


def _first(name: Optional[str]) -> str:
    return (name or "").strip().split(" ")[0] or "Explorer"


def _build(subject: str, badge: str, name: Optional[str], lines: list[str], note: str, rows=()) -> tuple[str, str, str]:
    e = html.escape
    rows = [(k, v) for k, v in rows if v]
    text = "\n".join(
        [f"Hi {_first(name)},", ""] + lines
        + ([""] + [f"{k}: {v}" for k, v in rows] if rows else [])
        + (["", f"Note from our team: {note}"] if note else [])
        + ["", f"Your bookings: {SITE_URL}/profile", "", "Team Living The Adventure"]
    )
    body = (
        f'<tr><td style="padding:28px 28px 8px;"><p style="margin:0;font-size:15px;color:#3f3f46;">Hi {e(_first(name))},</p>'
        + "".join(f'<p style="margin:12px 0 0;font-size:15px;line-height:1.6;color:#3f3f46;">{e(line)}</p>' for line in lines)
        + (f'<div style="margin:16px 0 0;padding:12px 14px;background:#f4f4f5;border-left:3px solid #111111;border-radius:6px;font-size:14px;line-height:1.6;color:#3f3f46;">'
           f'<strong style="color:#111111;">Note from our team</strong><br>{e(note).replace(chr(10), "<br>")}</div>' if note else "")
        + "</td></tr>" + (_rows(rows) if rows else "")
    )
    return subject, text, _page(subject, lines[0], badge, body, ("See your bookings", f"{SITE_URL}/profile"))


def cancelled_email(name, title, when: Optional[str], online: float, direct: float, by_hand: float, note: str) -> tuple[str, str, str]:
    """online = refunded through Razorpay now, direct = already paid back, by_hand = the team still returns this."""
    title = display_title(title)
    lines = [
        f"We're sorry: we had to cancel {title}{f' on {when}' if when else ''}. Please don't come to the pickup point.",
        "If you got a \"Booking confirmed\" email or a reminder for this trip, please ignore it.",
    ]
    if online > 0:
        lines.append(f"We've refunded {rupees(online)} to the way you paid. It usually shows in 5–7 working days.")
    if direct > 0:
        lines.append(f"We've already paid {rupees(direct)} back to you directly.")
    if by_hand > 0:
        lines.append(f"We'll return {rupees(by_hand)} that you paid by cash, UPI or bank transfer directly to you.")
    return _build(f"Trip cancelled: {title}", "TRIP CANCELLED", name, lines, note)


def moved_email(name, title, old_when: Optional[str], basic: dict, pickup: dict, people: int, note: str) -> tuple[str, str, str]:
    title = display_title(title)
    start = format_datetime(basic.get("start_datetime"))
    lines = [
        f"{title}{f' on {old_when}' if old_when else ''} is cancelled, so we've moved your booking to a new date. There's nothing extra to pay for the change.",
        "Please ignore the old date in your earlier emails.",
    ]
    place = ", ".join(x for x in (pickup.get("pickup_point"), pickup.get("city_name")) if x)
    rows = [
        ("New departure", start), ("Return", format_datetime(basic.get("end_datetime"))), ("Pickup point", place),
        ("Pickup time", format_datetime(pickup.get("pickup_datetime"))), ("People", str(people)),
    ]
    return _build(f"New date for your trip: {title}", "NEW DATE", name, lines, note, rows)


def paid_for_cancelled_email(title, name, phone, amount, booking_id) -> tuple[str, str, str]:
    """To the team: money arrived for a date that is cancelled or deleted."""
    title = display_title(title)
    e = html.escape
    subject = f"Action needed: {name or 'a customer'} paid for a cancelled date, {title}"
    lead = "This payment arrived for a trip date that is cancelled or deleted. The customer was not sent a confirmation. Please refund them or move them to a new date."
    rows = [("Customer", " · ".join(x for x in (name, phone) if x)), ("Trip", title), ("Paid", rupees(amount)), ("Booking", str(booking_id))]
    url = f"{ADMIN_URL}/admin/cancel-trip"
    text = "\n".join([lead, ""] + [f"{k}: {v}" for k, v in rows] + ["", url])
    body = f'<tr><td style="padding:28px 28px 4px;"><p style="margin:0;font-size:15px;line-height:1.6;color:#3f3f46;">{e(lead)}</p></td></tr>' + _rows(rows)
    return subject, text, _page(subject, lead, "ACTION NEEDED", body, ("Open Cancel a trip", url))
