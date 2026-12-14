"""Pre-departure reminder email: the same details as the WhatsApp message on
the Trip calendar (pickup, time, coordinator, what to carry), for one booking.
"""
from __future__ import annotations

import html
from datetime import datetime
from typing import Optional
from urllib.parse import quote

from schedule.booking_window import is_night_before
from payment.service.booking_email import (
    ADDRESS, PHONE_DISPLAY, SITE_URL, WHATSAPP_NUMBER, format_datetime,
)


def _dt(value) -> Optional[datetime]:
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00")[:19])
    except ValueError:
        return None


def _people(count) -> str:
    count = int(count or 1)
    return f"{count} {'person' if count == 1 else 'people'}"


def pickup_for(trip: dict, row: dict) -> Optional[dict]:
    return next((p for p in trip.get("pickups", []) if str(p.get("pickup_uuid")) == str(row.get("pickup_uuid"))), None)


def _trip_dates(trip: dict) -> str:
    start, end = _dt(trip.get("start_datetime")), _dt(trip.get("end_datetime"))
    if not start:
        return "Date to be confirmed"
    first = f"{start.strftime('%a')}, {start.day} {start.strftime('%b %Y')}"
    if end and end.date() != start.date():
        return f"{start.strftime('%a')}, {start.day} {start.strftime('%b')} to {end.strftime('%a')}, {end.day} {end.strftime('%b %Y')}"
    return first


