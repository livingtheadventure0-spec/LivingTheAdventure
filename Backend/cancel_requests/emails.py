"""Emails for cancel requests: one to the team when a customer asks, and one
to the customer when the team approves or declines. Sending never raises.
"""
from __future__ import annotations

import html
import logging
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import make_msgid, parseaddr
from typing import Optional

from payment.service.booking_email import ADDRESS, CONTACT_EMAIL, PHONE_DISPLAY, SITE_URL, WHATSAPP_NUMBER, _smtp_settings
from seat_alerts.email import display_title, trip_dates

logger = logging.getLogger(__name__)
ADMIN_URL = "https://admin.livingtheadventure.in"


def rupees(value) -> str:
    amount = float(value or 0)
    text = f"{amount:,.2f}".rstrip("0").rstrip(".")
    return f"₹{text}"


def send(to: str, subject: str, text: str, html_body: str) -> bool:
    """Send one email. Returns True if it went out."""
    to = (to or "").strip()
    settings = _smtp_settings()
    if not to or not settings["user"] or not settings["password"]:
        logger.info("Cancel request email to %r skipped (no address or SMTP not set up)", to)
        return False
    try:
        from_addr = parseaddr(settings["from"])[1] or settings["user"]
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = settings["from"]
        msg["To"] = to
        msg["Reply-To"] = CONTACT_EMAIL
        msg["Message-ID"] = make_msgid(domain=from_addr.split("@")[-1] or "livingtheadventure.in")
        msg.set_content(text)
        msg.add_alternative(html_body, subtype="html")
        context = ssl.create_default_context()
        if settings["port"] == 465:
            with smtplib.SMTP_SSL(settings["host"], settings["port"], context=context, timeout=15) as server:
                server.login(settings["user"], settings["password"])
                server.send_message(msg, from_addr=from_addr, to_addrs=[to])
        else:
            with smtplib.SMTP(settings["host"], settings["port"], timeout=15) as server:
                server.starttls(context=context)
                server.login(settings["user"], settings["password"])
                server.send_message(msg, from_addr=from_addr, to_addrs=[to])
        return True
    except Exception:  # noqa: BLE001
        logger.exception("Cancel request email to %s failed", to)
        return False


def _page(subject: str, preheader: str, badge: str, body_html: str, button: Optional[tuple[str, str]] = None) -> str:
    e = html.escape
    wa_url = f"https://wa.me/{WHATSAPP_NUMBER}"
    btn = (
        f'<tr><td style="padding:6px 28px 26px;"><a href="{e(button[1])}" style="display:inline-block;padding:12px 24px;border-radius:999px;'
        f'font-size:14px;font-weight:600;text-decoration:none;background:#111111;color:#ffffff;">{e(button[0])}</a></td></tr>'
        if button else ""
    )
    return f"""<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{e(subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;">{e(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e4e4e7;">
  <tr><td style="background:#0a0a0a;padding:22px 28px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td style="color:#ffffff;font-size:17px;font-weight:700;letter-spacing:0.3px;">Living The Adventure</td>
      <td align="right"><span style="display:inline-block;border:1px solid rgba(255,255,255,0.6);border-radius:999px;padding:4px 12px;color:#ffffff;font-size:11px;font-weight:600;letter-spacing:1px;">{e(badge)}</span></td>
    </tr></table>
  </td></tr>
  {body_html}
  {btn}
  <tr><td style="background:#fafafa;border-top:1px solid #e4e4e7;padding:18px 28px;font-size:12px;line-height:1.6;color:#71717a;">
    Questions? Reply to this email or WhatsApp <a href="{wa_url}" style="color:#111111;">{PHONE_DISPLAY}</a>.<br>
    Living The Adventure · {e(ADDRESS)}
  </td></tr>
</table>
</td></tr>
</table>
</body>
</html>"""


def _rows(items) -> str:
    e = html.escape
    cells = "".join(
        '<tr>'
        f'<td style="padding:10px 0;border-bottom:1px solid #e4e4e7;font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#71717a;width:38%;vertical-align:top;">{e(k)}</td>'
        f'<td style="padding:10px 0;border-bottom:1px solid #e4e4e7;font-size:14px;color:#111111;font-weight:600;vertical-align:top;">{e(v)}</td>'
        '</tr>'
        for k, v in items if v
    )
    return f'<tr><td style="padding:8px 28px 18px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">{cells}</table></td></tr>'


