import os
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import HTMLResponse, Response, StreamingResponse
from sqlalchemy.orm import Session
from typing import List, Literal
from uuid import UUID
from html import escape
from urllib.parse import urlparse

from app.cache import public_cache
from database.database import get_db
from event.model.model import Event
import json
from io import BytesIO
import time

import httpx

from event.share_preview import build_share_text, event_structured_data, google_text, inject_head, make_preview_jpeg
from schedule.model.model import EventSchedule
from schedule.service.service import get_event_schedules_by_event_id, why_not_delete
from seo.body import event_body, event_breadcrumbs, fill_root
from website_tabs.api import added_tabs
from event.general_note import general_note_out
from event.title_art import title_art_out
from upload.card_photo import CARD_FIELDS, card_photo_response
from upload.banner_photo import banner_photo_response
from upload.phone_photo import phone_photo_response
from upload.s3 import bucket, client, key_from_url

from event.service.service import (
    get_events,
    get_all_events_for_admin,
    get_event_by_uuid_for_admin,
    get_event_by_id,
    get_event_by_uuid,
    create_event,
    get_events_by_type,
    search_events,
    update_event,
    delete_event,
    serialize_event_media,
)

from event.schema.schema import EventOut, EventCreate, EventUpdate
from admin.service.access import require_area
from logs.service.service import create_user_action_log

router = APIRouter(prefix="/events", tags=["events"])


@router.get("/", response_model=List[EventOut], dependencies=[Depends(public_cache)])
def list_events(
    skip: int = 0,
    limit: int = 50,
    db: Session = Depends(get_db),
):
    return [serialize_event_media(event) for event in get_events(db, skip=skip, limit=limit)]


@router.get("/admin/all", response_model=List[EventOut])
def list_all_events_for_admin(
    skip: int = 0,
    limit: int = Query(500, ge=1, le=1000),
    db: Session = Depends(get_db),
    _: str = Depends(require_area("events")),
):
    """Admin list with drafts and archived events too (the public list shows only published)."""
    return [serialize_event_media(event) for event in get_all_events_for_admin(db, skip=skip, limit=limit)]


@router.get("/admin/needs-dates")
def events_needing_next_dates(
    db: Session = Depends(get_db),
    _: str = Depends(require_area("events")),
):
    """Bring event states up to date, then list finished events that need new dates."""
    from event.auto_state import events_needing_dates, sync_event_states

    changed = sync_event_states(db)
    return {"changed": changed, "events": events_needing_dates(db)}


@router.get("/cron/sync-states", include_in_schema=False)
def cron_sync_event_states(request: Request, db: Session = Depends(get_db)):
    """Daily (vercel.json): mark finished trips Completed, running ones In Progress."""
    from event.auto_state import cron_allowed, sync_event_states

    if not cron_allowed(request.headers):
        raise HTTPException(status_code=401, detail="Not allowed.")
    return {"changed": sync_event_states(db)}


@router.get("/admin/by-uuid/{event_uuid}", response_model=EventOut)
def read_event_for_admin(
    event_uuid: UUID,
    db: Session = Depends(get_db),
    _: str = Depends(require_area("events")),
):
    db_event = get_event_by_uuid_for_admin(db, event_uuid)
    if not db_event:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found")
    return serialize_event_media(db_event)


@router.get("/search", response_model=List[EventOut])
def search_published_events(
    q: str = Query(..., min_length=1, max_length=120, description="Search event titles, SEO metadata, tags and descriptions"),
    limit: int = Query(12, ge=1, le=30),
    db: Session = Depends(get_db),
):
    """Search published events across their public-facing and SEO content."""
    return [
        serialize_event_media(event)
        for event in search_events(db, query=q, limit=limit)
    ]


PUBLIC_SITE_URL = "https://www.livingtheadventure.in"


def _published_event_or_404(db: Session, event_id: int) -> Event:
    event = db.query(Event).filter(
        Event.id == event_id,
        Event.status == "published",
    ).first()
    if not event:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found")
    return event


