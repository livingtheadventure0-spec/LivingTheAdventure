"""WhatsApp booking confirmations, through AiSensy (an official Meta partner) or
straight through Meta's WhatsApp Cloud API.

Which one: AiSensy when AISENSY_API_KEY is set (or WHATSAPP_PROVIDER=aisensy),
Meta when WHATSAPP_TOKEN is set. With neither, the admin card asks for the AiSensy key.

Nothing is sent until BOTH are true:
1. The server has the key(s) (set in Vercel by the owner):
     AiSensy: AISENSY_API_KEY, and optionally AISENSY_CAMPAIGN (default "booking_confirmed"):
              the name of the *live API campaign* in AiSensy that uses the template below.
     Meta:    WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID.
2. The switch in admin (Settings → WhatsApp confirmations) is On.

Meta only lets businesses start a chat with an approved *template*. The template
(default name "booking_confirmed", language "en") must have 6 variables in this order:
    {{1}} first name   {{2}} trip   {{3}} dates   {{4}} people   {{5}} paid   {{6}} booking ID
Sending never raises: a WhatsApp problem must never break a booking.
"""
from __future__ import annotations

import logging
import os
import re
from datetime import datetime, timezone
from typing import Optional

import httpx
from sqlalchemy.orm import Session

from cancel_requests.emails import rupees
from part_payment.model import SiteSetting
from seat_alerts.email import display_title, trip_dates

logger = logging.getLogger(__name__)
KEY = "whatsapp"
GRAPH = "https://graph.facebook.com/v21.0"
AISENSY_URL = "https://backend.aisensy.com/campaign/t1/api/v2"


def provider() -> str:
    """"aisensy" or "meta"."""
    chosen = (os.getenv("WHATSAPP_PROVIDER") or "").strip().lower()
    if chosen in ("aisensy", "meta"):
        return chosen
    if (os.getenv("AISENSY_API_KEY") or "").strip():
        return "aisensy"
    if (os.getenv("WHATSAPP_TOKEN") or "").strip():
        return "meta"
    return "aisensy"


def config() -> dict:
    return {
        "provider": provider(),
        "aisensy_key": (os.getenv("AISENSY_API_KEY") or "").strip(),
        "campaign": (os.getenv("AISENSY_CAMPAIGN") or "booking_confirmed").strip(),
        "token": (os.getenv("WHATSAPP_TOKEN") or "").strip(),
        "phone_number_id": (os.getenv("WHATSAPP_PHONE_NUMBER_ID") or "").strip(),
        "template": (os.getenv("WHATSAPP_TEMPLATE") or "booking_confirmed").strip(),
        "language": (os.getenv("WHATSAPP_TEMPLATE_LANG") or "en").strip(),
    }


def missing() -> list[str]:
    """Names (never values) of the server settings still to add."""
    c = config()
    if c["provider"] == "aisensy":
        return [] if c["aisensy_key"] else ["AISENSY_API_KEY"]
    return [name for name, value in (("WHATSAPP_TOKEN", c["token"]), ("WHATSAPP_PHONE_NUMBER_ID", c["phone_number_id"])) if not value]


def get_settings(db: Session) -> dict:
    row = db.get(SiteSetting, KEY)
    value = row.value if row and isinstance(row.value, dict) else {}
    return {"enabled": bool(value.get("enabled", False))}


def save_settings(db: Session, values: dict, by: Optional[str]) -> dict:
    row = db.get(SiteSetting, KEY)
    if not row:
        row = SiteSetting(key=KEY)
        db.add(row)
    row.value = {**get_settings(db), **values}
    row.updated_by = by
    db.commit()
    return get_settings(db)


def to_number(phone: Optional[str]) -> Optional[str]:
    """WhatsApp wants digits with the country code: 9876543210 -> 919876543210."""
    digits = re.sub(r"\D", "", phone or "").lstrip("0")
    if len(digits) == 10:
        digits = "91" + digits
    return digits if 11 <= len(digits) <= 15 else None


def _clean(text: str) -> str:
    # Template variables can't hold new lines, tabs or 4+ spaces in a row.
    return re.sub(r"\s+", " ", str(text or "")).strip()[:200] or "-"


def confirmation_params(details: dict) -> list[str]:
    people = int(details.get("number_of_people") or 1)
    total = details.get("final_amount")
    if details.get("payment_plan") == "PART" and details.get("advance_amount"):
        due = details.get("balance_due_by")
        left = float(total or 0) - float(details["advance_amount"] or 0)
        paid = f"{rupees(details['advance_amount'])} (rest {rupees(left)}{' by ' + due if due else ''})"
    else:
        paid = rupees(total)
    return [
        _clean((details.get("first_name") or "").split(" ")[0] or "Explorer"),
        _clean(display_title(details.get("event_title")) or "your trip"),
        _clean(trip_dates(details.get("start_datetime"), details.get("end_datetime"))),
        _clean(f"{people} {'person' if people == 1 else 'people'}"),
        _clean(paid),
        _clean(str(details.get("booking_id") or "").split("-")[0].upper()),
    ]


