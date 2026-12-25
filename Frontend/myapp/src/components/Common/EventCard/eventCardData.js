// Data helpers for the event card (status, price, next date, title tidy-up).
import axios from "axios";
import { apiUrl } from "../../../api/config.js";
import { peek, shared } from "../../../api/shared.js";
import { preferWebp } from "../webp.js";
import { bookingClosed } from "../../../utils/bookingWindow.js";

// Booking status shown on each card, in the order the page lists them.
export const STATUS = {
    open: { label: "Booking open", dot: "bg-emerald-400", rank: 0 },
    live: { label: "Happening now", dot: "bg-sky-400", rank: 1 },
    soon: { label: "Coming soon", dot: "bg-amber-400", rank: 2 },
    done: { label: "Completed", dot: "bg-neutral-500", rank: 3 },
};

export function fetchScheduleSummary() {
    return shared("schedule-summary", loadScheduleSummary, 5 * 60_000);
}

/** Dates and prices already loaded, or undefined. */
export const peekScheduleSummary = () => peek("schedule-summary");

async function loadScheduleSummary() {
    const { data } = await axios.get(apiUrl("/event-schedules/"), { params: { limit: 500 } });
    const now = Date.now();
    const summary = new Map();
    for (const schedule of Array.isArray(data) ? data : []) {
        if (String(schedule?.status || "active").toLowerCase() !== "active") continue;
        const details = schedule?.schedule_data || {};
        const start = new Date(details.basic_details?.start_datetime);
        if (Number.isNaN(start.getTime()) || bookingClosed(details, now)) continue;
        const entry = summary.get(schedule.event_id) || { next: null, price: null, cities: new Set() };
        if (!entry.next || start < entry.next) entry.next = start;
        for (const pickup of details.pickups || []) {
            const price = Number(pickup?.price_per_person);
            if (price > 0 && (entry.price === null || price < entry.price)) entry.price = price;
            const city = String(pickup?.city_name || "").trim().toLowerCase();
            if (city) entry.cities.add(city);
        }
        summary.set(schedule.event_id, entry);
    }
    return summary;
}

export const formatPrice = (value) => `₹${Math.round(value).toLocaleString("en-IN")}`;
export const formatDate = (date) => date.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });

export function statusKey(state) {
    const value = String(state || "").toLowerCase();
    if (value.startsWith("launch")) return "open";
    if (value.startsWith("in progress")) return "live";
    if (value.startsWith("upcoming")) return "soon";
    if (value.startsWith("complete")) return "done";
    return "soon";
}

/** "GORAKHGAD CLIMBING & TREK" -> "Gorakhgad Climbing & Trek"; normal titles are left alone. */
export function displayTitle(title) {
    const text = String(title || "").replace(/\s+/g, " ").replace(/\s+,/g, ",").trim();
    if (!text || text !== text.toUpperCase()) return text;
    return text.toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (_, sep, letter) => sep + letter.toUpperCase());
}

export function formatDuration(days, nights) {
    const d = Number(days) || 0;
    const n = Number(nights) || 0;
    if (!d && !n) return "";
    if (n) return `${d}D / ${n}N`;
    return `${d} ${d === 1 ? "Day" : "Days"}`;
}

/** Tall cards show the vertical poster and wide ones the event page's wide photo (undefined: use the cover). */
export const cardPhoto = (raw, wide) =>
    [wide ? "poster_horizontal_1_url" : "poster_vertical_3_url"].find((field) => raw[field]);

/** Turn an event from the API (plus the schedule summary) into what the card shows. */
export function toCardEvent(raw, scheduleSummary, wide = false) {
    const plan = scheduleSummary?.get?.(raw.event_id) || {};
    const photo = (field) => preferWebp(raw[field], raw.webp_urls?.[field]);
    const fallbackField = raw.cover_image_url ? "cover_image_url" : "poster_horizontal_1_url";
    return {
        id: raw.id,
        uuid: raw.event_id ?? raw.id,
        title: displayTitle(raw.title),
        image: photo(cardPhoto(raw, wide) || fallbackField),
        fallbackImage: photo(fallbackField),
        location: String(raw.location || "").trim().replace(/\.$/, ""),
        duration: formatDuration(raw.duration_days, raw.duration_nights),
        difficulty: String(raw.adventure_difficulty_level || raw.trek_difficulty_level || raw.peak_difficulty_level || "").trim(),
        price: plan.price ?? null,
        next: plan.next ?? null,
        status: statusKey(raw.state),
    };
}
