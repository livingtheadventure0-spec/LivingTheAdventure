"""Trip reviews and traveller photos.

Website (signed-in customer):
    POST /reviews/photos            upload one photo (kept as sent, plus a lighter WebP copy)
    GET  /reviews/mine              my reviews (to show "Write a review" / "Waiting for approval")
    POST /reviews                   write or edit the review for one of my past, paid bookings
Website (anyone):
    GET  /reviews/event/{event_id}  approved reviews, average stars and traveller photos
Website (private link from the "Rate your trip" email, see review_requests/):
    GET  /reviews/link/{token}, POST /reviews/link/{token}, POST /reviews/link/{token}/photos
Admin (area "bookings" or "customers"):
    GET  /reviews/admin, PATCH /reviews/admin/{id}   approve / hide / reply
"""
from __future__ import annotations

import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from admin.model.model import Admin
from admin.service.access import require_area
from app.cache import public_cache
from authentication.model.model import User
from authentication.service.service import firebase_auth_dep
from database.database import get_db
from event.model.model import Event
from payment.model.Booking import Booking
from payment.service.service import get_current_user
from reviews.model import TripReview
from schedule.model.model import EventSchedule
from upload.s3 import bucket, client, key_from_url, private_media_url, public_url
from upload.webp import to_webp, webp_key

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/reviews", tags=["reviews"])
ADMIN = require_area("bookings", "customers")
IST = timezone(timedelta(hours=5, minutes=30))

PHOTO_TYPES = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
MAX_PHOTO_BYTES = 4 * 1024 * 1024  # the server can take up to 4.5 MB per request
MAX_PHOTOS = 6


class PhotoIn(BaseModel):
    key: str = Field(..., max_length=300)
    webp_key: Optional[str] = Field(None, max_length=300)


class ReviewIn(BaseModel):
    booking_id: UUID
    rating: int = Field(..., ge=1, le=5)
    text: Optional[str] = Field(None, max_length=2000)
    photos: list[PhotoIn] = Field(default_factory=list, max_length=MAX_PHOTOS)  # from /reviews/photos


class ModerateIn(BaseModel):
    status: Optional[Literal["PENDING", "APPROVED", "HIDDEN"]] = None
    reply: Optional[str] = Field(None, max_length=2000)


def _parse(value):
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=IST)


def _short_name(user: Optional[User]) -> str:
    first = (user.first_name or "").strip() if user else ""
    last = (user.last_name or "").strip() if user else ""
    if not first:
        return "Traveller"
    first = first.split()[0]
    first = first[:1].upper() + first[1:]
    return f"{first} {last[0].upper()}." if last else first


def _photo_links(photos) -> list[dict]:
    out = []
    for p in photos or []:
        url = private_media_url(p.get("url"))
        if url:
            out.append({"url": url, "webp": private_media_url(p.get("webp")) if p.get("webp") else None})
    return out


def _review_dict(r: TripReview, *, private: bool = False) -> dict:
    data = {
        "id": r.id,
        "booking_id": str(r.booking_id),
        "rating": r.rating,
        "text": r.text,
        "photos": _photo_links(r.photos),
        "name": r.display_name or "Traveller",
        "trip_start": r.trip_start,
        "reply": r.reply,
        "created_at": r.created_at,
    }
    if private:
        data.update({
            "status": r.status,
            "photo_keys": [
                {"key": key_from_url(p.get("url")), "webp_key": key_from_url(p.get("webp")) if p.get("webp") else None}
                for p in r.photos or []
            ],
        })
    return data


# ------------------------------------------------------------------
# Website
# ------------------------------------------------------------------


@router.post("/photos")
async def upload_photo(
    file: UploadFile = File(...),
    decoded=Depends(firebase_auth_dep),
    db: Session = Depends(get_db),
):
    user = get_current_user(decoded, db)
    return await _store_photo(file, user)


async def _store_photo(file: UploadFile, user: User) -> dict:
    if file.content_type not in PHOTO_TYPES:
        raise HTTPException(status_code=415, detail="Please choose a JPG, PNG or WebP photo.")
    data = await file.read(MAX_PHOTO_BYTES + 1)
    if not data:
        raise HTTPException(status_code=400, detail="That photo is empty.")
    if len(data) > MAX_PHOTO_BYTES:
        raise HTTPException(status_code=413, detail="That photo is too big. Please choose one under 4 MB.")

    key = f"reviews/{user.user_id.hex}/{uuid.uuid4().hex}{PHOTO_TYPES[file.content_type]}"
    try:
        client().put_object(Bucket=bucket(), Key=key, Body=data, ContentType=file.content_type)
    except Exception as exc:  # noqa: BLE001
        logger.exception("Review photo upload failed")
        raise HTTPException(status_code=502, detail="Couldn't save the photo. Please try again.") from exc

    webp = None
    try:
        copy = to_webp(data, method=4) if file.content_type != "image/webp" else None
        if copy:
            webp = webp_key(key)
            client().put_object(Bucket=bucket(), Key=webp, Body=copy, ContentType="image/webp")
    except Exception:  # noqa: BLE001 - the original is enough
        logger.exception("Could not make a WebP copy of %s", key)
        webp = None
    return {"key": key, "webp_key": webp, "url": private_media_url(public_url(key))}


