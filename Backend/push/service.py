"""Phone notifications through Firebase Cloud Messaging (free, same Firebase
project as sign-in, so no extra keys are needed).

Messages carry only `data`; the website's push-sw.js turns them into the
notification the customer sees.
"""
import logging
from datetime import datetime

import firebase_admin
from firebase_admin import messaging
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from push.model import PushDevice

logger = logging.getLogger(__name__)
MAX_DEVICES = 10  # newest devices of one customer that get a message


def _app():
    """The same Firebase account as sign-in, but giving up quickly: a slow
    notification must never hold up a booking."""
    try:
        return firebase_admin.get_app("push")
    except ValueError:
        main = firebase_admin.get_app()
        return firebase_admin.initialize_app(
            main.credential, {"httpTimeout": 6, "projectId": main.project_id}, name="push"
        )


def save_device(db: Session, user_id, token: str) -> None:
    for _ in range(2):
        device = db.query(PushDevice).filter(PushDevice.token == token).first()
        if device:
            device.user_id = user_id
            device.updated_at = datetime.utcnow()
        else:
            db.add(PushDevice(user_id=user_id, token=token))
        try:
            db.commit()
            return
        except IntegrityError:  # the same device was saved twice at once: update it instead
            db.rollback()


def remove_device(db: Session, user_id, token: str) -> None:
    db.query(PushDevice).filter(PushDevice.token == token, PushDevice.user_id == user_id).delete()
    db.commit()


def send_to_tokens(db: Session, tokens: list[str], *, title: str, body: str, url: str, tag: str) -> int:
    """Send one notification to these devices. Returns how many were accepted."""
    if not tokens:
        return 0
    data = {"title": title, "body": body, "url": url, "tag": tag}
    result = messaging.send_each(
        [
            messaging.Message(
                token=token,
                data=data,
                webpush=messaging.WebpushConfig(headers={"Urgency": "high", "TTL": "86400"}),
            )
            for token in tokens
        ],
        app=_app(),
    )
    gone = [
        token for token, r in zip(tokens, result.responses)
        if isinstance(r.exception, (messaging.UnregisteredError, messaging.SenderIdMismatchError))
    ]
    if gone:  # notifications were switched off or the app was removed
        db.query(PushDevice).filter(PushDevice.token.in_(gone)).delete(synchronize_session=False)
        db.commit()
    return result.success_count


def send_to_user(db: Session, user_ids: list, **message) -> int:
    """Send {title, body, url, tag} to every device of these accounts. Never raises."""
    try:
        tokens = [
            row.token for row in db.query(PushDevice.token)
            .filter(PushDevice.user_id.in_(user_ids))
            .order_by(PushDevice.updated_at.desc()).limit(MAX_DEVICES)
        ] if user_ids else []
        return send_to_tokens(db, tokens, **message)
    except Exception:  # noqa: BLE001
        logger.exception("Notification failed")
        try:
            db.rollback()
        except Exception:  # noqa: BLE001
            pass
        return 0


def booked_message(details: dict) -> dict:
    """"Event booked" for one booking; tapping it opens the ticket."""
    name = details.get("event_title") or "Your adventure"
    parts = [name[:1].upper() + name[1:]]
    try:
        start = datetime.fromisoformat(str(details.get("start_datetime")))
        parts.append(f"{start:%a} {start.day} {start:%b}")
    except ValueError:
        pass
    people = int(details.get("number_of_people") or 1)
    parts.append("1 person" if people == 1 else f"{people} people")
    return {
        "title": "Event booked!",
        "body": " · ".join(parts) + "\nTap to see your ticket.",
        "url": f"/profile?ticket={details['booking_id']}",
        "tag": f"booking-{details['booking_id']}",
    }


def send_booked(db: Session, user_id, details: dict, token: str | None = None) -> int:
    """Tell the customer their event is booked, on all their devices (or just
    `token`). Never raises: a notification must not break a booking."""
    try:
        tokens = [token] if token else [
            row.token for row in db.query(PushDevice.token)
            .filter(PushDevice.user_id == user_id)
            .order_by(PushDevice.updated_at.desc()).limit(MAX_DEVICES)
        ]
        return send_to_tokens(db, tokens, **booked_message(details))
    except Exception:  # noqa: BLE001
        logger.exception("Booked notification failed")
        try:
            db.rollback()
        except Exception:  # noqa: BLE001
            pass
        return 0
