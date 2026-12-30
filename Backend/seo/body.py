"""Plain HTML of a page's real text, for search engines.

The website draws its pages with JavaScript, so the page Google downloads first
was empty. This is the same text visitors see. It sits inside the app's root
element and the website replaces it when it starts. No database or S3 code here,
so it can be tested on its own.
"""
from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from html import escape
from typing import Iterable, Optional

from event.share_preview import IST, SITE_NAME, _clean, _parse_datetime, format_duration, format_inr
from schedule.booking_window import booking_closed, open_pickups
from seo.texts import MAIN_PAGE_FOR_TYPE, PAGES, TYPE_LABELS

SITE = "https://www.livingtheadventure.in"


def e(value) -> str:
    return escape(str(value or ""), quote=True)


def lines(text) -> list[str]:
    """Text split at its line breaks, without bullets and empty lines."""
    return [_clean(line).lstrip("•*-▶ ").strip() for line in str(text or "").splitlines() if _clean(line).strip("•*-▶ ")]


def paragraphs(text) -> str:
    return "".join(f"<p>{e(line)}</p>" for line in lines(text))


def bullets(items) -> str:
    rows = [_clean(item) for item in items or [] if _clean(item)]
    return "<ul>" + "".join(f"<li>{e(row)}</li>" for row in rows) + "</ul>" if rows else ""


def section(title: str, html: str) -> str:
    return f"<section><h2>{e(title)}</h2>{html}</section>" if html else ""


def night_before(days: list, event) -> bool:
    """Same rule as Frontend/myapp/src/utils/dayPlan.js: the first part can be the night pickup."""
    if len(days) < 2:
        return False
    chosen = days[0].get("night_before") if isinstance(days[0], dict) else None
    if isinstance(chosen, bool):
        return chosen
    count = getattr(event, "duration_days", None) or 0
    return getattr(event, "event_type", None) not in ("trip", "peak") and count > 0 and len(days) == count + 1


def itinerary_html(value, event=None) -> str:
    """The plan: a JSON list of days, or plain text on older events."""
    days = value
    if isinstance(value, str):
        try:
            days = json.loads(value)
        except ValueError:
            return paragraphs(value)
    if not isinstance(days, list):
        return ""
    night = night_before(days, event)
    word = {"trek": "trek", "adventure": "adventure", "peak": "expedition"}.get(getattr(event, "event_type", None), "trip")
    out = []
    for number, day in enumerate(days, 0 if night else 1):
        if not isinstance(day, dict):
            out.append(paragraphs(day))
            continue
        title = re.sub(r"^\((.*)\)$", r"\1", re.sub(r"^day\s*\d+\s*(?:[:\-–]\s*|(?=\()|$)", "", _clean(day.get("title")), flags=re.I))
        body = paragraphs(day.get("description"))
        note = _clean(day.get("note"))
        if note:
            body += f"<p>Note: {e(note)}</p>"
        if title or body:
            label = (f"Day {number}" if number else f"Night before the {word}") + (f": {title}" if title else "")
            out.append(f"<h3>{e(label)}</h3>{body}")
    return "".join(out)


def open_dates(schedules: Iterable, now: Optional[datetime] = None) -> list[dict]:
    """Dates that can still be booked, soonest first: start, lowest price, cities."""
    now = now or datetime.now(timezone.utc)
    rows = []
    for schedule in schedules or []:
        status = _clean(getattr(schedule, "status", "")).lower()
        data = getattr(schedule, "schedule_data", None) or {}
        start = _parse_datetime((data.get("basic_details") or {}).get("start_datetime"))
        if (status and status != "active") or not start or booking_closed(data, now):
            continue
        prices, cities = [], []
        for pickup in open_pickups(data, now):
            try:
                price = float(pickup.get("price_per_person"))
            except (TypeError, ValueError):
                price = 0
            if price > 0:
                prices.append(price)
            city = _clean(pickup.get("city_name") or (pickup.get("address") or {}).get("city"))
            if city and city not in cities:
                cities.append(city)
        rows.append({"start": start, "price": min(prices) if prices else None, "cities": cities})
    return sorted(rows, key=lambda row: row["start"])