def _check_booking(db: Session, booking: Optional[Booking]) -> tuple[Booking, Optional[EventSchedule]]:
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found.")
    if booking.booking_status != "CONFIRMED":
        raise HTTPException(status_code=400, detail="Only paid bookings can be reviewed.")
    if booking.attended is False:
        raise HTTPException(status_code=400, detail="Our records say you didn't join this trip.")
    schedule = db.query(EventSchedule).filter(EventSchedule.schedule_id == booking.schedule_id).first()
    basic = ((schedule.schedule_data if schedule else {}) or {}).get("basic_details") or {}
    end = _parse(basic.get("end_datetime") or basic.get("start_datetime"))
    if end and end > datetime.now(IST):
        raise HTTPException(status_code=400, detail="You can review this trip after you're back.")
    return booking, schedule


def _eligible_booking(db: Session, user: User, booking_id) -> tuple[Booking, Optional[EventSchedule]]:
    booking = db.query(Booking).filter(Booking.booking_id == booking_id, Booking.user_id == user.user_id).first()
    return _check_booking(db, booking)


@router.get("/mine")
def my_reviews(decoded=Depends(firebase_auth_dep), db: Session = Depends(get_db)):
    user = get_current_user(decoded, db)
    rows = db.query(TripReview).filter(TripReview.user_id == user.user_id).all()
    return {"reviews": [_review_dict(r, private=True) for r in rows]}


@router.post("")
def save_review(payload: ReviewIn, decoded=Depends(firebase_auth_dep), db: Session = Depends(get_db)):
    user = get_current_user(decoded, db)
    booking, schedule = _eligible_booking(db, user, payload.booking_id)
    return _save(db, user, booking, schedule, payload)


def _save(db: Session, user: User, booking: Booking, schedule: Optional[EventSchedule], payload: "ReviewIn | LinkReviewIn") -> dict:
    # Only photos this customer uploaded (their own folder) can be attached.
    own = f"reviews/{user.user_id.hex}/"
    photos = []
    seen = set()
    for photo in payload.photos:
        key = photo.key
        if key in seen:
            continue
        seen.add(key)
        if not key.startswith(own) or ".." in key or not any(key.endswith(ext) for ext in PHOTO_TYPES.values()):
            raise HTTPException(status_code=400, detail="One of the photos isn't yours. Please add it again.")
        copy = photo.webp_key if photo.webp_key and photo.webp_key == webp_key(key) and photo.webp_key != key else None
        photos.append({"url": public_url(key), "webp": public_url(copy) if copy else None})

    text = (payload.text or "").strip() or None
    review = db.query(TripReview).filter(TripReview.booking_id == booking.booking_id).first()
    if not review:
        basic = ((schedule.schedule_data if schedule else {}) or {}).get("basic_details") or {}
        review = TripReview(
            booking_id=booking.booking_id,
            user_id=user.user_id,
            event_id=booking.event_id,
            schedule_id=booking.schedule_id,
            trip_start=basic.get("start_datetime"),
        )
        db.add(review)
    review.rating = payload.rating
    review.text = text
    review.photos = photos
    review.display_name = _short_name(user)
    review.status = "PENDING"  # edits are checked again before they show
    db.commit()
    db.refresh(review)
    return _review_dict(review, private=True)


# ------------------------------------------------------------------
# Private link from the "Rate your trip" email (no sign-in needed)
# ------------------------------------------------------------------