def _get_poster_object(event: Event):
    """Open the event's poster in S3.

    The object key comes only from the event record (never from a caller-supplied
    URL), and only image objects in the expected media folders are served.
    """
    source_url = event.poster_horizontal_1_url or event.cover_image_url
    if not source_url:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event poster not found")

    if urlparse(str(source_url)).scheme != "https":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event poster is unavailable")
    key = key_from_url(source_url)
    bucket_name = bucket()

    if not key or key.split("/", 1)[0] not in {"cover", "poster"}:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event poster is unavailable")

    try:
        obj = client().get_object(Bucket=bucket_name, Key=key)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Could not retrieve event poster") from exc

    content_type = obj.get("ContentType", "")
    if not content_type.startswith("image/"):
        obj["Body"].close()
        raise HTTPException(status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail="Event poster is not an image")
    return obj


@router.get("/{event_id}/poster-image", include_in_schema=False)
def event_poster_image(event_id: int, db: Session = Depends(get_db)):
    """Stream a published event's S3 poster for temporary browser sharing."""
    obj = _get_poster_object(_published_event_or_404(db, event_id))
    content_type = obj.get("ContentType", "")
    headers = {
        "Cache-Control": "private, max-age=60",
        "X-Content-Type-Options": "nosniff",
    }
    if obj.get("ContentLength") is not None:
        headers["Content-Length"] = str(obj["ContentLength"])
    return StreamingResponse(obj["Body"].iter_chunks(chunk_size=64 * 1024), media_type=content_type, headers=headers)


def _pdf_jpeg(image_bytes: bytes, max_width: int) -> bytes:
    """Re-encode an event photo as a modest JPEG for the PDF guide."""
    from PIL import Image, ImageOps

    with Image.open(BytesIO(image_bytes)) as source:
        image = ImageOps.exif_transpose(source)
        if image.mode not in ("RGB", "L"):
            background = Image.new("RGB", image.size, (0, 0, 0))
            rgba = image.convert("RGBA")
            background.paste(rgba, mask=rgba.split()[-1])
            image = background
        image = image.convert("RGB")
        if image.width > max_width:
            image = image.resize((max_width, round(image.height * max_width / image.width)), Image.LANCZOS)
        buffer = BytesIO()
        image.save(buffer, format="JPEG", quality=80, optimize=True, progressive=True)
        return buffer.getvalue()


@router.get("/{event_id}/pdf-image", include_in_schema=False)
def event_pdf_image(
    event_id: int,
    which: str = Query("hero", pattern="^(hero|gallery)$"),
    i: int = Query(0, ge=0, le=40),
    db: Session = Depends(get_db),
):
    """A published event's cover or gallery photo, for the "Download PDF" guide.

    The browser normally loads photos straight from the CDN; when the CDN answers
    without CORS headers the PDF falls back to this. Only photos already on the
    event record are served (never a caller-supplied address).
    """
    event = _published_event_or_404(db, event_id)
    if which == "hero":
        source_url = event.cover_image_url or event.poster_horizontal_1_url or event.poster_vertical_3_url
        max_width = 1600
    else:
        gallery = event.gallery_image_urls or []
        source_url = gallery[i] if i < len(gallery) else None
        max_width = 700
    key = key_from_url(source_url) if source_url else None
    if not key:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Photo not found")
    try:
        obj = client().get_object(Bucket=bucket(), Key=key)
        if not str(obj.get("ContentType", "")).startswith("image/") and not key.lower().endswith((".jpg", ".jpeg", ".png", ".webp")):
            obj["Body"].close()
            raise HTTPException(status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail="Not an image")
        if int(obj.get("ContentLength") or 0) > 25 * 1024 * 1024:
            obj["Body"].close()
            raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Photo too large")
        jpeg = _pdf_jpeg(obj["Body"].read(), max_width)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Could not load the photo") from exc
    return Response(content=jpeg, media_type="image/jpeg", headers={
        # "private": only the visitor's browser may keep it. A shared (Vercel CDN) copy
        # would keep whatever CORS answer the first caller got and block other sites.
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
    })