def build_reminder_email(trip: dict, row: dict) -> tuple[str, str, str]:
    """Return (subject, plain_text, html) for one booking on a departure."""
    sheet = trip.get("sheet") or {}
    title = trip.get("event_title") or "your trip"
    name = (row.get("name") or "").split(" ")[0] or "Explorer"
    dates = _trip_dates(trip)
    pickup = pickup_for(trip, row)

    details: list[tuple[str, str]] = [("Trip dates", dates)]
    if pickup:
        details.append(("Pickup point", ", ".join(x for x in (pickup.get("pickup_point"), pickup.get("city_name")) if x)))
        when = format_datetime(pickup.get("pickup_datetime"), "Shared by your coordinator")
        p_dt, s_dt = _dt(pickup.get("pickup_datetime")), _dt(trip.get("start_datetime"))
        if is_night_before(p_dt, s_dt):
            when += " (the night before)"
        details.append(("Pickup time", when))
        if sheet.get("reporting_minutes"):
            details.append(("Please arrive", f"{sheet['reporting_minutes']} minutes early"))
        note = (sheet.get("pickup_notes") or {}).get(str(pickup.get("pickup_uuid")))
        if note:
            details.append(("Meeting spot", note))
        if pickup.get("address"):
            details.append(("Address", pickup["address"]))
    details.append(("Booked for", _people(row.get("people"))))
    if row.get("traveller_name"):  # booked by a travel partner for someone else
        details.append(("Participant", row["traveller_name"]))

    team: list[tuple[str, str]] = []
    if sheet.get("coordinator_name"):
        team.append(("Trip coordinator", " · ".join(x for x in (sheet["coordinator_name"], sheet.get("coordinator_phone")) if x)))
    if sheet.get("second_coordinator_name"):
        team.append(("Co-coordinator", " · ".join(x for x in (sheet["second_coordinator_name"], sheet.get("second_coordinator_phone")) if x)))
    if sheet.get("vehicle_details"):
        team.append(("Vehicle", sheet["vehicle_details"]))
    if sheet.get("driver_name") or sheet.get("driver_phone"):
        team.append(("Driver", " · ".join(x for x in (sheet.get("driver_name"), sheet.get("driver_phone")) if x)))
    if sheet.get("emergency_contact"):
        team.append(("Emergency", sheet["emergency_contact"]))

    carry = (sheet.get("things_to_carry") or "").strip()
    instructions = (sheet.get("instructions") or "").strip()
    map_url = pickup.get("map_url") if pickup else None
    event_url = f"{SITE_URL}/eventDetails/{trip.get('event_internal_id') or ''}"
    wa_url = f"https://wa.me/{WHATSAPP_NUMBER}?text={quote(f'Hi Living The Adventure, about my trip {title} on {dates}.')}"

    subject = f"Trip reminder: {title}, {dates}"

    # ---------------- plain text ----------------
    lines = [f"Hi {name},", "", f"Your trip {title} is coming up. Here is everything you need.", ""]
    lines += [f"{k}: {v}" for k, v in details]
    if map_url:
        lines.append(f"Map: {map_url}")
    if team:
        lines += [""] + [f"{k}: {v}" for k, v in team]
    if carry:
        lines += ["", "Please carry:", carry]
    if instructions:
        lines += ["", "Important:", instructions]
    lines += [
        "", "Please carry a government photo ID for every traveller.",
        f"Trip page: {event_url}",
        f"Questions? WhatsApp {PHONE_DISPLAY} or reply to this email.",
        "", "See you soon,", "Team Living The Adventure", ADDRESS,
    ]
    text = "\n".join(lines)

    # ---------------- HTML ----------------
    def rows(items):
        return "".join(
            '<tr>'
            f'<td style="padding:10px 0;border-bottom:1px solid #e4e4e7;font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#71717a;width:38%;vertical-align:top;">{html.escape(k)}</td>'
            f'<td style="padding:10px 0;border-bottom:1px solid #e4e4e7;font-size:14px;color:#111111;font-weight:600;vertical-align:top;">{html.escape(v)}</td>'
            '</tr>'
            for k, v in items
        )

    def block(heading, body):
        safe = html.escape(body).replace("\n", "<br>")
        return (
            f'<tr><td style="padding:18px 28px 0;"><p style="margin:0 0 6px;font-size:14px;font-weight:700;color:#111111;">{heading}</p>'
            f'<p style="margin:0;font-size:13px;line-height:1.7;color:#3f3f46;">{safe}</p></td></tr>'
        )

    button = ('<a href="{href}" style="display:inline-block;margin:4px 6px 4px 0;padding:11px 20px;border-radius:999px;'
              'font-size:13px;font-weight:600;text-decoration:none;{style}">{label}</a>')
    buttons = []
    if map_url:
        buttons.append(button.format(href=html.escape(map_url), style="background:#111111;color:#ffffff;", label="Pickup on the map"))
    buttons.append(button.format(href=wa_url, style="background:#ffffff;color:#111111;border:1px solid #d4d4d8;", label="WhatsApp us"))

    team_html = (
        f'<tr><td style="padding:18px 28px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">{rows(team)}</table></td></tr>'
        if team else ""
    )
    location = f'<p style="margin:6px 0 0;font-size:14px;color:#71717a;">{html.escape(trip["event_location"])}</p>' if trip.get("event_location") else ""

    html_body = f"""<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{html.escape(subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;">Pickup, time and what to carry for {html.escape(title)}.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e4e4e7;">
  <tr><td style="background:#0a0a0a;padding:22px 28px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td style="color:#ffffff;font-size:17px;font-weight:700;letter-spacing:0.3px;">Living The Adventure</td>
      <td align="right"><span style="display:inline-block;border:1px solid rgba(255,255,255,0.6);border-radius:999px;padding:4px 12px;color:#ffffff;font-size:11px;font-weight:600;letter-spacing:1px;">TRIP REMINDER</span></td>
    </tr></table>
  </td></tr>
  <tr><td style="padding:28px 28px 8px;">
    <p style="margin:0;font-size:15px;color:#3f3f46;">Hi {html.escape(name)},</p>
    <p style="margin:10px 0 0;font-size:15px;line-height:1.6;color:#3f3f46;">Your trip is coming up. Here is everything you need for the day.</p>
    <h1 style="margin:20px 0 0;font-size:22px;line-height:1.25;color:#111111;">{html.escape(title)}</h1>
    {location}
  </td></tr>
  <tr><td style="padding:12px 28px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">{rows(details)}</table></td></tr>
  {team_html}
  {block("Please carry", carry) if carry else ""}
  {block("Important", instructions) if instructions else ""}
  {block("Don't forget", "A government photo ID for every traveller.")}
  <tr><td style="padding:22px 28px 26px;">{''.join(buttons)}</td></tr>
  <tr><td style="background:#fafafa;border-top:1px solid #e4e4e7;padding:18px 28px;font-size:12px;line-height:1.6;color:#71717a;">
    Questions? Reply to this email or WhatsApp <a href="{wa_url}" style="color:#111111;">{PHONE_DISPLAY}</a>.<br>
    Living The Adventure · {ADDRESS}<br>
    <a href="{event_url}" style="color:#71717a;">Trip page</a>
  </td></tr>
</table>
</td></tr>
</table>
</body>
</html>"""
    return subject, text, html_body
