"""Admin account recovery ("forgot password / forgot login email").

Security rules:
- Codes only ever go to FIXED places set on the server (ADMIN_RECOVERY_EMAIL,
  ADMIN_RECOVERY_PHONE). Nothing typed on the login page can change where they go.
- 6-digit codes, valid for 10 minutes, at most 5 wrong tries, one use only.
- Only a keyed hash of the email code is stored, never the code itself.
- At most 1 code per minute and 5 per hour.
- A correct code gives a 10-minute, single-use reset pass; the new password is
  checked with the same rules as "Change password".
- Every step is written to the admin logs, and a "password was reset" email is sent.
- Sign-in pauses for 15 minutes after 5 wrong passwords for the same email.

Server settings (Vercel environment variables):
    ADMIN_RECOVERY_EMAIL   where email codes go (default livingtheadventure369@gmail.com)
    SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS / SMTP_FROM   the sending mailbox
    ADMIN_RECOVERY_PHONE   admin mobile in +91XXXXXXXXXX form (for SMS codes)
    TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_VERIFY_SERVICE_SID   SMS via Twilio Verify
SMS stays switched off until all four SMS settings are present.
"""
from __future__ import annotations

import hashlib
import hmac
import logging
import os
import secrets
import smtplib
import ssl
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from email.utils import make_msgid, parseaddr

from fastapi import HTTPException, status
from jose import JWTError, jwt
from sqlalchemy import func
from sqlalchemy.orm import Session

from admin.model.model import Admin, AdminLoginFailure, AdminRecoveryCode
from payment.service.booking_email import _smtp_settings

logger = logging.getLogger(__name__)

DEFAULT_RECOVERY_EMAIL = "livingtheadventure369@gmail.com"
CODE_MINUTES = 10
MAX_TRIES = 5
WAIT_BETWEEN_CODES_SECONDS = 60
MAX_CODES_PER_HOUR = 5
RESET_PASS_MINUTES = 10
LOGIN_MAX_FAILURES = 5
LOGIN_PAUSE_MINUTES = 15
RESET_PURPOSE = "admin_password_reset"


# ------------------------------------------------------------------
# Small helpers
# ------------------------------------------------------------------

def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(value: datetime | None) -> datetime | None:
    """Database times may come back without a timezone; they are UTC."""
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _secret() -> str:
    key = os.getenv("ADMIN_SECRET_KEY")
    if not key:
        raise RuntimeError("ADMIN_SECRET_KEY is not set")
    return key


def _hash_code(code: str) -> str:
    return hmac.new(_secret().encode(), f"recovery:{code}".encode(), hashlib.sha256).hexdigest()


def recovery_email() -> str:
    return (os.getenv("ADMIN_RECOVERY_EMAIL") or DEFAULT_RECOVERY_EMAIL).strip()


def recovery_phone() -> str:
    return (os.getenv("ADMIN_RECOVERY_PHONE") or "").strip()


def sms_enabled() -> bool:
    return bool(
        recovery_phone()
        and os.getenv("TWILIO_ACCOUNT_SID")
        and os.getenv("TWILIO_AUTH_TOKEN")
        and os.getenv("TWILIO_VERIFY_SERVICE_SID")
    )


def email_enabled() -> bool:
    settings = _smtp_settings()
    return bool(settings["user"] and settings["password"] and recovery_email())


def mask_email(email: str) -> str:
    name, _, domain = email.partition("@")
    if len(name) <= 4:
        shown = name[:1] + "•••"
    else:
        shown = f"{name[:3]}•••{name[-2:]}"
    return f"{shown}@{domain}"


def mask_phone(phone: str) -> str:
    digits = "".join(ch for ch in phone if ch.isdigit())
    return f"•••••• {digits[-4:]}" if len(digits) >= 4 else "your phone"


def channels() -> dict:
    """What the login page may offer. Only masked destinations are shown."""
    return {
        "email": {"enabled": email_enabled(), "to": mask_email(recovery_email()) if recovery_email() else None},
        "sms": {"enabled": sms_enabled(), "to": mask_phone(recovery_phone()) if recovery_phone() else None},
    }


# ------------------------------------------------------------------
# Sending
# ------------------------------------------------------------------

