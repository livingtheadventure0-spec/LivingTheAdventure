import axios from "axios";
import { apiUrl } from "../../../api/config.js";
import { ApiError } from "../../../api/errors.js";
import { peek, shared } from "../../../api/shared.js";
import { inRow, isRowOnly } from "../../../tabs/tabs.js";

const fetchEvents = (event_type) => shared(`events:${event_type}`, () => loadEvents(event_type), 5 * 60_000);

/** Events already loaded for this page, or undefined. */
export const peekEvents = (event_type) => peek(`events:${event_type}`);

const loadEvents = async (event_type) => {
    if (event_type === "peek") return fetchEvents("peak"); // the page's banners say "peek", its trips "peak"
    if (isRowOnly(event_type)) return (await fetchEvents("home")).filter((event) => inRow(event, event_type));
    try {
        const url =
            event_type === "home"
                ? apiUrl(`/events/?skip=0&limit=200`)
                : apiUrl(`/events/by-type/${event_type}`);

        const response = await axios.get(url);
        return Array.isArray(response.data) ? response.data : [];
    } catch (err) {
        // No events for this filter -> empty state, not a crash.
        if (err?.response?.status === 404) return [];

        const detail = err?.response?.data?.detail || err?.response?.data?.message || "";
        throw new ApiError(detail || "Failed to load events", {
            status: err?.response?.status,
            detail,
        });
    }
};

export default fetchEvents;