def date_text(row: dict) -> str:
    local = row["start"].astimezone(IST)
    text = f"{local.strftime('%a')}, {local.day} {local.strftime('%B %Y')}"
    if row["cities"]:
        text += f" from {' and '.join(row['cities'])}"
    if row["price"]:
        text += f", {format_inr(row['price'])} per person onwards"
    return text


def breadcrumbs(*steps: tuple[str, str]) -> tuple[str, dict]:
    """((name, path), …) -> (links for the page, schema.org BreadcrumbList)."""
    html = "<nav>" + " / ".join(f'<a href="{e(path)}">{e(name)}</a>' for name, path in steps) + "</nav>"
    data = {
        "@context": "https://schema.org", "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": i, "name": name, "item": f"{SITE}{path}"}
            for i, (name, path) in enumerate(steps, 1)
        ],
    }
    return html, data


def menu() -> str:
    names = [("Home", "/"), ("Treks", "/treks"), ("Adventure activities", "/adventure-activity"), ("Group tours", "/trips"),
             ("Peak expeditions", "/peak-expedition"), ("Upcoming dates", "/events"), ("Development", "/development"),
             ("About", "/about"), ("Contact", "/contact-us"), ("Help", "/help")]
    return "<nav>" + " ".join(f'<a href="{path}">{name}</a>' for name, path in names) + "</nav>"


def event_facts(event) -> str:
    facts = [format_duration(getattr(event, "duration_days", 0), getattr(event, "duration_nights", 0)),
             _clean(getattr(event, "location", "")).rstrip(".")]
    return " · ".join(fact for fact in facts if fact)


def event_link(event, schedules: Iterable = (), heading: str = "") -> str:
    name = _clean(event.title) or SITE_NAME
    facts = event_facts(event)
    dates = open_dates(schedules)
    text = f'<a href="/eventDetails/{int(event.id)}">{e(name)}</a>'
    if heading:
        text = f"<{heading}>{text}</{heading}>"
    detail = ". ".join(part for part in (facts, f"Next date: {date_text(dates[0])}" if dates else "") if part)
    return text + (f"<p>{e(detail)}</p>" if detail else "")


def event_breadcrumbs(event, tabs: dict | None = None) -> tuple[str, dict]:
    """`tabs`: those made in the admin, {key: name}."""
    kind = _clean(getattr(event, "event_type", "")).lower()
    steps = [("Home", "/")]
    if kind in MAIN_PAGE_FOR_TYPE:
        steps.append((TYPE_LABELS[kind], PAGES[MAIN_PAGE_FOR_TYPE[kind]]["path"]))
    elif kind in (tabs or {}):
        steps.append((tabs[kind], f"/explore/{kind}"))
    steps.append((_clean(event.title) or SITE_NAME, f"/eventDetails/{int(event.id)}"))
    return breadcrumbs(*steps)


