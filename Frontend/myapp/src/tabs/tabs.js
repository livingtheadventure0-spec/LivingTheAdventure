// The website's tabs: Tours, Treks… and the ones added in the admin's Tab manager (e.g. Camping).
// Their order in the admin is the order of the menu and of the home page rows.
// Backend: GET /tabs (Backend/website_tabs/api.py)
import { useEffect, useState } from "react";
import {
    FaBicycle, FaCamera, FaCampground, FaCar, FaChild, FaFire, FaHiking, FaHorse, FaMapMarkedAlt, FaMountain,
    FaParachuteBox, FaSchool, FaShip, FaSnowflake, FaStar, FaSuitcaseRolling, FaTree, FaUmbrellaBeach, FaUtensils, FaWater,
} from "react-icons/fa";
import { apiUrl } from "../api/config.js";
import { peek, shared } from "../api/shared.js";
import { toGroup } from "./groups.js";

// The same names as ICONS in AdminFrontend/my-project/src/Tabs/tabOptions.js
const ICONS = {
    tent: FaCampground, campfire: FaFire, water: FaWater, boat: FaShip, bike: FaBicycle, car: FaCar, camera: FaCamera,
    beach: FaUmbrellaBeach, snow: FaSnowflake, star: FaStar, map: FaMapMarkedAlt, parachute: FaParachuteBox,
    horse: FaHorse, family: FaChild, school: FaSchool, food: FaUtensils,
};

// Tabs whose pages are in this website's code. `also`: other pages of the same tab;
// `rows`: names typed on events that mean this tab's row on the home page.
const BUILTIN = {
    trip: { name: "Tours", path: "/trips", viewAll: "/trip", also: ["/trip"], short: "Tours", hint: "Group tours in India and abroad", Icon: FaSuitcaseRolling, rows: ["trip", "trips", "tour", "tours"] },
    trek: { name: "Treks", path: "/treks", viewAll: "/trek", also: ["/trek"], short: "Treks", hint: "Fort and peak treks", Icon: FaHiking, rows: ["trek", "treks"] },
    adventure: { name: "Adventure Activity", path: "/adventure-activity", viewAll: "/adventure", also: ["/adventure"], short: "Adventure", hint: "Rappelling, climbing and more", Icon: FaCampground, rows: ["adventure", "adventure activity", "adventure activities"] },
    peak: { name: "Peak Expedition", path: "/peak-expedition", viewAll: "/peak", also: ["/peak", "/peek"], short: "Peaks", hint: "Summit climbs and expeditions", Icon: FaMountain, rows: ["peak", "peak expedition", "peak expeditions"] },
    special_event: { name: "Special Event", path: "/special_event", viewAll: "/special_event", short: "Special", hint: "One-off events", Icon: FaStar, rows: ["special event", "special events"], shape: "horizontal", menu: false },
    best_of_the_year: { name: "Best Of The Year", path: "/best_of_the_year", viewAll: "/best_of_the_year", short: "Best", hint: "This year's favourites", Icon: FaStar, rows: ["best of the year"], shape: "horizontal", menu: false },
    development: { name: "Development", path: "/development", viewAll: "/development", short: "Develop", hint: "Camps, adventure parks and training", aria: "Development: camps, adventure parks and training", Icon: FaTree, rows: [], home: false },
};

const toTab = (saved) => {
    const own = BUILTIN[saved.key];
    const path = `/explore/${saved.key}`;
    return {
        ...saved,
        ...(own || { path, viewAll: `${path}/all`, short: saved.name, hint: `See all ${saved.name}`, Icon: ICONS[saved.icon] || FaStar, rows: [saved.name.toLowerCase()] }),
    };
};

// Used until the server answers, and if it can't.
const USUAL = Object.entries(BUILTIN).map(([key, own]) => toTab({
    key, builtin: true, poster_shape: own.shape || "vertical", poster_size: "medium",
    show_on_home: own.home !== false, show_in_menu: own.menu !== false,
}));

const KEY = "tabs";
const STORE = "lta_tabs"; // the last answer, so the menu doesn't change while the page opens