def team_email(r: dict) -> tuple[str, str, str]:
    """To the team: a customer asked to cancel."""
    title = display_title(r["event_title"])
    subject = f"Cancel request: {r['customer_name'] or 'A customer'}, {title}"
    items = [
        ("Customer", " · ".join(x for x in (r["customer_name"], r["customer_phone"]) if x)),
        ("Trip", f"{title}, {trip_dates(r['start_datetime'], r['end_datetime'])}"),
        ("Days before trip", str(r["days_before"]) if r["days_before"] is not None else None),
        ("Paid", rupees(r["amount_paid"])),
        ("Policy refund", f"{rupees(r['policy_refund'])} ({r['policy_percent']}%)" if r["policy_percent"] is not None else "This trip has its own rules: see its trip page"),
        ("Reason", " · ".join(x for x in (r["reason"], r["details"]) if x)),
    ]
    text = "\n".join([f"{k}: {v}" for k, v in items if v] + ["", f"Decide in admin: {ADMIN_URL}/admin/cancel-requests"])
    body = (
        '<tr><td style="padding:28px 28px 4px;"><p style="margin:0;font-size:15px;line-height:1.6;color:#3f3f46;">'
        "A customer asked to cancel their booking from the website. Approve (with the refund) or decline it in admin.</p></td></tr>"
        + _rows(items)
    )
    return subject, text, _page(subject, "A customer asked to cancel a booking.", "CANCEL REQUEST", body, ("Open cancel requests", f"{ADMIN_URL}/admin/cancel-requests"))


def customer_email(r: dict, approved: bool) -> tuple[str, str, str]:
    """To the customer: the team's decision."""
    title = display_title(r["event_title"])
    first = (r["customer_name"] or "").split(" ")[0] or "Explorer"
    dates = trip_dates(r["start_datetime"], r["end_datetime"])
    note = (r.get("team_note") or "").strip()
    refund = float(r.get("refund_amount") or 0)
    e = html.escape

    if approved:
        subject = f"Booking cancelled: {title}"
        lead = f"As you asked, we've cancelled your booking for {title} ({dates})."
        money_line = (
            f"We've refunded {rupees(refund)} to the way you paid. It usually shows in 5–7 working days."
            if refund > 0 else "Under our refund policy there's no refund for this booking."
        )
        badge = "CANCELLED"
    else:
        subject = f"About your cancel request: {title}"
        lead = f"We looked at your request to cancel {title} ({dates}), and we couldn't cancel it this time. Your booking is still on."
        money_line = ""
        badge = "BOOKING STILL ON"

    lines = [f"Hi {first},", "", lead]
    if money_line:
        lines.append(money_line)
    if note:
        lines += ["", f"Note from our team: {note}"]
    lines += ["", f"Your bookings: {SITE_URL}/profile", "", "Team Living The Adventure"]
    text = "\n".join(lines)

    body = (
        f'<tr><td style="padding:28px 28px 8px;"><p style="margin:0;font-size:15px;color:#3f3f46;">Hi {e(first)},</p>'
        f'<p style="margin:10px 0 0;font-size:15px;line-height:1.6;color:#3f3f46;">{e(lead)}</p>'
        + (f'<p style="margin:12px 0 0;font-size:15px;line-height:1.6;color:#111111;font-weight:600;">{e(money_line)}</p>' if money_line else "")
        + (f'<div style="margin:16px 0 0;padding:12px 14px;background:#f4f4f5;border-left:3px solid #111111;border-radius:6px;font-size:14px;line-height:1.6;color:#3f3f46;">'
           f'<strong style="color:#111111;">Note from our team</strong><br>{e(note).replace(chr(10), "<br>")}</div>' if note else "")
        + "</td></tr>"
    )
    return subject, text, _page(subject, lead, badge, body, ("See your bookings", f"{SITE_URL}/profile"))
