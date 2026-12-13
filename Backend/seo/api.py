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

router = APIRouter(prefix="/seo", include_in_schema=False)


@router.get("/page/{name}", response_class=HTMLResponse)
def page_for_search(name: str, db: Session = Depends(get_db)):
    page = PAGES.get(name)
    if not page:
        raise HTTPException(status_code=404, detail="Page not found")

    events, schedules = [], defaultdict(list)
    if page["types"]:
        events = [event for event in db.query(Event).filter(Event.status == "published").order_by(Event.id).all()
                  if (event.event_type or "").strip().lower() in page["types"]]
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
