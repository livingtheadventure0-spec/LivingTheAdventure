"""The website's main pages for search engines: GET /seo/page/{name}.

Frontend/myapp/vercel.json sends only crawlers here. They get the normal website
page with its own title, description, main address and real text already in it.
"""
from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session

from database.database import get_db
from event.model.model import Event
from schedule.model.model import EventSchedule
from seo.body import SITE, breadcrumbs, main_page_body
from seo.texts import PAGES
from services.api import crawler_page
from trip_groups.service import visible_groups
from website_tabs.api import added_tabs, all_tabs

router = APIRouter(prefix="/seo", include_in_schema=False)


@router.get("/page/{name}", response_class=HTMLResponse)
def page_for_search(name: str, db: Session = Depends(get_db)):
    page = PAGES.get(name)
    if not page:
        raise HTTPException(status_code=404, detail="Page not found")
    tabs = added_tabs(db)
    if name in ("home", "events"):  # these list every kind of trip, so also the tabs made in the admin
        page = {**page, "types": (*page["types"], *(t.key for t in tabs)), "labels": {t.key: t.name for t in tabs}}
    return _page(name, page, db)


@router.get("/tab/{key}", response_class=HTMLResponse)
def tab_for_search(key: str, db: Session = Depends(get_db)):
    """A tab or a trip group made in the admin (/explore/<key> on the website)."""
    tab = next((t for t in added_tabs(db) if t.key == key.lower()), None)
    group = None if tab else next((g for g in visible_groups(db) if g.key == key.lower()), None)
    if group:
        return _group_page(group, db)
    if not tab:
        raise HTTPException(status_code=404, detail="Page not found")
    description = " ".join((tab.description or "").split())
    short = description if len(description) <= 160 else description[:157].rsplit(" ", 1)[0] + "…"
    return _page(tab.key, {
        "path": f"/explore/{tab.key}",
        # The same words as Frontend/myapp/src/tabs/TabPage.jsx
        "title": f"{tab.heading or tab.name} | Living The Adventure",
        "description": short or f"{tab.name} with Living The Adventure, Pune. See upcoming dates and prices and book online.",
        "heading": tab.heading or tab.name,
        "text": [description] if description else [],
        "types": (tab.key,),
        "labels": {tab.key: tab.name},
    }, db)


def _group_page(group, db: Session) -> HTMLResponse:
    """The same words as Frontend/myapp/src/tabs/TabPage.jsx"""
    labels = {t.key: t.name for t in all_tabs(db) if t.visible}
    page = {
        "path": f"/explore/{group.key}",
        "title": f"{group.name} | Living The Adventure",
        "description": f"{group.name} with Living The Adventure, Pune. See upcoming dates and prices and book online.",
        "heading": group.name,
        "text": [],
        "types": tuple(labels),
        "labels": labels,
        "dates_only": group.kind == "dates",
    }
    if group.kind == "picked":
        page["ids"] = set(group.event_ids or [])
    return _page(group.key, page, db)


def _page(name: str, page: dict, db: Session) -> HTMLResponse:
    events, schedules = [], defaultdict(list)
    if page["types"]:
        events = [event for event in db.query(Event).filter(Event.status == "published").order_by(Event.id).all()
                  if (event.event_type or "").strip().lower() in page["types"]
                  and ("ids" not in page or event.id in page["ids"])]
        ids = [event.event_id for event in events if event.event_id]
        for schedule in db.query(EventSchedule).filter(EventSchedule.event_id.in_(ids)).all() if ids else []:
            schedules[schedule.event_id].append(schedule)

    with_photo = next((event for event in events if event.poster_horizontal_1_url or event.cover_image_url), None)
    image = f"{SITE}/api/events/{with_photo.id}/share-image.jpg" if with_photo else f"{SITE}/service-photos/hero-development.jpg"
    body = main_page_body(page, events, schedules)
    data = []
    if name == "home":
        # Tells Google the site's name for its results.
        data.append({"@context": "https://schema.org", "@type": "WebSite", "name": "Living The Adventure", "url": f"{SITE}/"})
    else:
        crumbs, crumb_data = breadcrumbs(("Home", "/"), (page["heading"], page["path"]))
        body = crumbs + body
        data.append(crumb_data)
    return crawler_page(page["title"], page["description"], page["path"], image, body, *data)
