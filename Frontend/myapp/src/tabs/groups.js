// Groups of trips made in the admin's Tab manager, e.g. Near Pune, Sahyadri or Upcoming events.
// They come with the tabs: GET /tabs -> { tabs, groups } (Backend/trip_groups/api.py)
import { FaMapMarkedAlt, FaRegCalendarAlt } from "react-icons/fa";
import { statusKey } from "../components/Common/EventCard/eventCardData.js";

/** A group in the shape of a tab, so rows, the page name and View all can use it like one. */
export const toGroup = (saved) => ({
    ...saved,
    path: `/explore/${saved.key}`,
    viewAll: `/explore/${saved.key}`,
    short: saved.name,
    Icon: saved.kind === "dates" ? FaRegCalendarAlt : FaMapMarkedAlt,
});

/** Its place among the groups inside a page (`key`: that page's tab), or -1 when it isn't shown there. */
export function pagePlace(group, key) {
    const set = group.pages?.[key];
    if (set === undefined) return group.show_on_pages ? 1000 + (group.position || 0) : -1; // never arranged there: after the others
    return set;
}

/** Where its row goes on the home page, between the rows of `tabs` (0, 1, 2…). */
export function homePlace(group, tabs) {
    if (group.home_place === "top") return -1;
    const place = tabs.findIndex((tab) => tab.key === group.home_place);
    return place < 0 ? Infinity : place + 0.5;
}

/**
 * The trips of a group, soonest date first and finished ones last.
 * `nextOf(event)`: the date of its next open departure, if it has one.
 */
export function groupEvents(group, events, nextOf) {
    const done = (event) => statusKey(event.state) === "done";
    const picked = new Set(group.event_ids);
    const inside = group.kind === "dates"
        ? (event) => Boolean(nextOf(event)) && !done(event)
        : (event) => picked.has(event.id);
    return events.filter(inside).sort((a, b) => done(a) - done(b)
        || (nextOf(a)?.getTime() ?? Infinity) - (nextOf(b)?.getTime() ?? Infinity));
}