# What's saved on the booking (anything else is the reason it wasn't sent):
SENT = "SENT"  # Meta took the message
ACCEPTED = "ACCEPTED"  # AiSensy took it and delivers it afterwards
UNCLEAR = "UNCLEAR"  # no clear answer: the message may or may not have gone

# Errors from before the request left our server, so nothing was sent.
NOT_REACHED = (httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout)


def _answer(r):
    """The reply as data, or None when it isn't JSON (an error web page, for example)."""
    try:
        return r.json() if r.content else {}
    except ValueError:
        return None


def _unclear(r) -> bool:
    """True when the reply doesn't tell us whether the message went: empty or
    unreadable, or a gateway that gave up waiting."""
    if r.status_code in (502, 504):
        return True
    data = _answer(r)
    return r.status_code < 400 and not (data and isinstance(data, dict))


def _send_aisensy(c: dict, to: str, params: list[str]) -> tuple[str, str]:
    """AiSensy "API campaign": the campaign picks the approved template; we send its 6 values."""
    unclear = UNCLEAR, "AiSensy's answer was unclear. Check AiSensy before sending again, it may have gone"
    body = {
        "apiKey": c["aisensy_key"],
        "campaignName": c["campaign"],
        "destination": f"+{to}",
        "userName": params[0] if params else "Customer",
        "templateParams": params,
        "source": "Website booking",
    }
    try:
        r = httpx.post(AISENSY_URL, json=body, timeout=10)
    except NOT_REACHED as exc:
        logger.warning("AiSensy send failed: %s", exc.__class__.__name__)
        return "", "Couldn't reach AiSensy"
    except Exception as exc:  # noqa: BLE001 - a timeout after sending, for example
        logger.warning("AiSensy answer missing: %s", exc.__class__.__name__)
        return unclear
    if _unclear(r):
        logger.warning("AiSensy answer unclear: %s", r.status_code)
        return unclear
    data = _answer(r)
    if r.status_code >= 400 or not isinstance(data, dict) or str(data.get("success")).lower() != "true":
        text = ""
        if isinstance(data, dict):
            text = data.get("errorMessage") or data.get("message") or ""
        text = text or f"AiSensy said {r.status_code}"
        logger.warning("AiSensy send refused: %s", text)
        return "", _clean(text)[:180]
    return ACCEPTED, str(data.get("submitted_message_id") or "sent")


def send_template(to: str, params: list[str]) -> tuple[str, str]:
    """Send the confirmation template. Returns (result, message id or a short problem).
    The result is SENT, ACCEPTED or UNCLEAR, or "" when it was not sent."""
    c = config()
    if missing():
        return "", "WhatsApp isn't set up on the server yet"
    if c["provider"] == "aisensy":
        return _send_aisensy(c, to, params)
    unclear = UNCLEAR, "WhatsApp's answer was unclear. Check the phone before sending again, it may have gone"
    body = {
        "messaging_product": "whatsapp",
        "to": to,
        "type": "template",
        "template": {
            "name": c["template"],
            "language": {"code": c["language"]},
            "components": [{"type": "body", "parameters": [{"type": "text", "text": p} for p in params]}],
        },
    }
    try:
        r = httpx.post(
            f"{GRAPH}/{c['phone_number_id']}/messages",
            json=body,
            headers={"Authorization": f"Bearer {c['token']}"},
            timeout=10,
        )
    except NOT_REACHED as exc:
        logger.warning("WhatsApp send failed: %s", exc.__class__.__name__)
        return "", "Couldn't reach WhatsApp"
    except Exception as exc:  # noqa: BLE001 - a timeout after sending, for example
        logger.warning("WhatsApp answer missing: %s", exc.__class__.__name__)
        return unclear
    if _unclear(r):
        logger.warning("WhatsApp answer unclear: %s", r.status_code)
        return unclear
    data = _answer(r)
    if r.status_code >= 400:
        err = (data.get("error") or {}) if isinstance(data, dict) else {}
        text = err.get("error_user_msg") or err.get("message") or f"WhatsApp said {r.status_code}"
        logger.warning("WhatsApp send refused: %s", text)
        return "", _clean(text)[:180]
    msg_id = ((data.get("messages") or [{}])[0] or {}).get("id") or "sent"
    return SENT, msg_id


def send_confirmation(db: Session, booking, phone: Optional[str], details: dict) -> Optional[bool]:
    """Send the booking's WhatsApp confirmation if the switch is on.
    Returns True when it went, False when it didn't or we can't tell, and None when
    not tried (off / not set up). Never raises."""
    try:
        if not get_settings(db)["enabled"] or missing():
            return None
        to = to_number(phone)
        if not to:
            booking.whatsapp_status = "No valid phone number"
            db.commit()
            return False
        result, info = send_template(to, confirmation_params(details))
        booking.whatsapp_sent_at = datetime.now(timezone.utc).replace(tzinfo=None)
        booking.whatsapp_status = result or info
        db.commit()
        return result in (SENT, ACCEPTED)
    except Exception:  # noqa: BLE001 - never break a booking
        logger.exception("WhatsApp confirmation for %s failed", getattr(booking, "booking_id", "?"))
        try:
            db.rollback()
        except Exception:  # noqa: BLE001
            pass
        return False
