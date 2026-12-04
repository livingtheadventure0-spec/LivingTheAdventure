"""sitemap.xml for Google: the main website pages plus every published event.

The website (www.livingtheadventure.in) forwards /sitemap.xml here, so new
events are listed automatically without redeploying the site.
"""
from xml.sax.saxutils import escape

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from database.database import get_db
from event.model.model import Event

SITE = "https://www.livingtheadventure.in"

# Main pages people land on (category pages from the website's menu).
MAIN_PAGES = (
    ("/", "1.0"),
    ("/treks", "0.8"),
    ("/trips", "0.8"),
    ("/adventure-activity", "0.8"),
    ("/peak-expedition", "0.8"),
    ("/park-development-design", "0.5"),
)

router = APIRouter(include_in_schema=False)


@router.get("/sitemap.xml")
def sitemap(db: Session = Depends(get_db)):
    rows = []
    for path, priority in MAIN_PAGES:
        rows.append(f"<url><loc>{SITE}{path}</loc><changefreq>weekly</changefreq><priority>{priority}</priority></url>")

    events = db.query(Event).filter(Event.status == "published").order_by(Event.id).all()
    for event in events:
        changed = getattr(event, "updated_at", None) or getattr(event, "created_at", None)
        lastmod = f"<lastmod>{changed.date().isoformat()}</lastmod>" if changed else ""
        loc = escape(f"{SITE}/eventDetails/{event.id}")
        rows.append(f"<url><loc>{loc}</loc>{lastmod}<changefreq>weekly</changefreq><priority>0.9</priority></url>")

    body = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(rows)
        + "\n</urlset>\n"
    )
    return Response(
        content=body,
        media_type="application/xml",
        headers={"Cache-Control": "public, max-age=3600, stale-while-revalidate=86400"},
    )
