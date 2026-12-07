// Who can see what in the admin. Keep the area keys in step with
// Backend/admin/service/access.py (the backend is what really enforces them).
import { useEffect, useState } from "react";
import API from "./api";

export const AREAS = [
    { key: "events", label: "Events", hint: "Events, dates & prices, special lists" },
    { key: "heroes", label: "Home banners", hint: "The big banners on the website" },
    { key: "bookings", label: "Bookings", hint: "Bookings, trip calendar, rosters & coupon codes" },
    { key: "customers", label: "Customers", hint: "Customer accounts list" },
    { key: "insights", label: "Insights", hint: "Dashboard and Analytics" },
    { key: "logs", label: "Logs", hint: "Who did what in the admin" },
    { key: "mailbox", label: "Mailbox", hint: "Read and reply to info@ email" },
];

/** Which area each admin page needs. "super" = super admin only, null = everyone. */
export function areaForPath(pathname) {
    if (pathname.startsWith("/admin/admins")) return "super";
    if (pathname.startsWith("/admin/home") || pathname.startsWith("/admin/events") || pathname.startsWith("/admin/guides") || pathname.startsWith("/admin/filters")) return "events";
    if (pathname.startsWith("/admin/heroes")) return "heroes";
    if (pathname.startsWith("/admin/bookings") || pathname.startsWith("/admin/trips") || pathname.startsWith("/admin/enquiries") || pathname.startsWith("/admin/coupons") || pathname.startsWith("/admin/reviews") || pathname.startsWith("/admin/waitlist") || pathname.startsWith("/admin/cancel-requests") || pathname.startsWith("/admin/part-payments")) return "bookings";
    if (pathname.startsWith("/admin/users")) return "customers";
    if (pathname.startsWith("/admin/dashboard") || pathname.startsWith("/admin/analytics")) return "insights";
    if (pathname.startsWith("/admin/logs")) return "logs";
    if (pathname.startsWith("/admin/mailbox")) return "mailbox";
    return null;
}

// Pages in the order to try when choosing where to land after sign-in.
// Bookings first: it's the page the team opens most.
const LANDING = [
    ["/admin/bookings", "bookings"],
    ["/admin/home", "events"],
    ["/admin/dashboard", "insights"],
    ["/admin/heroes", "heroes"],
    ["/admin/users", "customers"],
    ["/admin/logs", "logs"],
    ["/admin/mailbox", "mailbox"],
];

export function makeCan(me) {
    const areas = new Set(me?.permissions || []);
    return (area) => {
        if (!me) return false;
        if (area === null || area === undefined) return true;
        // Older backend without access areas: one admin with full access.
        if (!("permissions" in me)) return area !== "super";
        if (area === "super") return Boolean(me.is_super_admin);
        return Boolean(me.is_super_admin) || areas.has(area);
    };
}

export function firstAllowedPath(me) {
    const can = makeCan(me);
    return (LANDING.find(([, area]) => can(area)) || ["/admin/settings"])[0];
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
