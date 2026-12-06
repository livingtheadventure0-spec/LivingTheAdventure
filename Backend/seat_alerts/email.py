""""Seats are open" email for someone on a full trip date's waitlist."""
from __future__ import annotations

import html
import re
from datetime import datetime
from typing import Optional

from payment.service.booking_email import ADDRESS, PHONE_DISPLAY, SITE_URL, WHATSAPP_NUMBER


def _dt(value) -> Optional[datetime]:
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00")[:19])
    except ValueError:
        return None


def display_title(title: str) -> str:
    """ALL-CAPS trip names read as "Kokankada Rappelling", like on the website."""
    text = re.sub(r"\s+,", ",", re.sub(r"\s+", " ", str(title or ""))).strip()
    if not text or text != text.upper():
        return text
    return re.sub(r"(^|[\s(/-])(\w)", lambda m: m.group(1) + m.group(2).upper(), text.lower())


def trip_dates(start_value, end_value) -> str:
    start, end = _dt(start_value), _dt(end_value)
    if not start:
        return "Date to be confirmed"
    if end and end.date() != start.date():
        return f"{start.strftime('%a')}, {start.day} {start.strftime('%b')} to {end.strftime('%a')}, {end.day} {end.strftime('%b %Y')}"
    return f"{start.strftime('%a')}, {start.day} {start.strftime('%b %Y')}"


def build_seat_alert_email(*, name: str, title: str, event_page_id, schedule_id: str,
                           start, end, seats: Optional[int], people: int) -> tuple[str, str, str]:
    """Return (subject, plain_text, html)."""
    first = (name or "").split(" ")[0] or "Explorer"
    title = display_title(title) or "your trip"
    dates = trip_dates(start, end)
    book_url = f"{SITE_URL}/eventDetails/{event_page_id}?date={schedule_id}"
    wa_url = f"https://wa.me/{WHATSAPP_NUMBER}"
    seats_line = (
        f"{seats} {'seat is' if seats == 1 else 'seats are'} open right now"
        if isinstance(seats, int) and seats > 0 else "Seats are open right now"
    )
    short = isinstance(seats, int) and 0 < seats < people
    subject = f"Seats are open: {title}, {dates}"

    lines = [
        f"Hi {first},",
        "",
        f"Good news: a seat has opened on {title} ({dates}), the date you asked us to watch.",
        f"{seats_line}. Seats go to whoever books first, so book soon if you'd like to go.",
    ]
    if short:
        lines.append(f"You asked for {people}; there {'is' if seats == 1 else 'are'} {seats} for now.")
    lines += [
        "",
        f"Book here: {book_url}",
        "",
        f"Questions? WhatsApp {PHONE_DISPLAY} or reply to this email.",
        "",
        "Team Living The Adventure",
        ADDRESS,
        "",
        "You're getting this one email because you tapped \"Notify me\" on this trip date.",
    ]
    text = "\n".join(lines)

    e = html.escape
    short_html = (
        f'<p style="margin:10px 0 0;font-size:14px;line-height:1.6;color:#92400e;">You asked for {int(people)}; '
        f'there {"is" if seats == 1 else "are"} {int(seats)} for now.</p>' if short else ""
    )
    html_body = f"""<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{e(subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;">{e(seats_line)} on {e(title)}.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e4e4e7;">
  <tr><td style="background:#0a0a0a;padding:22px 28px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td style="color:#ffffff;font-size:17px;font-weight:700;letter-spacing:0.3px;">Living The Adventure</td>
      <td align="right"><span style="display:inline-block;border:1px solid rgba(255,255,255,0.6);border-radius:999px;padding:4px 12px;color:#ffffff;font-size:11px;font-weight:600;letter-spacing:1px;">SEATS OPEN</span></td>
    </tr></table>
  </td></tr>
  <tr><td style="padding:28px 28px 8px;">
    <p style="margin:0;font-size:15px;color:#3f3f46;">Hi {e(first)},</p>
    <p style="margin:10px 0 0;font-size:15px;line-height:1.6;color:#3f3f46;">Good news: a seat has opened on the date you asked us to watch.</p>
    <h1 style="margin:20px 0 0;font-size:22px;line-height:1.25;color:#111111;">{e(title)}</h1>
    <p style="margin:6px 0 0;font-size:15px;color:#111111;font-weight:600;">{e(dates)}</p>
    <p style="margin:14px 0 0;font-size:14px;line-height:1.6;color:#3f3f46;"><strong style="color:#15803d;">{e(seats_line)}.</strong> Seats go to whoever books first, so book soon if you'd like to go.</p>
    {short_html}
  </td></tr>
  <tr><td style="padding:20px 28px 26px;">
    <a href="{e(book_url)}" style="display:inline-block;margin:4px 6px 4px 0;padding:12px 24px;border-radius:999px;font-size:14px;font-weight:600;text-decoration:none;background:#111111;color:#ffffff;">Book your seat</a>
    <a href="{wa_url}" style="display:inline-block;margin:4px 6px 4px 0;padding:12px 20px;border-radius:999px;font-size:14px;font-weight:600;text-decoration:none;background:#ffffff;color:#111111;border:1px solid #d4d4d8;">WhatsApp us</a>
  </td></tr>
  <tr><td style="background:#fafafa;border-top:1px solid #e4e4e7;padding:18px 28px;font-size:12px;line-height:1.6;color:#71717a;">
    You're getting this one email because you tapped "Notify me" on this trip date.<br>
    Questions? Reply to this email or WhatsApp <a href="{wa_url}" style="color:#111111;">{PHONE_DISPLAY}</a>.<br>
    Living The Adventure · {e(ADDRESS)}
  </td></tr>
</table>
</td></tr>
</table>
</body>
</html>"""
    return subject, text, html_body