def event_body(event, schedules: Iterable, more: Iterable = (), image: str = "", tabs: dict | None = None, note: str | None = None) -> str:
    """A trip page's own text: facts, dates, plan, what is included, and similar trips."""
    schedules = list(schedules or [])
    name = _clean(event.title) or SITE_NAME
    kind = _clean(getattr(event, "event_type", "")).lower()
    # Events of a tab made in the admin keep their level in the adventure field.
    level_field = f"{kind if kind in ('trek', 'peak') else 'adventure'}_difficulty_level"
    level = _clean(getattr(event, level_field, "")) if kind not in ("trip", "special_event") else ""
    facts = [event_facts(event), f"Difficulty: {level}" if level else "",
             f"Minimum age: {event.age_requirement} years" if getattr(event, "age_requirement", None) else ""]
    dates = [date_text(row) for row in open_dates(schedules)]
    return (
        event_breadcrumbs(event, tabs)[0]
        + f"<main><h1>{e(name)}</h1>"
        + (f'<img src="{e(image)}" alt="{e(name)}" width="1200" height="630" />' if image else "")
        + f"<p>{e(' · '.join(fact for fact in facts if fact))}</p>"
        + paragraphs(getattr(event, "short_description", ""))
        + section("Event highlights", bullets(getattr(event, "highlights", None)))
        + section("Open dates and prices", bullets(dates))
        + section("Itinerary", itinerary_html(getattr(event, "itinerary", None), event))
        + section("Please note", paragraphs(note))
        + section("Included", bullets(getattr(event, "included_services", None)))
        + section("Not included", bullets(getattr(event, "excluded_services", None)))
        + section("Fitness needed", paragraphs(getattr(event, "fitness_requirement", "")))
        + section("Things to carry", paragraphs(getattr(event, "things_to_carry_text", "")))
        + section("Safety guidelines", paragraphs(getattr(event, "safety_guidelines_text", "")))
        + section("Cancellation policy", paragraphs(getattr(event, "cancellation_policy_text", "")))
        + section("More " + (TYPE_LABELS.get(kind) or (tabs or {}).get(kind) or "trips").lower(), "".join(event_link(other) for other in more))
        + "</main>" + menu()
    )


def main_page_body(page: dict, events: Iterable, schedules_by_event: dict) -> str:
    """Heading, short text and the trips of a main page (home, treks, tours…)."""
    html = [f"<main><h1>{e(page['heading'])}</h1>", *(f"<p>{e(text)}</p>" for text in page["text"])]
    for group, questions in page.get("questions", ()):
        html.append(section(group, "".join(f"<h3>{e(question)}</h3><p>{e(answer)}</p>" for question, answer in questions)))
    events = list(events)
    if page.get("dates_only"):
        rows = [(row["start"], event, row) for event in events for row in open_dates(schedules_by_event.get(event.event_id))]
        for _, event, row in sorted(rows, key=lambda item: item[0]):
            html.append(f'<h2><a href="/eventDetails/{int(event.id)}">{e(_clean(event.title))}</a></h2><p>{e(date_text(row))}</p>')
    else:
        for kind in page["types"]:
            group = [event for event in events if _clean(event.event_type).lower() == kind]
            if group:
                links = "".join(event_link(event, schedules_by_event.get(event.event_id), "h3") for event in group)
                html.append(section(TYPE_LABELS.get(kind) or page.get("labels", {}).get(kind, "Trips"), links))
    return "".join(html) + "</main>" + menu()


def service_body(service, attractions: Iterable = ()) -> str:
    """A Development service's text: description, programme, attractions, questions."""
    html = [f"<main><h1>{e(service.name)}</h1>", paragraphs(service.tagline), paragraphs(service.description)]
    facts = []
    for fact in service.facts or []:
        if isinstance(fact, dict) and _clean(fact.get("value")):
            facts.append(": ".join(part for part in (_clean(fact.get("label")), _clean(fact.get("value"))) if part))
    html.append(bullets(facts))
    for block in service.sections or []:
        if isinstance(block, dict):
            items = [": ".join(part for part in (_clean(item.get("name")), _clean(item.get("text"))) if part)
                     for item in block.get("items") or [] if isinstance(item, dict)]
            html.append(section(_clean(block.get("title")) or "What we offer", paragraphs(block.get("text")) + bullets(items)))
    html.append(section("Adventure park attractions", bullets(
        ": ".join(part for part in (_clean(a.name), _clean(a.text)) if part) for a in attractions)))
    html.append(section("Safety", bullets(item.get("text") for item in service.safety or [] if isinstance(item, dict))))
    for item in service.questions or []:
        if isinstance(item, dict) and _clean(item.get("question")):
            html.append(f"<h3>{e(_clean(item['question']))}</h3>{paragraphs(item.get('answer'))}")
    return "".join(html) + "</main>" + menu()


def fill_root(index_html: str, body: str) -> str:
    """Put the text inside the app's empty root element."""
    return re.sub(r'(<div id="root">)\s*(</div>)', lambda m: m.group(1) + body + m.group(2), index_html, count=1)