class LinkReviewIn(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    text: Optional[str] = Field(None, max_length=2000)
    photos: list[PhotoIn] = Field(default_factory=list, max_length=MAX_PHOTOS)


def _from_link(db: Session, token: str) -> tuple[Booking, User]:
    from review_requests.service import read_token  # here, to keep imports one-way

    booking_id = read_token(token)
    booking = db.query(Booking).filter(Booking.booking_id == booking_id).first() if booking_id else None
    user = db.query(User).filter(User.user_id == booking.user_id).first() if booking else None
    if not booking or not user:
        raise HTTPException(status_code=404, detail="This review link isn't valid. Please sign in and rate the trip from your Profile.")
    return booking, user


@router.get("/link/{token}")
def link_info(token: str, db: Session = Depends(get_db)):
    booking, user = _from_link(db, token)
    event = db.query(Event).filter(Event.event_id == booking.event_id).first()
    schedule = db.query(EventSchedule).filter(EventSchedule.schedule_id == booking.schedule_id).first()
    basic = ((schedule.schedule_data if schedule else {}) or {}).get("basic_details") or {}
    problem = None
    try:
        _check_booking(db, booking)
    except HTTPException as exc:
        problem = exc.detail
    review = db.query(TripReview).filter(TripReview.booking_id == booking.booking_id).first()
    image = private_media_url(event.cover_image_url) if event and event.cover_image_url else None
    return {
        "booking_id": str(booking.booking_id),
        "first_name": ((user.first_name or "").strip().split(" ")[0] or None),
        "event_title": event.title if event else "Your trip",
        "event_page_id": event.id if event else None,
        "event_image": image,
        "start_datetime": basic.get("start_datetime"),
        "end_datetime": basic.get("end_datetime"),
        "problem": problem,
        "review": _review_dict(review, private=True) if review else None,
    }


@router.post("/link/{token}/photos")
async def link_photo(token: str, file: UploadFile = File(...), db: Session = Depends(get_db)):
    booking, user = _from_link(db, token)
    _check_booking(db, booking)
    return await _store_photo(file, user)


@router.post("/link/{token}")
def link_save(token: str, payload: LinkReviewIn, db: Session = Depends(get_db)):
    booking, user = _from_link(db, token)
    booking, schedule = _check_booking(db, booking)
    return _save(db, user, booking, schedule, payload)


@router.get("/event/{event_id}", dependencies=[Depends(public_cache)])
def event_reviews(event_id: UUID, db: Session = Depends(get_db)):
    rows = (
        db.query(TripReview)
        .filter(TripReview.event_id == event_id, TripReview.status == "APPROVED")
        .order_by(TripReview.created_at.desc())
        .all()
    )
    count = len(rows)
    breakdown = {str(n): sum(1 for r in rows if r.rating == n) for n in range(5, 0, -1)}
    reviews = [_review_dict(r) for r in rows]
    photos = [dict(p, name=r["name"]) for r in reviews for p in r["photos"]][:30]
    return {
        "count": count,
        "average": round(sum(r.rating for r in rows) / count, 1) if count else None,
        "breakdown": breakdown,
        "photos": photos,
        "reviews": reviews[:50],
    }


# ------------------------------------------------------------------
# Admin
# ------------------------------------------------------------------


def _admin_dict(r: TripReview, users: dict, events: dict) -> dict:
    u = users.get(r.user_id)
    e = events.get(r.event_id)
    data = _review_dict(r, private=True)
    data.update({
        "user_id": str(r.user_id),
        "full_name": " ".join(p.strip() for p in ((u.first_name if u else None), (u.last_name if u else None)) if p and p.strip()) or None,
        "phone": u.phone if u else None,
        "event_title": e.title if e else "Deleted trip",
        "event_page_id": e.id if e else None,
        "replied_by": r.replied_by,
        "reviewed_by": r.reviewed_by,
        "updated_at": r.updated_at,
    })
    return data


def _lookups(db: Session, rows: list[TripReview]):
    user_ids = {r.user_id for r in rows}
    event_ids = {r.event_id for r in rows}
    users = {u.user_id: u for u in db.query(User).filter(User.user_id.in_(user_ids)).all()} if user_ids else {}
    events = {e.event_id: e for e in db.query(Event).filter(Event.event_id.in_(event_ids)).all()} if event_ids else {}
    return users, events


@router.get("/admin")
def admin_list(status: Optional[str] = Query(None), db: Session = Depends(get_db), _: str = Depends(ADMIN)):
    rows = db.query(TripReview).order_by(TripReview.created_at.desc()).limit(1000).all()
    counts = {s: sum(1 for r in rows if r.status == s) for s in ("PENDING", "APPROVED", "HIDDEN")}
    approved = [r.rating for r in rows if r.status == "APPROVED"]
    if status:
        rows = [r for r in rows if r.status == status.upper()]
    users, events = _lookups(db, rows)
    return {
        "reviews": [_admin_dict(r, users, events) for r in rows],
        "counts": counts,
        "average": round(sum(approved) / len(approved), 1) if approved else None,
    }


@router.patch("/admin/{review_id}")
def moderate(review_id: int, payload: ModerateIn, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    review = db.query(TripReview).filter(TripReview.id == review_id).first()
    if not review:
        raise HTTPException(status_code=404, detail="Review not found.")
    admin = db.query(Admin).filter(Admin.admin_id == admin_id).first()
    name = (admin.name or admin.email) if admin else None
    if payload.status:
        review.status = payload.status
        review.reviewed_by = name
    if payload.reply is not None:
        review.reply = payload.reply.strip() or None
        review.replied_by = name if review.reply else None
    db.commit()
    db.refresh(review)
    users, events = _lookups(db, [review])
    return _admin_dict(review, users, events)
