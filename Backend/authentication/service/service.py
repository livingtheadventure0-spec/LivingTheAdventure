from fastapi import Header, HTTPException
import os
import smtplib
import base64
import json
from email.mime.text import MIMEText
from sqlalchemy.orm import Session
from database.database import get_db
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from authentication.model.model import User
from fastapi import Depends
import firebase_admin
from firebase_admin import auth, credentials
from dotenv import load_dotenv
from sqlalchemy import case, func, or_

load_dotenv()

security = HTTPBearer()

# service_account_path = "../../living-the-adventure-firebase-adminsdk-fbsvc-1eb54110fb.json"

# if not firebase_admin._apps:
#     cred = credentials.Certificate(service_account_path)
#     firebase_admin.initialize_app(cred)

if not firebase_admin._apps:
    firebase_base64 = os.getenv("FIREBASE_CREDENTIALS_BASE64")

    if not firebase_base64:
        raise ValueError("FIREBASE_CREDENTIALS_BASE64 not set")

    # Decode Base64 → JSON string
    decoded_json = base64.b64decode(firebase_base64).decode("utf-8")

    # Convert string → dict
    firebase_config = json.loads(decoded_json)

    cred = credentials.Certificate(firebase_config)

    firebase_admin.initialize_app(cred)

def firebase_auth_dep(
    credentials: HTTPAuthorizationCredentials = Depends(security),
):
    token = credentials.credentials

    try:
        decoded = auth.verify_id_token(token)
        return decoded
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid Firebase token")

def get_current_user(
    decoded=Depends(firebase_auth_dep),
    db: Session = Depends(get_db),
):

    phone = decoded.get("phone_number")

    if not phone:
        raise HTTPException(status_code=400, detail="Phone number not found in token")

    user = db.query(User).filter(User.phone == phone).first()

    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    return user

def _send_otp_email(to_email: str, otp: str):
    """Send OTP via SMTP. Configure via env vars."""
    smtp_host = os.getenv("SMTP_HOST", "smtp.gmail.com")
    smtp_port = int(os.getenv("SMTP_PORT", "587"))
    smtp_user = os.getenv("SMTP_USER", "")
    smtp_pass = os.getenv("SMTP_PASS", "")
    from_email = os.getenv("SMTP_FROM", smtp_user)

    if not smtp_user or not smtp_pass:
        # Dev mode: just print the OTP
        print(f"[DEV] OTP for {to_email}: {otp}")
        return

    msg = MIMEText(
        f"Your LivingTheAdventure email verification code is:\n\n"
        f"  {otp}\n\n"
        f"This code expires in 10 minutes. Do not share it.",
        "plain"
    )
    msg["Subject"] = "Your Email Verification Code"
    msg["From"] = from_email
    msg["To"] = to_email

    with smtplib.SMTP(smtp_host, smtp_port) as server:
        server.starttls()
        server.login(smtp_user, smtp_pass)
        server.sendmail(from_email, to_email, msg.as_string())


def get_admin_users(
    db: Session,
    page: int = 1,
    limit: int = 20,
    search: str | None = None,
    active: bool | None = None,
    verified: bool | None = None,
    booked: bool | None = None,
):
    from payment.model.Booking import Booking
    from payment.model.Payment import Payment

    # What each customer booked and paid, as on their own page (customers/api.py).
    spent = (
        db.query(
            Booking.user_id,
            func.count(case((Booking.booking_status == "CONFIRMED", Booking.booking_id)).distinct()).label("trips"),
            func.sum(func.coalesce(Payment.amount_paid, 0) - func.coalesce(Payment.refunded_amount, 0)).label("net_paid"),
        )
        .outerjoin(Payment, Payment.booking_id == Booking.booking_id)
        .filter(Booking.booking_status.in_(["CONFIRMED", "REFUNDED", "PARTIALLY_REFUNDED"]))
        .group_by(Booking.user_id)
        .subquery()
    )
    query = db.query(User, spent.c.trips, spent.c.net_paid).outerjoin(spent, spent.c.user_id == User.user_id)

    if search and search.strip():
        words = " ".join(search.split())
        checks = [
            func.concat_ws(" ", User.first_name, User.last_name).ilike(f"%{words}%"),
            User.phone.ilike(f"%{words}%"),
            User.email.ilike(f"%{words}%"),
        ]
        digits = "".join(ch for ch in words if ch.isdigit())
        if len(digits) >= 5 and not any(ch.isalpha() for ch in words):  # "98765 43210", "098765..."
            checks.append(User.phone.ilike(f"%{digits[-10:]}%"))
        query = query.filter(or_(*checks))

    if active is not None:
        query = query.filter(User.is_active == active)

    if verified is not None:
        query = query.filter(User.is_verified == verified)

    if booked is not None:
        has_trip = func.coalesce(spent.c.trips, 0) > 0
        query = query.filter(has_trip if booked else ~has_trip)

    total = query.count()

    rows = (
        query.order_by(User.created_at.desc(), User.user_id)
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )
    for user, trips, net_paid in rows:
        user.trips, user.net_paid = trips or 0, round(net_paid or 0, 2)

    return {
        "total": total,
        "page": page,
        "limit": limit,
        "users": [user for user, _, _ in rows],
    }
