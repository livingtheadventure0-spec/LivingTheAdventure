// Every upcoming trip date, soonest first (Backend/event/departures.py). Kept for 5 minutes.
import axios from "axios";
import { apiUrl } from "./config.js";
import { peek, shared } from "./shared.js";

const KEY = "departures";

export const loadDepartures = () => shared(KEY, async () => {
    const { data } = await axios.get(apiUrl("/events/departures"));
    return Array.isArray(data?.departures) ? data.departures : [];
}, 5 * 60_000);

/** The dates already loaded, or undefined. */
export const peekDepartures = () => peek(KEY);
