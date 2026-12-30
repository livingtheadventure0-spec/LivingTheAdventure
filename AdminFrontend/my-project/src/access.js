// Who can see what in the admin. Keep the area keys in step with
// Backend/admin/service/access.py (the backend is what really enforces them).
import { useEffect, useState } from "react";
import API from "./api";
import { NAV_GROUPS } from "./components/Navbar/menu";

export const AREAS = [
    { key: "events", label: "Events", hint: "Events, dates & prices, special lists, website tabs, Development services" },
    { key: "heroes", label: "Home banners", hint: "The big banners on the website" },
    { key: "bookings", label: "Bookings", hint: "Bookings, trip calendar, rosters, vendors & coupon codes" },
    { key: "customers", label: "Customers", hint: "Customer accounts list" },
    { key: "insights", label: "Insights", hint: "Dashboard and Analytics" },
    { key: "logs", label: "Logs", hint: "Who did what in the admin" },
    { key: "mailbox", label: "Mailbox", hint: "Read and reply to info@ email" },
];

/** Which area each admin page needs. "super" = super admin only, null = everyone. */
export function areaForPath(pathname) {
    if (pathname.startsWith("/admin/admins")) return "super";
    if (pathname.startsWith("/admin/home") || pathname.startsWith("/admin/events") || pathname.startsWith("/admin/guides") || pathname.startsWith("/admin/filters") || pathname.startsWith("/admin/tabs") || pathname.startsWith("/admin/development")) return "events";
    if (pathname.startsWith("/admin/heroes")) return "heroes";
    if (pathname.startsWith("/admin/bookings") || pathname.startsWith("/admin/trips") || pathname.startsWith("/admin/enquiries") || pathname.startsWith("/admin/coupons") || pathname.startsWith("/admin/reviews") || pathname.startsWith("/admin/waitlist") || pathname.startsWith("/admin/cancel-requests") || pathname.startsWith("/admin/cancel-trip") || pathname.startsWith("/admin/part-payments") || pathname.startsWith("/admin/vendors")) return "bookings";
    if (pathname.startsWith("/admin/users")) return "customers";
    if (pathname.startsWith("/admin/dashboard") || pathname.startsWith("/admin/analytics")) return "insights";
    if (pathname.startsWith("/admin/logs")) return "logs";
    if (pathname.startsWith("/admin/mailbox")) return "mailbox";
    return null;
}

const MENU_LINKS = NAV_GROUPS.flatMap((group) => group.links);
// Pages reached from a menu page (an event's own page belongs to "Events").
const PAGE_ALIASES = [["/admin/events", "/admin/home"]];

/** The menu page an address belongs to, e.g. /admin/users/12 -> /admin/users. */
export function pageForPath(pathname) {
    for (const [prefix, page] of PAGE_ALIASES) {
        if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return page;
    }
    let best = null;
    for (const link of MENU_LINKS) {
        if ((pathname === link.to || pathname.startsWith(`${link.to}/`)) && (!best || link.to.length > best.length)) best = link.to;
    }
    return best || pathname;
}

/** Permission key for one page: "bookings:/admin/reviews". */
export const pageKey = (area, page) => `${area}:${page}`;

/** Labels of what a permissions list allows, for showing to people. */
export function describePermissions(keys) {
    const labels = [];
    for (const area of AREAS) {
        if (keys.includes(area.key)) {
            labels.push(area.label);
            continue;
        }
        const pages = MENU_LINKS.filter((link) => areaForPath(link.to) === area.key && keys.includes(pageKey(area.key, link.to)));
        if (pages.length) labels.push(`${area.label} (${pages.map((p) => p.label).join(", ")})`);
    }
    return labels.join(", ");
}

// Pages in the order to try when choosing where to land after sign-in.
// The Dashboard first; who can't open it lands on their first own page.
const LANDING = [
    ["/admin/dashboard", "insights"],
    ["/admin/bookings", "bookings"],
    ["/admin/home", "events"],
    ["/admin/heroes", "heroes"],
    ["/admin/users", "customers"],
    ["/admin/logs", "logs"],
    ["/admin/mailbox", "mailbox"],
];

export function makeCan(me) {
    const keys = new Set(me?.permissions || []);
    const anyPageOf = (area) => [...keys].some((k) => k.startsWith(`${area}:`));
    // can(area): the admin can use this area at all (whole area or some of its pages).
    const can = (area) => {
        if (!me) return false;
        if (area === null || area === undefined) return true;
        // Older backend without access areas: one admin with full access.
        if (!("permissions" in me)) return area !== "super";
        if (area === "super") return Boolean(me.is_super_admin);
        return Boolean(me.is_super_admin) || keys.has(area) || anyPageOf(area);
    };
    // can.path(address): this exact page is allowed.
    can.path = (pathname) => {
        const area = areaForPath(pathname);
        if (!can(area)) return false;
        if (area === null || area === "super" || me.is_super_admin || !("permissions" in me) || keys.has(area)) return true;
        return keys.has(pageKey(area, pageForPath(pathname)));
    };
    return can;
}

export function firstAllowedPath(me) {
    const can = makeCan(me);
    const first = LANDING.find(([path]) => can.path(path)) || MENU_LINKS.map((link) => [link.to]).find(([path]) => can.path(path));
    return (first || ["/admin/settings"])[0];
}

// One shared copy of "who am I", so every page and the menu agree.
let cached = null;
let pending = null;
const listeners = new Set();

export function loadMe(force = false) {
    if (cached && !force) return Promise.resolve(cached);
    if (pending && !force) return pending;
    pending = API.get("/admin/me")
        .then(({ data }) => {
            cached = data;
            listeners.forEach((fn) => fn(data));
            return data;
        })
        .finally(() => { pending = null; });
    return pending;
}

export function clearMe() {
    cached = null;
}

/** React hook: { me, loading, can } */
export function useAccess() {
    const [me, setMe] = useState(cached);
    const [loading, setLoading] = useState(!cached);

    useEffect(() => {
        let active = true;
        listeners.add(setMe);
        loadMe()
            .then((data) => { if (active) setMe(data); })
            .catch(() => {})
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; listeners.delete(setMe); };
    }, []);

    return { me, loading, can: makeCan(me) };
}