const loadAnswer = () => shared(KEY, async () => {
    const response = await fetch(apiUrl("/tabs"), { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`Request failed (${response.status})`);
    const { tabs, groups } = await response.json();
    if (!Array.isArray(tabs)) throw new Error("Unexpected answer");
    // A tab of the website that this copy of its code doesn't have yet is left out.
    const usable = tabs.filter((tab) => !tab.builtin || BUILTIN[tab.key]);
    try { localStorage.setItem(STORE, JSON.stringify(usable)); } catch { /* storage full or blocked */ }
    return { tabs: usable.map(toTab), groups: (Array.isArray(groups) ? groups : []).map(toGroup) };
}, 5 * 60_000);

export const loadTabs = () => loadAnswer().then((answer) => answer.tabs);
export const peekTabs = () => peek(KEY)?.tabs;

/** The groups of trips made in the admin (see groups.js). They arrive together with the tabs. */
export const peekGroups = () => peek(KEY)?.groups || [];

function rememberedTabs() {
    try {
        const saved = JSON.parse(localStorage.getItem(STORE) || "null");
        return Array.isArray(saved) && saved.length ? saved.map(toTab) : null;
    } catch {
        return null;
    }
}

/** { tabs, groups, status }: status is "loading", "ready" or "failed" (then `tabs` are the last known ones). */
export function useTabs() {
    const [state, setState] = useState(() => {
        const ready = peekTabs();
        return ready ? { tabs: ready, groups: peekGroups(), status: "ready" } : { tabs: rememberedTabs() || USUAL, groups: [], status: "loading" };
    });
    useEffect(() => {
        let active = true;
        loadAnswer()
            .then(({ tabs, groups }) => { if (active) setState({ tabs, groups, status: "ready" }); })
            .catch(() => { if (active) setState((now) => ({ ...now, status: "failed" })); });
        return () => { active = false; };
    }, []);
    return state;
}

const clean = (value) => String(value || "").trim().toLowerCase();
/** The key of the tab an event or banner type belongs to. */
export const keyOfType = (type) => (clean(type) === "peek" ? "peak" : clean(type).replace(/\s+/g, "_"));
const keyOfRow = Object.fromEntries(Object.entries(BUILTIN).flatMap(([key, own]) => own.rows.map((row) => [row, key])));

/** Rows that hold trips of any type: a trip belongs to one by its "Home page row". */
export const isRowOnly = (key) => key === "special_event" || key === "best_of_the_year";
export const inRow = (event, key) => keyOfType(event.event_type) === key || keyOfRow[clean(event.label)] === key;

/** False for a trip whose tab, made in the admin, is hidden now. `tabs` is null when the server didn't answer. */
export function isShown(event, tabs) {
    const type = keyOfType(event.event_type);
    return !tabs || Boolean(BUILTIN[type]) || tabs.some((tab) => tab.key === type);
}

/**
 * The home page rows, in the Tab manager's order: [{ tab, title, events }].
 * An event sits in the row named on it ("Home page row" in the admin). Other row names,
 * such as "Popular", come after the tabs. `tabs` is null when the server didn't answer:
 * then nothing is hidden.
 */
export function homeRows(events, tabs) {
    const order = tabs || USUAL;
    const rows = new Map();
    for (const event of events) {
        const type = keyOfType(event.event_type);
        if (!isShown(event, tabs)) continue;
        const label = clean(event.label);
        const key = keyOfRow[label]
            || order.find((tab) => !tab.builtin && (clean(tab.name) === label || (!label && tab.key === type)))?.key;
        const place = order.findIndex((tab) => tab.key === key);
        if (tabs && key && (place < 0 || !order[place].show_on_home)) continue;
        const id = key || `row:${label}`;
        if (!rows.has(id)) {
            const tab = order[place] || null;
            rows.set(id, { id, tab, title: tab?.name || event.label || "More", place: tab ? place : order.length, events: [] });
        }
        rows.get(id).events.push(event);
    }
    return [...rows.values()].sort((a, b) => a.place - b.place);
}

/** The tab an event type belongs to ("peek" and "Peak" are both the peak tab). */
export const tabOfType = (type, tabs = peekTabs() || USUAL) => tabs.find((tab) => tab.key === keyOfType(type));

/** What kind of trip this is, in words: "camping" -> "Camping", "trip" -> "Tours". */
export const typeName = (type, tabs) =>
    tabOfType(type, tabs)?.name || String(type || "").replace(/[-_]+/g, " ");
