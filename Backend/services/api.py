"""The website's Development page: services we offer (school camp, adventure parks…).

Website:  GET /services, GET /services/{slug}          published only
          GET /services/{slug}?preview=<token>         a draft, from the admin's Preview button
Admin:    GET /services/all, POST, PUT /{id}, PUT /order, DELETE /{id}
          and the same under /services/attractions     area "events"
          PUT /services/main-page                      the Development page's own heading and photo
"""
from __future__ import annotations

import hashlib
import hmac
import json
import logging
import os
import re
import time
from html import escape
from typing import Literal, Optional
from urllib.parse import unquote, urlparse

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from admin.service.access import require_area
from app.cache import public_cache
from database.database import get_db
from event.share_preview import inject_head, make_preview_jpeg
from logs.service.service import create_user_action_log
from part_payment.model import SiteSetting
from seo.body import breadcrumbs, fill_root, menu, service_body
from services.model import Attraction, Service
from upload.s3 import bucket, client, key_from_url, media_cdn_url, private_media_url

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/services", tags=["development services"])
ADMIN = require_area("events")

SITE = "https://www.livingtheadventure.in"
PAGE_TITLE = "Adventure camps, parks and training | Living The Adventure"
PAGE_DESCRIPTION = ("School summer camps, adventure park design and build, corporate team building "
                    "and training workshops by Living The Adventure, Pune. Send an enquiry.")
# Addresses used by this file, so no service page can take them.
RESERVED_SLUGS = {"all", "order", "page", "attractions", "main-page"}
MAIN_PAGE = "development_page"  # site_settings key: {headline, intro, cover_url}
PREVIEW_SECONDS = 24 * 60 * 60


# ------------------------------------------------------------------
# Photos and files
# ------------------------------------------------------------------


def _stored_url(value: Optional[str]) -> Optional[str]:
    """What to save for an uploaded file: its lasting bucket address.

    The admin page is given temporary or CDN links to show, and sends those back.
    """
    value = (value or "").strip()
    if not value:
        return None
    if urlparse(value).scheme != "https":
        raise ValueError("Files must be uploaded, or start with https://")
    cdn = media_cdn_url()
    key = unquote(value[len(cdn) + 1:].split("?", 1)[0]) if cdn and value.startswith(f"{cdn}/") else key_from_url(value)
    if not key:
        return value
    return f"https://{bucket()}.s3.{os.environ['AWS_REGION']}.amazonaws.com/{key}"


class _Part(BaseModel):
    """Text typed in the admin: spaces trimmed, unknown fields refused."""

    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")


class FactIn(_Part):
    label: str = Field(..., min_length=1, max_length=60)
    value: str = Field(..., min_length=1, max_length=160)
    label_mr: str = Field("", max_length=60)
    value_mr: str = Field("", max_length=160)


class ItemIn(_Part):
    name: str = Field(..., min_length=1, max_length=100)
    name_mr: str = Field("", max_length=100)
    text: str = Field("", max_length=600)
    text_mr: str = Field("", max_length=600)
    photo_url: Optional[str] = Field(None, max_length=2000)
    session: Optional[int] = Field(None, ge=1, le=20)  # which camp session it is in

    _photo = field_validator("photo_url")(_stored_url)


class SectionIn(_Part):
    title: str = Field(..., min_length=1, max_length=100)
    title_mr: str = Field("", max_length=100)
    text: str = Field("", max_length=400)
    text_mr: str = Field("", max_length=400)
    items: list[ItemIn] = Field(default_factory=list, max_length=40)


class SafetyIn(_Part):
    text: str = Field(..., min_length=1, max_length=400)
    text_mr: str = Field("", max_length=400)


class QuestionIn(_Part):
    question: str = Field(..., min_length=1, max_length=200)
    answer: str = Field(..., min_length=1, max_length=1500)
    question_mr: str = Field("", max_length=200)
    answer_mr: str = Field("", max_length=1500)