@router.get("/{event_id}/share-image.jpg", include_in_schema=False)
def event_share_image(event_id: int, db: Session = Depends(get_db)):
    """A small 1200x630 JPEG of the event poster for WhatsApp/Facebook link previews.

    Unlike a signed S3 link this URL never expires, and the image is compressed
    below WhatsApp's size limit so the large preview card is shown.
    """
    obj = _get_poster_object(_published_event_or_404(db, event_id))
    try:
        original = obj["Body"].read()
    finally:
        obj["Body"].close()

    try:
        body = make_preview_jpeg(original)
        media_type = "image/jpeg"
    except Exception:
        # Pillow missing or an unusual image format: fall back to the original file.
        body = original
        media_type = obj.get("ContentType", "image/jpeg")

    return Response(
        content=body,
        media_type=media_type,
        headers={
            "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/{event_id}/phone.webp", include_in_schema=False)
def event_phone_photo(event_id: int, db: Session = Depends(get_db)):
    """The trip page's main photo, cropped and sized for phones (100 KB instead of 600)."""
    event = _published_event_or_404(db, event_id)
    return phone_photo_response(event.poster_horizontal_1_url or event.cover_image_url)


@router.get("/{event_id}/banner/{shape}.webp", include_in_schema=False)
def event_banner_photo(event_id: int, shape: Literal["wide", "tall"], db: Session = Depends(get_db)):
    """The photo behind the title: another one than on the poster, when the trip has one."""
    return banner_photo_response(_published_event_or_404(db, event_id), shape)


@router.get("/{event_id}/card/{which}.webp", include_in_schema=False)
def event_card_photo(event_id: int, which: Literal["tall", "wide", "cover", "name"], db: Session = Depends(get_db)):
    """A small copy of a poster, the cover or the name picture (about 100 KB instead of 600)."""
    event = _published_event_or_404(db, event_id)
    if which == "name":
        return card_photo_response((title_art_out(db, event.event_id) or {}).get("url"), name=True)
    return card_photo_response(getattr(event, CARD_FIELDS[which]))


@router.get("/share/{event_id}", response_class=HTMLResponse, include_in_schema=False)
def share_event_preview(event_id: int, db: Session = Depends(get_db)):
    """
    Server-render share metadata for social crawlers, then send human visitors
    to the normal React event page. Social crawlers do not execute the SPA.
    """
    event = _published_event_or_404(db, event_id)

    # Real event name + key facts (duration, place, lowest price, next batch),
    # instead of the SEO keyword list.
    schedules = db.query(EventSchedule).filter(EventSchedule.event_id == event.event_id).all()
    title, description = build_share_text(event, schedules)

    # A stable, small preview image served by this API (never expires, < 300 KB).
    has_poster = bool(event.poster_horizontal_1_url or event.cover_image_url)
    poster = f"{PUBLIC_SITE_URL}/api/events/{event.id}/share-image.jpg" if has_poster else ""

    canonical_url = f"{PUBLIC_SITE_URL}/eventDetails/{event.id}"
    safe_title = escape(title, quote=True)
    safe_description = escape(description, quote=True)
    safe_url = escape(canonical_url, quote=True)
    safe_poster = escape(poster, quote=True)
    image_tags = ""
    if safe_poster:
        image_tags = f"""
    <meta property="og:image" content="{safe_poster}" />
    <meta property="og:image:secure_url" content="{safe_poster}" />
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="{safe_title}" />
    <meta name="twitter:image" content="{safe_poster}" />"""

    html = f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>{safe_title} | Living The Adventure</title>
  <meta name="description" content="{safe_description}" />
  <link rel="canonical" href="{safe_url}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Living The Adventure" />
  <meta property="og:title" content="{safe_title}" />
  <meta property="og:description" content="{safe_description}" />
  <meta property="og:url" content="{safe_url}" />{image_tags}
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="{safe_title}" />
  <meta name="twitter:description" content="{safe_description}" />
  <meta http-equiv="refresh" content="0;url={safe_url}" />
</head>
<body>
  <p>Opening <a href="{safe_url}">{safe_title}</a> on Living The Adventure…</p>
  <script>window.location.replace({safe_url!r});</script>
</body>
</html>"""
    return HTMLResponse(content=html, headers={"Cache-Control": "public, max-age=300"})


# The website's index.html, fetched once and kept for 10 minutes (its asset names change per deploy).
_INDEX_CACHE = {"html": None, "at": 0.0}


def _website_index():
    if _INDEX_CACHE["html"] and time.time() - _INDEX_CACHE["at"] < 600:
        return _INDEX_CACHE["html"]
    try:
        # WEBSITE_HTML_URL: only while testing at a temporary address, before the real one works.
        address = os.getenv("WEBSITE_HTML_URL") or f"{PUBLIC_SITE_URL}/"
        response = httpx.get(address, timeout=4.0, follow_redirects=True)
        if response.status_code == 200 and "</head>" in response.text:
            _INDEX_CACHE.update(html=response.text, at=time.time())
    except httpx.HTTPError:
        pass
    return _INDEX_CACHE["html"]


@router.get("/page/{event_id}", response_class=HTMLResponse, include_in_schema=False)
def event_page_for_search(event_id: int, db: Session = Depends(get_db)):
    """The normal website event page, with the event's own title, description and
    schema.org details in <head> so Google (and other crawlers) see them.

    The website sends search engines here for /eventDetails/<id>; the page body is the
    same React app visitors get.
    """
    index_html = _website_index()
    event = db.query(Event).filter(Event.id == event_id, Event.status == "published").first()
    if not event:
        if index_html:
            return HTMLResponse(content=index_html, status_code=404)
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found")

    schedules = db.query(EventSchedule).filter(EventSchedule.event_id == event.event_id).all()
    tabs = {t.key: t.name for t in added_tabs(db)}
    title, description = google_text(event, schedules)
    url = f"{PUBLIC_SITE_URL}/eventDetails/{event.id}"
    has_poster = bool(event.poster_horizontal_1_url or event.cover_image_url)
    image = f"{PUBLIC_SITE_URL}/api/events/{event.id}/share-image.jpg" if has_poster else ""

    e = lambda value: escape(value, quote=True)  # noqa: E731
    tags = [
        f'<link rel="canonical" href="{e(url)}" />',
        '<meta property="og:type" content="website" />',
        '<meta property="og:site_name" content="Living The Adventure" />',
        f'<meta property="og:title" content="{e(title)}" />',
        f'<meta property="og:description" content="{e(description)}" />',
        f'<meta property="og:url" content="{e(url)}" />',
        '<meta name="twitter:card" content="summary_large_image" />',
    ]
    if image:
        tags += [f'<meta property="og:image" content="{e(image)}" />', f'<meta name="twitter:image" content="{e(image)}" />']
    for data in (event_structured_data(event, schedules, url, image), event_breadcrumbs(event, tabs)[1]):
        if not data:
            continue
        # "</" inside JSON would end the script tag early.
        tags.append('<script type="application/ld+json">' + json.dumps(data, ensure_ascii=False).replace("</", "<\\/") + "</script>")
    head = "\n    ".join(tags)

    # Other trips of the same kind, nearest ids first, so every trip page is linked from several others.
    others = db.query(Event).filter(Event.status == "published", Event.event_type == event.event_type, Event.id != event.id).all()
    others = sorted(others, key=lambda other: (abs(other.id - event.id), other.id))[:8]
    body = event_body(event, schedules, others, image, tabs, general_note_out(db, event.event_id))

    if index_html:
        page = fill_root(inject_head(index_html, head, title, description), body)
    else:
        # Website unreachable: still give crawlers the facts and a link to the page.
        page = (f'<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>{e(title)}</title>'
                f'<meta name="description" content="{e(description)}" />{head}</head>'
                f'<body>{body}</body></html>')
    return HTMLResponse(content=page, headers={"Cache-Control": "public, max-age=300, stale-while-revalidate=3600"})


@router.get("/{event_id}", response_model=EventOut, dependencies=[Depends(public_cache)])
def read_event(
    event_id: int,
    db: Session = Depends(get_db),
):
    db_event = get_event_by_id(db, event_id)

    if not db_event:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event not found",
        )

    return serialize_event_media(db_event)


@router.get("/by-uuid/{event_uuid}", response_model=EventOut, dependencies=[Depends(public_cache)])
def read_event_by_uuid(
    event_uuid: UUID,
    db: Session = Depends(get_db),
):
    db_event = get_event_by_uuid(db, event_uuid)

    if not db_event:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event not found",
        )

    return serialize_event_media(db_event)


@router.post(
    "/",
    response_model=EventOut,
    status_code=status.HTTP_201_CREATED,
)
def create_new_event(
    payload: EventCreate,
    db: Session = Depends(get_db),
    admin_id: str = Depends(require_area("events")),
):
    try:
        created = create_event(db, payload)

        create_user_action_log(
            db=db,
            user_id=admin_id,
            action="EVENT_CREATED",
            entity="EVENT",
            entity_id=str(created.id),
            description=f"Event '{created.title}' was created successfully",
        )

        return serialize_event_media(created)

    except Exception:
        db.rollback()

        create_user_action_log(
            db=db,
            user_id=admin_id,
            action="EVENT_CREATED",
            entity="EVENT",
            description="Failed to create event",
        )

        raise


@router.put("/{event_id}", response_model=EventOut)
def update_existing_event(
    event_id: int,
    payload: EventUpdate,
    db: Session = Depends(get_db),
    admin_id: str = Depends(require_area("events")),
):
    db_event = get_event_by_id(db, event_id)

    if not db_event:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event not found",
        )

    event_title = db_event.title

    try:
        updated = update_event(db, db_event, payload)

        create_user_action_log(
            db=db,
            user_id=admin_id,
            action="EVENT_UPDATED",
            entity="EVENT",
            entity_id=str(updated.id),
            description=f"Event '{updated.title}' was updated successfully",
        )

        return serialize_event_media(updated)

    except Exception:
        db.rollback()

        create_user_action_log(
            db=db,
            user_id=admin_id,
            action="EVENT_UPDATED",
            entity="EVENT",
            entity_id=str(event_id),
            description=f"Failed to update event '{event_title}'",
        )

        raise


@router.delete(
    "/{event_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def remove_event(
    event_id: int,
    db: Session = Depends(get_db),
    admin_id: str = Depends(require_area("events")),
):
    db_event = get_event_by_id(db, event_id)

    if not db_event:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event not found",
        )

    dates = [s.schedule_id for s in get_event_schedules_by_event_id(db, db_event.event_id)]
    blocked = why_not_delete(db, *dates)
    if blocked:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=blocked.replace("this date", "this event's dates"))

    event_title = db_event.title

    try:
        delete_event(db, db_event)

        create_user_action_log(
            db=db,
            user_id=admin_id,
            action="EVENT_DELETED",
            entity="EVENT",
            entity_id=str(event_id),
            description=f"Event '{event_title}' was deleted successfully",
        )

        return

    except Exception:
        db.rollback()

        create_user_action_log(
            db=db,
            user_id=admin_id,
            action="EVENT_DELETED",
            entity="EVENT",
            entity_id=str(event_id),
            description=f"Failed to delete event '{event_title}'",
        )

        raise


@router.get(
    "/by-type/{event_type}",
    dependencies=[Depends(public_cache)],
    response_model=List[EventOut],
)
def read_events_by_type(
    event_type: str,
    db: Session = Depends(get_db),
):
    # A category with no trips yet is a normal empty list, not an error.
    events = get_events_by_type(db, event_type)
    return [serialize_event_media(event) for event in events]
