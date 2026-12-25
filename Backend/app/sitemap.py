"""sitemap.xml for Google: the main website pages plus every published event and service.

The website (www.livingtheadventure.in) forwards /sitemap.xml here, so new
events are listed automatically without redeploying the site.

Each event also lists its poster (Google image sitemap), using the same lasting
link as the page's share preview: the stored S3 links expire after a few hours.
"""
from xml.sax.saxutils import escape

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from database.database import get_db
from event.model.model import Event
from services.api import published_services
from website_tabs.api import added_tabs

SITE = "https://www.livingtheadventure.in"

# Main pages people land on (category pages from the website's menu).
MAIN_PAGES = (
    ("/", "1.0"),
    ("/treks", "0.8"),
    ("/trips", "0.8"),
    ("/adventure-activity", "0.8"),
    ("/peak-expedition", "0.8"),
    ("/events", "0.8"),
    ("/development", "0.7"),
    ("/about", "0.4"),
    ("/contact-us", "0.4"),
    ("/help", "0.3"),
)

router = APIRouter(include_in_schema=False)


@router.get("/sitemap.xml")
def sitemap(db: Session = Depends(get_db)):
    rows = []
    for path, priority in MAIN_PAGES:
        rows.append(f"<url><loc>{SITE}{path}</loc><changefreq>weekly</changefreq><priority>{priority}</priority></url>")

    for tab in added_tabs(db):
        lastmod = f"<lastmod>{tab.updated_at.date().isoformat()}</lastmod>" if tab.updated_at else ""
        rows.append(f"<url><loc>{SITE}/explore/{escape(tab.key)}</loc>{lastmod}<changefreq>weekly</changefreq><priority>0.8</priority></url>")

    events = db.query(Event).filter(Event.status == "published").order_by(Event.id).all()
    for event in events:
        changed = getattr(event, "updated_at", None) or getattr(event, "created_at", None)
        lastmod = f"<lastmod>{changed.date().isoformat()}</lastmod>" if changed else ""
        loc = escape(f"{SITE}/eventDetails/{event.id}")
        image = ""
        if event.poster_horizontal_1_url or event.cover_image_url:
            image = f"<image:image><image:loc>{SITE}/api/events/{event.id}/share-image.jpg</image:loc></image:image>"
        rows.append(f"<url><loc>{loc}</loc>{lastmod}<changefreq>weekly</changefreq><priority>0.9</priority>{image}</url>")

    for service in published_services(db):
        lastmod = f"<lastmod>{service.updated_at.date().isoformat()}</lastmod>" if service.updated_at else ""
        rows.append(f"<url><loc>{SITE}/development/{escape(service.slug)}</loc>{lastmod}<changefreq>monthly</changefreq><priority>0.7</priority></url>")

    body = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"'
        ' xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n'
        + "\n".join(rows)
        + "\n</urlset>\n"
    )
    return Response(
        content=body,
        media_type="application/xml",
        headers={"Cache-Control": "public, max-age=3600, stale-while-revalidate=86400"},
    )