def _send_email(to_email: str, subject: str, text: str) -> None:
    settings = _smtp_settings()
    if not settings["user"] or not settings["password"]:
        raise RuntimeError("SMTP is not configured")
    from_addr = parseaddr(settings["from"])[1] or settings["user"]
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = settings["from"]
    msg["To"] = to_email
    msg["Message-ID"] = make_msgid(domain=from_addr.split("@")[-1] or "livingtheadventure.in")
    msg.set_content(text)
    context = ssl.create_default_context()
    if settings["port"] == 465:
        with smtplib.SMTP_SSL(settings["host"], settings["port"], context=context, timeout=15) as server:
            server.login(settings["user"], settings["password"])
            server.send_message(msg, from_addr=from_addr, to_addrs=[to_email])
    else:
        with smtplib.SMTP(settings["host"], settings["port"], timeout=15) as server:
            server.starttls(context=context)
            server.login(settings["user"], settings["password"])
            server.send_message(msg, from_addr=from_addr, to_addrs=[to_email])


def _twilio_verify():
    from twilio.rest import Client  # imported only when SMS is used

    client = Client(os.getenv("TWILIO_ACCOUNT_SID"), os.getenv("TWILIO_AUTH_TOKEN"))
    return client.verify.v2.services(os.getenv("TWILIO_VERIFY_SERVICE_SID"))


def _send_sms_code() -> None:
    _twilio_verify().verifications.create(to=recovery_phone(), channel="sms")


def _check_sms_code(code: str) -> bool:
    result = _twilio_verify().verification_checks.create(to=recovery_phone(), code=code)
    return getattr(result, "status", "") == "approved"


# ------------------------------------------------------------------
# Step 1: send a code
# ------------------------------------------------------------------

def start_recovery(db: Session, channel: str, ip: str | None) -> dict:
    if channel not in ("email", "sms"):
        raise HTTPException(status_code=400, detail="Choose email or SMS.")
    if channel == "email" and not email_enabled():
        raise HTTPException(status_code=503, detail="Email recovery isn't set up yet. Please contact the site developer.")
    if channel == "sms" and not sms_enabled():
        raise HTTPException(status_code=503, detail="SMS codes aren't set up yet. Please use email.")

    now = _now()
    latest = db.query(AdminRecoveryCode).order_by(AdminRecoveryCode.created_at.desc(), AdminRecoveryCode.id.desc()).first()
    if latest and _aware(latest.created_at) and (now - _aware(latest.created_at)).total_seconds() < WAIT_BETWEEN_CODES_SECONDS:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="A code was just sent. Please wait a minute before asking for another.")
    sent_last_hour = db.query(func.count(AdminRecoveryCode.id)).filter(AdminRecoveryCode.created_at >= now - timedelta(hours=1)).scalar() or 0
    if sent_last_hour >= MAX_CODES_PER_HOUR:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Too many codes were asked for. Please try again in an hour.")

    # A new request cancels older unused codes.
    db.query(AdminRecoveryCode).filter(AdminRecoveryCode.verified_at.is_(None), AdminRecoveryCode.expires_at > now).update(
        {AdminRecoveryCode.expires_at: now}, synchronize_session=False
    )

    record = AdminRecoveryCode(channel=channel, attempts=0, expires_at=now + timedelta(minutes=CODE_MINUTES), requested_ip=ip, created_at=now)
    try:
        if channel == "email":
            code = f"{secrets.randbelow(1_000_000):06d}"
            record.code_hash = _hash_code(code)
            _send_email(
                recovery_email(),
                f"{code} is your Living The Adventure admin code",
                (
                    f"Your admin recovery code is: {code}\n\n"
                    f"It works for {CODE_MINUTES} minutes and can be used once.\n\n"
                    "Someone asked to reset the admin password or see the admin login email.\n"
                    "If this wasn't you, ignore this email: nothing changes without the code.\n"
                    f"Request from IP: {ip or 'unknown'}\n"
                ),
            )
            sent_to = mask_email(recovery_email())
        else:
            _send_sms_code()
            sent_to = mask_phone(recovery_phone())
    except HTTPException:
        raise
    except Exception:  # noqa: BLE001
        db.rollback()
        logger.exception("Admin recovery: sending the %s code failed", channel)
        raise HTTPException(status_code=502, detail="Couldn't send the code right now. Please try again in a few minutes.")

    db.add(record)
    db.commit()
    return {"sent_to": sent_to, "expires_in_minutes": CODE_MINUTES}


# ------------------------------------------------------------------
# Step 2: check the code -> reset pass + login email(s)
# ------------------------------------------------------------------

