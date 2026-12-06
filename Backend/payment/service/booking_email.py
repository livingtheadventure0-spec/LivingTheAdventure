"""Booking confirmation email, sent from info@livingtheadventure.in after payment.

Mail server settings come from environment variables (same ones the OTP email uses):

    SMTP_HOST=smtp.hostinger.com
    SMTP_PORT=465                      # 465 = SSL, 587 = STARTTLS
    SMTP_USER=info@livingtheadventure.in
    SMTP_PASS=<mailbox password>
    SMTP_FROM=Living The Adventure <info@livingtheadventure.in>
    BOOKING_EMAIL_BCC=info@livingtheadventure.in   # optional copy for the team ("" to turn off)

If SMTP_USER / SMTP_PASS are missing, nothing is sent (the email is only logged).
Sending never raises: a mail problem must never break a confirmed booking.
"""

from __future__ import annotations

import html
import logging
import os
import smtplib
import ssl
from datetime import datetime
from email.message import EmailMessage
from email.utils import formataddr, make_msgid, parseaddr
from urllib.parse import quote

logger = logging.getLogger(__name__)

SITE_URL = "https://www.livingtheadventure.in"
CONTACT_EMAIL = "info@livingtheadventure.in"
PHONE_DISPLAY = "+91 93077 85807"
WHATSAPP_NUMBER = "919307785807"
ADDRESS = "Benkar Nagar, Dhayari, Pune, Maharashtra 411041"


# ------------------------------------------------------------------
# Formatting helpers
# ------------------------------------------------------------------

def _parse_dt(value):
    if not value:
        return None
    if isinstance(value, datetime):
        return value
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None


def format_datetime(value, fallback="To be confirmed"):
    dt = _parse_dt(value)
    if not dt:
        return str(value) if value else fallback
    hour = dt.strftime("%I").lstrip("0") or "12"
    return f"{dt.strftime('%a')}, {dt.day} {dt.strftime('%b %Y')}, {hour}:{dt.strftime('%M %p')}"


def _due_date(value) -> str:
    try:
        return datetime.fromisoformat(str(value)).strftime("%a, %d %b %Y")
    except (TypeError, ValueError):
        return "before the trip"


def format_money(amount, currency="INR"):
    try:
        value = float(amount or 0)
    except (TypeError, ValueError):
        value = 0.0
    whole = value.is_integer()
    if (currency or "INR") == "INR":
        # Indian digit grouping: 1,23,456
        integer = int(abs(value))
        text = str(integer)
        if len(text) > 3:
            head, tail = text[:-3], text[-3:]
            groups = []
            while len(head) > 2:
                groups.insert(0, head[-2:])
                head = head[:-2]
            if head:
                groups.insert(0, head)
            text = ",".join(groups + [tail])
        if not whole:
            text += f"{abs(value) - integer:.2f}"[1:]
        return f"{'-' if value < 0 else ''}₹{text}"
    return f"{currency} {value:,.2f}"


def _people(count):
    count = int(count or 1)
    return f"{count} {'person' if count == 1 else 'people'}"


# ------------------------------------------------------------------
# Email content
# ------------------------------------------------------------------

