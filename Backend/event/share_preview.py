"""Helpers for social link previews (WhatsApp, Facebook, Telegram, X).

Kept free of database and S3 code so they can be tested on their own.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from io import BytesIO
from typing import Iterable, Optional

from schedule.booking_window import booking_closed, open_pickups

IST = timezone(timedelta(hours=5, minutes=30))

# WhatsApp only shows a large preview image when the file is small.
PREVIEW_SIZE = (1200, 630)
PREVIEW_MAX_BYTES = 280 * 1024


def _parse_datetime(value) -> Optional[datetime]:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    # Schedule times are entered in India time without an offset.
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=IST)


def _clean(text) -> str:
    return " ".join(str(text or "").split()).strip()


def format_inr(amount) -> str:
    """2399 -> '₹2,399' using Indian digit grouping."""
    value = int(round(float(amount)))
    digits = str(abs(value))
    if len(digits) > 3:
        head, tail = digits[:-3], digits[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        digits = ",".join(groups + [tail])
    return f"₹{digits}"


def format_duration(days, nights) -> str:
    days = int(days or 0)
    nights = int(nights or 0)
    if not days and not nights:
        return ""
    if nights:
        return f"{days}D/{nights}N"
    return f"{days} Day" if days == 1 else f"{days} Days"


def next_departure(schedules: Iterable, now: Optional[datetime] = None):
    """Return (start_datetime, lowest_price) for the soonest active future schedule.

    Mirrors the event page: only active schedules that can still be booked.
    The lowest price is taken across all active future schedules.
    """
    now = now or datetime.now(timezone.utc)
    soonest = None
    lowest = None
    for schedule in schedules or []:
        status = _clean(getattr(schedule, "status", "") or "").lower()
        if status and status != "active":
            continue
        data = getattr(schedule, "schedule_data", None) or {}
        basic = data.get("basic_details") or {}
        start = _parse_datetime(basic.get("start_datetime"))
        if not start or booking_closed(data, now):
            continue
        if soonest is None or start < soonest:
            soonest = start
        for pickup in open_pickups(data, now):
            try:
                price = float(pickup.get("price_per_person"))
            except (TypeError, ValueError):
                continue
            if price > 0 and (lowest is None or price < lowest):
                lowest = price
    return soonest, lowest


def build_share_text(event, schedules: Iterable = (), now: Optional[datetime] = None) -> tuple[str, str]:
    """Return (title, description) for og:title / og:description.

    Title is the real event name (not the SEO keyword list).
    Description starts with the key facts, then the short summary.
    """
    title = _clean(getattr(event, "title", "")) or "Living The Adventure"

    start, price = next_departure(schedules, now)
    facts = []
    duration = format_duration(getattr(event, "duration_days", 0), getattr(event, "duration_nights", 0))
    if duration:
        facts.append(duration)
    location = _clean(getattr(event, "location", ""))
    if location:
        facts.append(location.rstrip("."))
    if price:
        facts.append(f"From {format_inr(price)}")
    if start:
        local = start.astimezone(IST)
        facts.append(f"Next batch {local.strftime('%a')}, {local.day} {local.strftime('%b')}")

    summary = _clean(getattr(event, "short_description", "") or getattr(event, "seo_description", ""))
    description = " · ".join(facts)
    if summary:
        description = f"{description}. {summary}" if description else summary
    if not description:
        description = f"Explore {title} with Living The Adventure."
    if len(description) > 200:
        description = description[:197].rsplit(" ", 1)[0].rstrip(",.;") + "…"
    return title, description


SITE_NAME = "Living The Adventure"


def next_window(schedules: Iterable, now: Optional[datetime] = None):
    """(start, end) of the soonest active schedule that has not ended yet, or (None, None)."""
    now = now or datetime.now(timezone.utc)
    best = (None, None)
    for schedule in schedules or []:
        status = _clean(getattr(schedule, "status", "") or "").lower()
        if status and status != "active":
            continue
        basic = (getattr(schedule, "schedule_data", None) or {}).get("basic_details") or {}
        start = _parse_datetime(basic.get("start_datetime"))
        end = _parse_datetime(basic.get("end_datetime")) or start
        if not start or not end or end < now:
            continue
        if best[0] is None or start < best[0]:
            best = (start, end)
    return best


def looks_like_keyword_list(text: str) -> bool:
    """True for "gorakhgad trek, gorakhgad fort, trek to gorakhgad, ..." style text.

    Google shows ~60 characters of a title and treats keyword lists as spam,
    so those are not used as the page title or description.
    """
    separators = sum(text.count(mark) for mark in (",", "/", "|"))
    return separators >= 3


def google_text(event, schedules: Iterable = (), now: Optional[datetime] = None) -> tuple[str, str]:
    """(page title, meta description) for Google, from the admin's search title/description.

    Falls back to the event name and the share description when those are empty,
    too long, or a keyword list.
    """
    name, share_description = build_share_text(event, schedules, now)
    seo_title = _clean(getattr(event, "seo_title", ""))
    title = seo_title if seo_title and len(seo_title) <= 70 and not looks_like_keyword_list(seo_title) else name
    if SITE_NAME.lower() not in title.lower():
        title = f"{title} | {SITE_NAME}"
    seo_description = _clean(getattr(event, "seo_description", ""))
    description = seo_description if len(seo_description) >= 50 and not looks_like_keyword_list(seo_description) else share_description
    if len(description) > 300:
        description = description[:297].rsplit(" ", 1)[0].rstrip(",.;") + "…"
    return title, description


def _on_sale_since(schedules: Iterable, start: datetime) -> Optional[datetime]:
    """When the date starting at `start` was put on the website (saved in UTC)."""
    for schedule in schedules or []:
        basic = (getattr(schedule, "schedule_data", None) or {}).get("basic_details") or {}
        created = getattr(schedule, "created_at", None)
        if created and _parse_datetime(basic.get("start_datetime")) == start:
            return created if created.tzinfo else created.replace(tzinfo=timezone.utc)
    return None


def event_structured_data(event, schedules: Iterable, url: str, image: str = "",
                          now: Optional[datetime] = None) -> Optional[dict]:
    """schema.org Event for Google (dates, place, price). None when no upcoming date."""
    schedules = list(schedules or [])
    start, end = next_window(schedules, now)
    if not start:
        return None
    _, price = next_departure(schedules, now)
    location = _clean(getattr(event, "location", "")).rstrip(".") or "India"
    data = {
        "@context": "https://schema.org",
        "@type": "Event",
        "name": _clean(getattr(event, "title", "")) or SITE_NAME,
        "description": _clean(getattr(event, "short_description", "") or getattr(event, "seo_description", "")),
        "startDate": start.astimezone(IST).isoformat(),
        "endDate": (end or start).astimezone(IST).isoformat(),
        "eventStatus": "https://schema.org/EventScheduled",
        "eventAttendanceMode": "https://schema.org/OfflineEventAttendanceMode",
        "location": {
            "@type": "Place",
            "name": location,
            "address": {"@type": "PostalAddress", "addressLocality": location, "addressCountry": "IN"},
        },
        "organizer": {"@type": "Organization", "name": SITE_NAME, "url": "https://www.livingtheadventure.in"},
        # Our own trek leaders run every event.
        "performer": {"@type": "Organization", "name": SITE_NAME},
        "url": url,
    }
    if image:
        data["image"] = [image]
    if price:
        data["offers"] = {
            "@type": "Offer",
            "price": str(int(round(price))),
            "priceCurrency": "INR",
            "availability": "https://schema.org/InStock",
            "url": url,
        }
        on_sale = _on_sale_since(schedules, start)
        if on_sale:
            data["offers"]["validFrom"] = on_sale.astimezone(IST).isoformat(timespec="seconds")
    return data


def inject_head(index_html: str, head_tags: str, title: str, description: str) -> str:
    """Put the event's title/description into the website's index.html and add extra head tags."""
    from html import escape
    import re

    safe_title = escape(title, quote=True)
    safe_description = escape(description, quote=True)
    page = re.sub(r"<title>.*?</title>", f"<title>{safe_title}</title>", index_html, count=1, flags=re.S)
    page, found = re.subn(
        r'<meta\s+name="description"\s+content="[^"]*"\s*/?>',
        f'<meta name="description" content="{safe_description}" />',
        page, count=1,
    )
    if not found:
        head_tags = f'<meta name="description" content="{safe_description}" />\n' + head_tags
    return page.replace("</head>", head_tags + "\n</head>", 1)


def make_preview_jpeg(image_bytes: bytes) -> bytes:
    """Crop an image to 1200x630 and compress it below ~280 KB for link previews."""
    from PIL import Image, ImageOps  # imported lazily: only this endpoint needs Pillow

    with Image.open(BytesIO(image_bytes)) as source:
        image = ImageOps.exif_transpose(source)
        if image.mode not in ("RGB", "L"):
            background = Image.new("RGB", image.size, (0, 0, 0))
            rgba = image.convert("RGBA")
            background.paste(rgba, mask=rgba.split()[-1])
            image = background
        image = image.convert("RGB")
        image = ImageOps.fit(image, PREVIEW_SIZE, method=Image.LANCZOS, centering=(0.5, 0.45))

        output = b""
        for quality in (82, 74, 66, 58, 50):
            buffer = BytesIO()
            image.save(buffer, format="JPEG", quality=quality, optimize=True, progressive=True)
            output = buffer.getvalue()
            if len(output) <= PREVIEW_MAX_BYTES:
                break
        return output
