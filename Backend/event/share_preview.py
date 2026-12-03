"""Helpers for social link previews (WhatsApp, Facebook, Telegram, X).

Kept free of database and S3 code so they can be tested on their own.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from io import BytesIO
from typing import Iterable, Optional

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

    Mirrors the event page: only active schedules whose end time has not passed.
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
        end = _parse_datetime(basic.get("end_datetime")) or start
        if not start or not end or end < now:
            continue
        if soonest is None or start < soonest:
            soonest = start
        for pickup in data.get("pickups") or []:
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