def build_booking_email(details: dict) -> tuple[str, str, str]:
    """Return (subject, plain_text, html) for a confirmed booking."""
    e = {k: html.escape(str(v)) if isinstance(v, str) else v for k, v in details.items()}
    title = details.get("event_title") or "your adventure"
    name = (details.get("first_name") or "").strip() or "Explorer"
    reference = str(details.get("booking_id"))
    short_ref = reference.split("-")[0].upper()
    currency = details.get("currency") or "INR"
    people = int(details.get("number_of_people") or 1)

    pickup = ", ".join(x for x in [details.get("pickup_point"), details.get("pickup_city")] if x) or "Shared before the trip"
    pickup_time = format_datetime(details.get("pickup_datetime"), "Shared on WhatsApp before the trip")
    departure = format_datetime(details.get("start_datetime"))
    ret = format_datetime(details.get("end_datetime"))

    event_url = f"{SITE_URL}/eventDetails/{details.get('event_page_id') or details.get('event_id') or ''}"
    profile_url = f"{SITE_URL}/profile"
    maps_url = f"https://www.google.com/maps/search/?api=1&query={quote(pickup)}" if details.get("pickup_point") else None
    wa_text = f"Hi Living The Adventure, about my booking for {title}. Booking reference: {reference}"
    whatsapp_url = f"https://wa.me/{WHATSAPP_NUMBER}?text={quote(wa_text)}"

    price_rows = []
    if float(details.get("price_per_person") or 0) > 0:
        subtotal = details.get("subtotal") or float(details["price_per_person"]) * people
        price_rows.append((f"{format_money(details['price_per_person'], currency)} × {_people(people)}", format_money(subtotal, currency)))
    if float(details.get("discount_amount") or 0) > 0:
        label = details.get("discount_label") or "Discount"
        price_rows.append((label, f"- {format_money(details['discount_amount'], currency)}"))
    if float(details.get("coupon_discount") or 0) > 0:
        price_rows.append((f"Code {details.get('coupon_code') or ''}".strip(), f"- {format_money(details['coupon_discount'], currency)}"))
    total = format_money(details.get("final_amount"), currency)

    # Pay part now, rest later: say what was paid and what's left.
    part = details.get("payment_plan") == "PART" and float(details.get("advance_amount") or 0) > 0
    total_label = "Trip total" if part else "Total paid"
    part_rows = []
    balance_line = ""
    if part:
        advance = float(details["advance_amount"])
        balance = max(float(details.get("final_amount") or 0) - advance, 0)
        due_text = _due_date(details.get("balance_due_by"))
        part_rows = [("Paid now", format_money(advance, currency)), (f"Balance due by {due_text}", format_money(balance, currency))]
        balance_line = f"Please pay the balance of {format_money(balance, currency)} by {due_text} from your profile ({profile_url})."

    subject = f"Booking confirmed: {title} ({short_ref})"

    # ---------------- plain text ----------------
    lines = [
        f"Hi {name},",
        "",
        f"Your booking for {title} is confirmed. Thank you for choosing Living The Adventure!",
        "",
        f"Booking reference: {reference}",
        f"Departure: {departure}",
        f"Return: {ret}",
        f"Pickup point: {pickup}",
        f"Pickup time: {pickup_time}",
        f"Travellers: {_people(people)}",
    ]
    lines += [f"{label}: {value}" for label, value in price_rows]
    lines += [
        f"{total_label}: {total}",
        *[f"{label}: {value}" for label, value in part_rows],
        *(["", balance_line] if balance_line else []),
        "",
        "Before you go:",
        "- Reach the pickup point 15 minutes before the pickup time.",
        "- Carry a valid government photo ID for every traveller.",
        "- Your ticket can be downloaded any time from your profile.",
        "",
        f"View your booking and download your ticket: {profile_url}",
        f"Event details: {event_url}",
        f"Questions? WhatsApp {PHONE_DISPLAY} or reply to this email.",
        "",
        "See you on the trail,",
        "Team Living The Adventure",
        ADDRESS,
    ]
    text = "\n".join(lines)

    # ---------------- HTML ----------------
    def row(label, value):
        return (
            '<tr>'
            f'<td style="padding:10px 0;border-bottom:1px solid #e4e4e7;font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#71717a;width:38%;vertical-align:top;">{html.escape(label)}</td>'
            f'<td style="padding:10px 0;border-bottom:1px solid #e4e4e7;font-size:14px;color:#111111;font-weight:600;vertical-align:top;">{html.escape(value)}</td>'
            '</tr>'
        )

    def money_row(label, value):
        return (
            '<tr>'
            f'<td style="padding:4px 0;font-size:14px;color:#3f3f46;">{html.escape(label)}</td>'
            f'<td style="padding:4px 0;font-size:14px;color:#111111;text-align:right;">{html.escape(value)}</td>'
            '</tr>'
        )

    button = (
        '<a href="{href}" style="display:inline-block;margin:4px 6px 4px 0;padding:11px 20px;border-radius:999px;'
        'font-size:13px;font-weight:600;text-decoration:none;{style}">{label}</a>'
    )
    primary = 'background:#111111;color:#ffffff;'
    secondary = 'background:#ffffff;color:#111111;border:1px solid #d4d4d8;'
    buttons = [
        button.format(href=profile_url, style=primary, label="View booking &amp; ticket"),
        button.format(href=whatsapp_url, style=secondary, label="WhatsApp us"),
    ]
    if maps_url:
        buttons.append(button.format(href=maps_url, style=secondary, label="Pickup directions"))

    location = f'<p style="margin:6px 0 0;font-size:14px;color:#71717a;">{e["event_location"]}</p>' if details.get("event_location") else ""

    html_body = f"""<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{html.escape(subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;">Your booking for {html.escape(title)} is confirmed. Reference {html.escape(short_ref)}.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e4e4e7;">
  <tr><td style="background:#0a0a0a;padding:22px 28px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td style="color:#ffffff;font-size:17px;font-weight:700;letter-spacing:0.3px;">Living The Adventure</td>
      <td align="right"><span style="display:inline-block;border:1px solid rgba(255,255,255,0.6);border-radius:999px;padding:4px 12px;color:#ffffff;font-size:11px;font-weight:600;letter-spacing:1px;">CONFIRMED</span></td>
    </tr></table>
  </td></tr>
  <tr><td style="padding:28px 28px 8px;">
    <p style="margin:0;font-size:15px;color:#3f3f46;">Hi {html.escape(name)},</p>
    <p style="margin:10px 0 0;font-size:15px;line-height:1.6;color:#3f3f46;">Your booking is confirmed. Thank you for choosing us, we can't wait to see you!</p>
    <p style="margin:24px 0 0;font-size:11px;letter-spacing:1.5px;text-transform:uppercase;color:#71717a;font-weight:700;">Your adventure</p>
    <h1 style="margin:6px 0 0;font-size:22px;line-height:1.25;color:#111111;">{html.escape(title)}</h1>
    {location}
  </td></tr>
  <tr><td style="padding:12px 28px 0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      {row("Departure", departure)}
      {row("Return", ret)}
      {row("Pickup point", pickup)}
      {row("Pickup time", pickup_time)}
      {row("Travellers", _people(people))}
    </table>
  </td></tr>
  <tr><td style="padding:18px 28px 0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;border-radius:10px;padding:14px 16px;">
      {''.join(money_row(label, value) for label, value in price_rows)}
      <tr>
        <td style="padding:10px 0 2px;border-top:1px solid #e4e4e7;font-size:15px;font-weight:700;color:#111111;">{total_label}</td>
        <td style="padding:10px 0 2px;border-top:1px solid #e4e4e7;font-size:20px;font-weight:700;color:#111111;text-align:right;">{html.escape(total)}</td>
      </tr>
      {''.join(money_row(label, value) for label, value in part_rows)}
    </table>
    {f'<p style="margin:12px 0 0;padding:10px 12px;background:#fff7e6;border-radius:8px;font-size:13px;line-height:1.5;color:#7a4b00;">{html.escape(balance_line.split(" from your profile")[0])} from <a href="{profile_url}" style="color:#7a4b00;font-weight:700;">your profile</a>.</p>' if balance_line else ''}
    <p style="margin:12px 0 0;font-size:12px;color:#71717a;">Booking reference: <span style="font-family:Menlo,Consolas,monospace;color:#111111;">{html.escape(reference)}</span></p>
  </td></tr>
  <tr><td style="padding:22px 28px 4px;">{''.join(buttons)}</td></tr>
  <tr><td style="padding:18px 28px 26px;">
    <p style="margin:0 0 8px;font-size:14px;font-weight:700;color:#111111;">Before you go</p>
    <ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.7;color:#3f3f46;">
      <li>Reach the pickup point 15 minutes before the pickup time.</li>
      <li>Carry a valid government photo ID for every traveller.</li>
      <li>Download your ticket any time from <a href="{profile_url}" style="color:#111111;">your profile</a>.</li>
    </ul>
  </td></tr>
  <tr><td style="background:#fafafa;border-top:1px solid #e4e4e7;padding:18px 28px;font-size:12px;line-height:1.6;color:#71717a;">
    Questions? Reply to this email or WhatsApp <a href="{whatsapp_url}" style="color:#111111;">{PHONE_DISPLAY}</a>.<br>
    Living The Adventure · {ADDRESS}<br>
    <a href="{SITE_URL}" style="color:#71717a;">livingtheadventure.in</a>
  </td></tr>
</table>
</td></tr>
</table>
</body>
</html>"""
    return subject, text, html_body