def verify_code(db: Session, code: str) -> dict:
    code = "".join(ch for ch in (code or "") if ch.isdigit())
    now = _now()
    record = (
        db.query(AdminRecoveryCode)
        .filter(AdminRecoveryCode.verified_at.is_(None), AdminRecoveryCode.expires_at > now)
        .order_by(AdminRecoveryCode.created_at.desc(), AdminRecoveryCode.id.desc())
        .first()
    )
    if not record:
        raise HTTPException(status_code=400, detail="This code has expired. Please ask for a new one.")
    if record.attempts >= MAX_TRIES:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Too many wrong tries. Please ask for a new code.")

    if len(code) != 6:
        ok = False
    elif record.channel == "email":
        ok = hmac.compare_digest(record.code_hash or "", _hash_code(code))
    else:
        try:
            ok = _check_sms_code(code)
        except Exception:  # noqa: BLE001
            logger.exception("Admin recovery: SMS code check failed")
            ok = False

    if not ok:
        record.attempts = (record.attempts or 0) + 1
        if record.attempts >= MAX_TRIES:
            record.expires_at = now
        db.commit()
        left = max(0, MAX_TRIES - record.attempts)
        detail = f"That code is not correct. {left} {'try' if left == 1 else 'tries'} left." if left else "Too many wrong tries. Please ask for a new code."
        raise HTTPException(status_code=400, detail=detail)

    record.verified_at = now
    db.commit()

    reset_token = jwt.encode(
        {"purpose": RESET_PURPOSE, "rid": record.id, "exp": now + timedelta(minutes=RESET_PASS_MINUTES)},
        _secret(),
        algorithm=os.getenv("ADMIN_ALGORITHM") or "HS256",
    )
    emails = [row.email for row in db.query(Admin.email).order_by(Admin.id).all()]
    return {"reset_token": reset_token, "admin_emails": emails, "expires_in_minutes": RESET_PASS_MINUTES}


# ------------------------------------------------------------------
# Step 3: set the new password
# ------------------------------------------------------------------

def read_reset_token(db: Session, token: str) -> AdminRecoveryCode:
    try:
        data = jwt.decode(token, _secret(), algorithms=[os.getenv("ADMIN_ALGORITHM") or "HS256"])
    except JWTError:
        raise HTTPException(status_code=400, detail="This reset link has expired. Please start again.")
    if data.get("purpose") != RESET_PURPOSE or not data.get("rid"):
        raise HTTPException(status_code=400, detail="This reset link is not valid. Please start again.")
    record = db.query(AdminRecoveryCode).filter(AdminRecoveryCode.id == data["rid"]).first()
    if not record or not record.verified_at or record.reset_done_at:
        raise HTTPException(status_code=400, detail="This reset link was already used. Please start again.")
    return record


def notify_password_reset(email: str, ip: str | None) -> None:
    """Tell the recovery inbox that a password was reset. Never raises."""
    try:
        if email_enabled():
            _send_email(
                recovery_email(),
                "Admin password was reset",
                (
                    f"The admin password for {email} was just reset using a recovery code.\n"
                    f"Time (UTC): {_now():%d %b %Y, %H:%M}\nIP: {ip or 'unknown'}\n\n"
                    "If this wasn't you, reset the password again right away and check the admin Logs page.\n"
                ),
            )
    except Exception:  # noqa: BLE001
        logger.exception("Admin recovery: reset notice email failed")


# ------------------------------------------------------------------
# Sign-in pause after repeated wrong passwords
# ------------------------------------------------------------------

def check_login_allowed(db: Session, email: str) -> None:
    since = _now() - timedelta(minutes=LOGIN_PAUSE_MINUTES)
    failures = (
        db.query(func.count(AdminLoginFailure.id))
        .filter(AdminLoginFailure.email == (email or "").strip().lower(), AdminLoginFailure.created_at >= since)
        .scalar()
        or 0
    )
    if failures >= LOGIN_MAX_FAILURES:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many wrong passwords. Sign-in is paused for {LOGIN_PAUSE_MINUTES} minutes. You can use “Forgot password?”.",
        )


def record_login_failure(db: Session, email: str, ip: str | None) -> None:
    try:
        db.add(AdminLoginFailure(email=(email or "").strip().lower(), ip=ip, created_at=_now()))
        db.commit()
    except Exception:  # noqa: BLE001
        db.rollback()


def clear_login_failures(db: Session, email: str) -> None:
    try:
        db.query(AdminLoginFailure).filter(AdminLoginFailure.email == (email or "").strip().lower()).delete(synchronize_session=False)
        db.commit()
    except Exception:  # noqa: BLE001
        db.rollback()