class ServiceIn(_Part):
    name: str = Field(..., min_length=1, max_length=80)
    name_mr: str = Field("", max_length=80)
    tagline: str = Field("", max_length=200)
    tagline_mr: str = Field("", max_length=200)
    description: str = Field("", max_length=4000)
    description_mr: str = Field("", max_length=4000)
    cover_url: Optional[str] = Field(None, max_length=2000)
    facts: list[FactIn] = Field(default_factory=list, max_length=12)
    sections: list[SectionIn] = Field(default_factory=list, max_length=12)
    safety: list[SafetyIn] = Field(default_factory=list, max_length=20)
    questions: list[QuestionIn] = Field(default_factory=list, max_length=20)
    gallery: list[str] = Field(default_factory=list, max_length=40)
    brochure_url: Optional[str] = Field(None, max_length=2000)
    presentation_url: Optional[str] = Field(None, max_length=2000)
    form_type: Literal["school", "company", "site", "general"] = "general"
    show_attractions: bool = False
    featured: bool = False
    status: Literal["draft", "published"] = "draft"

    _files = field_validator("cover_url", "brochure_url", "presentation_url")(_stored_url)

    @field_validator("gallery")
    @classmethod
    def _gallery(cls, value: list[str]) -> list[str]:
        return [url for url in map(_stored_url, value) if url]


class AttractionFactIn(_Part):
    label: str = Field(..., min_length=1, max_length=60)
    value: str = Field(..., min_length=1, max_length=160)


class AttractionIn(_Part):
    name: str = Field(..., min_length=1, max_length=80)
    group_name: str = Field("", max_length=80)
    text: str = Field("", max_length=600)
    facts: list[AttractionFactIn] = Field(default_factory=list, max_length=10)
    photo_url: Optional[str] = Field(None, max_length=2000)
    status: Literal["draft", "published"] = "draft"

    _photo = field_validator("photo_url")(_stored_url)


class MainPageIn(_Part):
    headline: str = Field(..., min_length=1, max_length=90)
    intro: str = Field("", max_length=400)
    cover_url: Optional[str] = Field(None, max_length=2000)

    _photo = field_validator("cover_url")(_stored_url)


class OrderIn(BaseModel):
    ids: list[int] = Field(..., max_length=500)


# ------------------------------------------------------------------
# What is sent out
# ------------------------------------------------------------------


def _attraction_out(a: Attraction) -> dict:
    return {"id": a.id, "name": a.name, "group_name": a.group_name or "", "text": a.text or "",
            "facts": list(a.facts or []), "photo_url": private_media_url(a.photo_url), "status": a.status}


def _service_out(s: Service) -> dict:
    sections = [
        {**sec, "items": [{**item, "photo_url": private_media_url(item.get("photo_url"))} for item in sec.get("items") or []]}
        for sec in s.sections or []
    ]
    return {
        "id": s.id, "slug": s.slug, "status": s.status, "featured": bool(s.featured),
        "name": s.name, "name_mr": s.name_mr or "",
        "tagline": s.tagline or "", "tagline_mr": s.tagline_mr or "",
        "description": s.description or "", "description_mr": s.description_mr or "",
        "cover_url": private_media_url(s.cover_url),
        "facts": list(s.facts or []), "sections": sections,
        "safety": list(s.safety or []), "questions": list(s.questions or []),
        "gallery": [private_media_url(url) for url in s.gallery or []],
        "brochure_url": private_media_url(s.brochure_url), "presentation_url": private_media_url(s.presentation_url),
        "form_type": s.form_type, "show_attractions": bool(s.show_attractions),
    }


def _ordered(db: Session, model, published_only: bool = False) -> list:
    query = db.query(model)
    if published_only:
        query = query.filter(model.status == "published")
    return query.order_by(model.position, model.id).all()