# ------------------------------------------------------------------
# Sending
# ------------------------------------------------------------------

def _smtp_settings():
    user = os.getenv("SMTP_USER", "")
    return {
        "host": os.getenv("SMTP_HOST", "smtp.hostinger.com"),
        "port": int(os.getenv("SMTP_PORT", "465")),
        "user": user,
        "password": os.getenv("SMTP_PASS", ""),
        "from": os.getenv("SMTP_FROM") or formataddr(("Living The Adventure", user or CONTACT_EMAIL)),
        "bcc": os.getenv("BOOKING_EMAIL_BCC", CONTACT_EMAIL),
    }


def send_booking_confirmation(details: dict) -> bool:
    """Send the confirmation email. Returns True if sent. Never raises."""
    try:
        to_email = (details.get("email") or "").strip()
        settings = _smtp_settings()
        if not to_email and not settings["bcc"]:
            logger.info("Booking %s: no email address, confirmation not sent", details.get("booking_id"))
            return False

        subject, text, html_body = build_booking_email(details)

        if not settings["user"] or not settings["password"]:
            logger.warning("Booking %s: SMTP not configured, confirmation email skipped", details.get("booking_id"))
            return False

        from_addr = parseaddr(settings["from"])[1] or settings["user"]
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = settings["from"]
        msg["To"] = to_email or settings["bcc"]
        msg["Reply-To"] = CONTACT_EMAIL
        msg["Message-ID"] = make_msgid(domain=from_addr.split("@")[-1] or "livingtheadventure.in")
        msg.set_content(text)
        msg.add_alternative(html_body, subtype="html")

        recipients = [r for r in {to_email, settings["bcc"]} if r]

        context = ssl.create_default_context()
        if settings["port"] == 465:
            with smtplib.SMTP_SSL(settings["host"], settings["port"], context=context, timeout=15) as server:
                server.login(settings["user"], settings["password"])
                server.send_message(msg, from_addr=from_addr, to_addrs=recipients)
        else:
            with smtplib.SMTP(settings["host"], settings["port"], timeout=15) as server:
                server.starttls(context=context)
                server.login(settings["user"], settings["password"])
                server.send_message(msg, from_addr=from_addr, to_addrs=recipients)

        logger.info("Booking %s: confirmation email sent to %s", details.get("booking_id"), ", ".join(recipients))
        return True
    except Exception:  # noqa: BLE001 - email must never break the booking
        logger.exception("Booking %s: confirmation email failed", details.get("booking_id"))
        return False
