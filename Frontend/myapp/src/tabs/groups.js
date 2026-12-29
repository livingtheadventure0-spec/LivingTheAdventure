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