def published_services(db: Session) -> list[Service]:
    return _ordered(db, Service, published_only=True)


def _card(s: Service, attractions: list[Attraction]) -> dict:
    """The main page's card: the service with the names of what is inside it."""
    inside = [item.get("name") for sec in s.sections or [] for item in sec.get("items") or []]
    inside_mr = [item.get("name_mr") or item.get("name") for sec in s.sections or [] for item in sec.get("items") or []]
    photos = [
        {"name": item.get("name"), "name_mr": item.get("name_mr") or "", "photo_url": private_media_url(item["photo_url"])}
        for sec in s.sections or [] for item in sec.get("items") or [] if item.get("photo_url")
    ]
    if s.show_attractions:
        inside = inside_mr = [a.name for a in attractions] or inside
    return {
        "slug": s.slug, "name": s.name, "name_mr": s.name_mr or "", "tagline": s.tagline or "", "tagline_mr": s.tagline_mr or "",
        "cover_url": private_media_url(s.cover_url), "featured": bool(s.featured), "form_type": s.form_type,
        "show_attractions": bool(s.show_attractions), "inside": inside, "inside_mr": inside_mr, "photos": photos[:12],
    }


def _main_page(db: Session) -> dict:
    row = db.get(SiteSetting, MAIN_PAGE)
    saved = dict(row.value or {}) if row else {}
    return {"headline": saved.get("headline") or "", "intro": saved.get("intro") or "",
            "cover_url": private_media_url(saved.get("cover_url"))}


# ------------------------------------------------------------------
# Preview of a draft (link made by the admin, works for a day)
# ------------------------------------------------------------------


def _preview_signature(slug: str, expires: int) -> str:
    secret = os.getenv("ADMIN_SECRET_KEY")
    if not secret:
        raise HTTPException(status_code=503, detail="Preview isn't set up on the server.")
    return hmac.new(secret.encode(), f"service-preview:{slug}:{expires}".encode(), hashlib.sha256).hexdigest()[:32]


def _preview_ok(slug: str, token: Optional[str]) -> bool:
    expires, _, signature = (token or "").partition(".")
    if not re.fullmatch(r"\d{1,12}", expires, re.ASCII) or int(expires) < time.time():
        return False
    return hmac.compare_digest(signature.encode(), _preview_signature(slug, int(expires)).encode())


# ------------------------------------------------------------------
# Saving
# ------------------------------------------------------------------


def _safe_log(db: Session, admin_id: str, action: str, entity: str, entity_id: int, description: str) -> None:
    try:
        create_user_action_log(db=db, user_id=admin_id, action=action, entity=entity,
                               entity_id=str(entity_id), description=description)
    except Exception:  # noqa: BLE001 - the change is saved; the log is a nicety
        db.rollback()
        logger.exception("Service log failed (%s)", action)


def _get(db: Session, model, row_id: int, label: str):
    row = db.query(model).filter(model.id == row_id).first()
    if not row:
        raise HTTPException(status_code=404, detail=f"{label} not found.")
    return row


def _next_position(db: Session, model) -> int:
    last = db.query(model.position).order_by(model.position.desc()).first()
    return last[0] + 1 if last else 0


def _reorder(db: Session, model, ids: list[int]) -> None:
    rows = {row.id: row for row in db.query(model).all()}
    for position, row_id in enumerate(ids):
        if row_id in rows:
            rows[row_id].position = position
    db.commit()


def _new_slug(db: Session, name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:60].strip("-") or "service"
    taken = {slug for (slug,) in db.query(Service.slug).all()} | RESERVED_SLUGS
    slug, number = base, 2
    while slug in taken:
        slug, number = f"{base}-{number}", number + 1
    return slug


# ------------------------------------------------------------------
# Website: list
# ------------------------------------------------------------------


@router.get("", dependencies=[Depends(public_cache)])
def public_services(db: Session = Depends(get_db)):
    attractions = _ordered(db, Attraction, published_only=True)
    return {"services": [_card(s, attractions) for s in published_services(db)],
            "attractions": [_attraction_out(a) for a in attractions], "page": _main_page(db)}


# ------------------------------------------------------------------
# Admin
# ------------------------------------------------------------------


@router.get("/all")
def all_services(db: Session = Depends(get_db), _: str = Depends(ADMIN)):
    return {"services": [_service_out(s) for s in _ordered(db, Service)],
            "attractions": [_attraction_out(a) for a in _ordered(db, Attraction)], "page": _main_page(db)}


@router.put("/main-page")
def update_main_page(payload: MainPageIn, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    db.merge(SiteSetting(key=MAIN_PAGE, value=payload.model_dump()))
    db.commit()
    _safe_log(db, admin_id, "SERVICE_PAGE_UPDATED", "SERVICE", 0, "Updated the Development main page")
    return _main_page(db)


@router.post("")
def create_service(payload: ServiceIn, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    s = Service(slug=_new_slug(db, payload.name), position=_next_position(db, Service), **payload.model_dump())
    db.add(s)
    try:
        db.commit()
    except IntegrityError as exc:  # the same name saved twice at the same moment
        db.rollback()
        raise HTTPException(status_code=409, detail="That was just added. Please refresh the page.") from exc
    db.refresh(s)
    _safe_log(db, admin_id, "SERVICE_CREATED", "SERVICE", s.id, f'Added development service "{s.name}"')
    return _service_out(s)


@router.put("/order")
def reorder_services(payload: OrderIn, db: Session = Depends(get_db), _: str = Depends(ADMIN)):
    _reorder(db, Service, payload.ids)
    return {"ok": True}


@router.post("/attractions")
def create_attraction(payload: AttractionIn, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    a = Attraction(position=_next_position(db, Attraction), **payload.model_dump())
    db.add(a)
    db.commit()
    db.refresh(a)
    _safe_log(db, admin_id, "ATTRACTION_CREATED", "ATTRACTION", a.id, f'Added park attraction "{a.name}"')
    return _attraction_out(a)


@router.put("/attractions/order")
def reorder_attractions(payload: OrderIn, db: Session = Depends(get_db), _: str = Depends(ADMIN)):
    _reorder(db, Attraction, payload.ids)
    return {"ok": True}


@router.put("/attractions/{attraction_id}")
def update_attraction(attraction_id: int, payload: AttractionIn, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    a = _get(db, Attraction, attraction_id, "Attraction")
    for field, value in payload.model_dump().items():
        setattr(a, field, value)
    db.commit()
    db.refresh(a)
    _safe_log(db, admin_id, "ATTRACTION_UPDATED", "ATTRACTION", a.id, f'Updated park attraction "{a.name}" ({a.status})')
    return _attraction_out(a)


@router.delete("/attractions/{attraction_id}")
def delete_attraction(attraction_id: int, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    a = _get(db, Attraction, attraction_id, "Attraction")
    name = a.name
    db.delete(a)
    db.commit()
    _safe_log(db, admin_id, "ATTRACTION_DELETED", "ATTRACTION", attraction_id, f'Deleted park attraction "{name}"')
    return {"deleted": attraction_id}


@router.get("/{service_id:int}/preview-link")
def preview_link(service_id: int, db: Session = Depends(get_db), _: str = Depends(ADMIN)):
    """The token for opening a service's page on the website before it is published."""
    s = _get(db, Service, service_id, "Service")
    expires = int(time.time()) + PREVIEW_SECONDS
    return {"slug": s.slug, "token": f"{expires}.{_preview_signature(s.slug, expires)}"}


@router.put("/{service_id:int}")
def update_service(service_id: int, payload: ServiceIn, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    s = _get(db, Service, service_id, "Service")
    for field, value in payload.model_dump().items():
        setattr(s, field, value)
    db.commit()
    db.refresh(s)
    _safe_log(db, admin_id, "SERVICE_UPDATED", "SERVICE", s.id, f'Updated development service "{s.name}" ({s.status})')
    return _service_out(s)


@router.delete("/{service_id:int}")
def delete_service(service_id: int, db: Session = Depends(get_db), admin_id: str = Depends(ADMIN)):
    s = _get(db, Service, service_id, "Service")
    name = s.name
    db.delete(s)
    db.commit()
    _safe_log(db, admin_id, "SERVICE_DELETED", "SERVICE", service_id, f'Deleted development service "{name}"')
    return {"deleted": service_id}


# ------------------------------------------------------------------
# Google and link previews (the website sends only crawlers here)
# ------------------------------------------------------------------


def crawler_page(title: str, description: str, path: str, image: str, body: str, *data: dict) -> HTMLResponse:
    from event.api.api import _website_index  # here, so the two files don't import each other

    e = lambda value: escape(value, quote=True)  # noqa: E731
    url = f"{SITE}{path}"
    tags = [
        f'<link rel="canonical" href="{e(url)}" />',
        '<meta property="og:type" content="website" />',
        '<meta property="og:site_name" content="Living The Adventure" />',
        f'<meta property="og:title" content="{e(title)}" />',
        f'<meta property="og:description" content="{e(description)}" />',
        f'<meta property="og:url" content="{e(url)}" />',
    ]
    if image:
        tags += ['<meta name="twitter:card" content="summary_large_image" />',
                 f'<meta property="og:image" content="{e(image)}" />', f'<meta name="twitter:image" content="{e(image)}" />']
    for item in data:
        # "</" inside JSON would end the script tag early.
        tags.append('<script type="application/ld+json">' + json.dumps(item, ensure_ascii=False).replace("</", "<\\/") + "</script>")
    head = "\n    ".join(tags)
    index_html = _website_index()
    if index_html:
        page = fill_root(inject_head(index_html, head, title, description), body)
    else:
        page = (f'<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>{e(title)}</title>'
                f'<meta name="description" content="{e(description)}" />{head}</head><body>{body}</body></html>')
    return HTMLResponse(content=page, headers={"Cache-Control": "public, max-age=300, stale-while-revalidate=3600"})


@router.get("/page", response_class=HTMLResponse, include_in_schema=False)
def main_page_for_search(db: Session = Depends(get_db)):
    page = _main_page(db)
    crumbs, crumb_data = breadcrumbs(("Home", "/"), ("Development", "/development"))
    cards = "".join(f'<h2><a href="/development/{escape(s.slug)}">{escape(s.name)}</a></h2><p>{escape(s.tagline or "")}</p>'
                    for s in published_services(db))
    body = (f"{crumbs}<main><h1>{escape(page.get('headline') or 'Adventure camps, parks and training')}</h1>"
            f"<p>{escape(page.get('intro') or PAGE_DESCRIPTION)}</p>{cards}</main>{menu()}")
    return crawler_page(PAGE_TITLE, PAGE_DESCRIPTION, "/development", f"{SITE}/service-photos/hero-development.jpg", body, crumb_data)


@router.get("/page/{slug}", response_class=HTMLResponse, include_in_schema=False)
def service_page_for_search(slug: str, db: Session = Depends(get_db)):
    from event.api.api import _website_index

    s = db.query(Service).filter(Service.slug == slug, Service.status == "published").first()
    if not s:
        return HTMLResponse(content=_website_index() or "Page not found", status_code=404)
    description = " ".join((s.tagline or s.description or PAGE_DESCRIPTION).split())[:200]
    path = f"/development/{s.slug}"
    cover = s.cover_url or ""
    # Uploaded photos are made smaller for previews; the website's own photos already fit.
    image = f"{SITE}/api/services/{s.slug}/share-image.jpg" if key_from_url(cover) else cover if cover.startswith(f"{SITE}/") else ""
    data = {
        "@context": "https://schema.org", "@type": "Service", "name": s.name, "description": description,
        "url": f"{SITE}{path}", "areaServed": "Maharashtra, India",
        "provider": {"@type": "Organization", "name": "Living The Adventure", "url": SITE, "telephone": "+91-9307785807"},
    }
    if image:
        data["image"] = image
    crumbs, crumb_data = breadcrumbs(("Home", "/"), ("Development", "/development"), (s.name, path))
    attractions = _ordered(db, Attraction, published_only=True) if s.show_attractions else []
    # The same title as the website's ServicePage.jsx.
    return crawler_page(f"{s.name} in Pune & Maharashtra | Living The Adventure", description, path, image,
                        crumbs + service_body(s, attractions), data, crumb_data)


@router.get("/{slug}/share-image.jpg", include_in_schema=False)
def service_share_image(slug: str, db: Session = Depends(get_db)):
    """The cover photo at the size WhatsApp and Facebook use for link previews."""
    s = db.query(Service).filter(Service.slug == slug, Service.status == "published").first()
    key = key_from_url(s.cover_url) if s else None
    if not key or key.split("/", 1)[0] not in {"cover", "poster", "gallery_image"}:
        raise HTTPException(status_code=404, detail="Photo not found")
    try:
        obj = client().get_object(Bucket=bucket(), Key=key)
        body = make_preview_jpeg(obj["Body"].read())
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Could not load the photo") from exc
    return Response(content=body, media_type="image/jpeg", headers={
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800", "X-Content-Type-Options": "nosniff"})


@router.get("/{slug}/file-photo", include_in_schema=False)
def service_file_photo(slug: str, i: int = Query(0, ge=0, le=600), db: Session = Depends(get_db)):
    """A photo for the PDF and PPT the website makes, when the CDN's own copy can't be read by
    the browser. `i` counts the cover, then every activity, then every park attraction."""
    s = db.query(Service).filter(Service.slug == slug, Service.status == "published").first()
    if not s:
        raise HTTPException(status_code=404, detail="Photo not found")
    urls = [s.cover_url] + [item.get("photo_url") for sec in s.sections or [] for item in sec.get("items") or []]
    if s.show_attractions:
        urls += [a.photo_url for a in _ordered(db, Attraction, published_only=True)]
    key = key_from_url(urls[i]) if i < len(urls) and urls[i] else None
    if not key or key.split("/", 1)[0] not in {"cover", "poster", "gallery_image"}:
        raise HTTPException(status_code=404, detail="Photo not found")
    from event.api.api import _pdf_jpeg
    try:
        body = _pdf_jpeg(client().get_object(Bucket=bucket(), Key=key)["Body"].read(), 1600)
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Could not load the photo") from exc
    # "private": a shared copy would keep the first visitor's CORS answer (see event_pdf_image).
    return Response(content=body, media_type="image/jpeg", headers={
        "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff"})


# ------------------------------------------------------------------
# Website: one service (last, so the addresses above are matched first)
# ------------------------------------------------------------------


@router.get("/{slug}")
def public_service(slug: str, response: Response, preview: Optional[str] = Query(None, max_length=80), db: Session = Depends(get_db)):
    s = db.query(Service).filter(Service.slug == slug).first()
    previewing = bool(s and preview and _preview_ok(slug, preview))
    if not s or (s.status != "published" and not previewing):
        raise HTTPException(status_code=404, detail="This page isn't available.", headers={"Cache-Control": "no-store"})
    if previewing:
        response.headers["Cache-Control"] = "private, no-store"
    else:
        public_cache(response)
    out = _service_out(s)
    # In a preview, drafts of the park catalogue are shown too.
    out["attractions"] = [_attraction_out(a) for a in _ordered(db, Attraction, published_only=not previewing)] if s.show_attractions else []
    return out
