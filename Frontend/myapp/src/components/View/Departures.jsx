import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { FaArrowRight, FaMapMarkerAlt, FaRegCalendarAlt, FaUsers } from "react-icons/fa";
import { loadDepartures, peekDepartures } from "../../api/departures.js";
import { getApiErrorMessage } from "../../api/errors.js";
import { displayTitle, formatDuration, formatPrice } from "../Common/EventCard/eventCardData.js";
import { preferWebp } from "../Common/webp.js";
import { typeName, useTabs } from "../../tabs/tabs.js";
import Footer from "../Footer/Footer";
import InfoHeader from "../Legal/InfoHeader.jsx";

/**
 * /events: every upcoming trip date, soonest first, grouped by month.
 * Filters (kept in the address, so a link can be shared): type, month, city.
 * Backend: GET /events/departures (Backend/event/departures.py)
 */


const TYPES = [
    { id: "all", label: "All" },
    { id: "trek", label: "Treks" },
    { id: "trip", label: "Tours" },
    { id: "adventure", label: "Adventure" },
    { id: "peak", label: "Peaks" },
];
const KNOWN_TYPES = new Set(TYPES.map((t) => t.id));
const TYPE_LABEL = { trek: "Trek", trip: "Tour", adventure: "Adventure", peak: "Peak expedition", special_event: "Special event" };

const toDate = (value) => {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
};
const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const monthName = (key, short) => {
    const [y, m] = key.split("-").map(Number);
    const d = new Date(y, m - 1, 1);
    const sameYear = y === new Date().getFullYear();
    return d.toLocaleDateString("en-IN", { month: short ? "short" : "long", ...(short && sameYear ? {} : { year: "numeric" }) });
};

function daysAway(start, now) {
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const n = Math.round((day(start) - day(new Date(now))) / 86400000);
    if (n <= 0) return "Today";
    if (n === 1) return "Tomorrow";
    if (n < 7) return `In ${n} days`;
    if (n < 14) return "Next week";
    return null;
}

function dateRange(start, end) {
    const opts = { weekday: "short", day: "numeric", month: "short" };
    if (!end || start.toDateString() === end.toDateString()) return start.toLocaleDateString("en-IN", opts);
    return `${start.toLocaleDateString("en-IN", opts)} – ${end.toLocaleDateString("en-IN", opts)}`;
}

function seatsInfo(d) {
    const seats = d.seats_available;
    if (seats === null || seats === undefined) return null;
    if (seats <= 0) return { label: "Full", className: "bg-white/10 text-neutral-300" };
    if (seats <= 5) return { label: `Only ${seats} ${seats === 1 ? "seat" : "seats"} left`, className: "bg-amber-300/15 text-amber-200" };
    return { label: `${seats} seats left`, className: "bg-emerald-400/10 text-emerald-300" };
}

function Chips({ label, items, current, onPick }) {
    return (
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
            <p className="shrink-0 text-xs font-semibold uppercase tracking-[0.1em] text-gray-400 sm:w-28 sm:whitespace-nowrap">{label}</p>
            <div className="-mx-4 min-w-0 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
                <div className="flex w-max gap-1.5 sm:w-auto sm:flex-wrap" role="radiogroup" aria-label={label}>
                    {items.map((item) => {
                        const active = current === item.id;
                        return (
                            <button
                                key={item.id}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                onClick={() => onPick(item.id)}
                                className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-full px-3.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${active ? "bg-white text-black" : "bg-white/[0.05] text-gray-300 hover:bg-white/[0.1] hover:text-white"}`}
                            >
                                {item.label}
                                <span className={`min-w-[1.25rem] rounded-full px-1.5 text-center text-xs leading-5 tabular-nums ${active ? "bg-black/10 text-black/70" : "bg-white/[0.06] text-gray-400"}`}>{item.count}</span>
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}

function DepartureCard({ d, now }) {
    const start = toDate(d.start_datetime);
    const end = toDate(d.end_datetime);
    const seats = seatsInfo(d);
    const open = String(d.state || "").toLowerCase().startsWith("launch");
    const full = d.seats_available !== null && d.seats_available !== undefined && d.seats_available <= 0;
    const soon = daysAway(start, now);
    const image = preferWebp(d.image, d.image_webp);
    // Worked out from the dates, so it always matches them ("3D / 2N" for 25–27 Dec).
    const duration = d.nights_away > 0 ? formatDuration(d.nights_away + 1, d.nights_away) : formatDuration(d.duration_days || 1, 0);
    const title = displayTitle(d.title);

    return (
        <li>
            <Link
                to={`/eventDetails/${d.event_page_id}?date=${d.schedule_id}`}
                className="group flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] transition-colors hover:border-white/25 hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 sm:flex-row"
            >
                {/* Photo with the date on it (top on phones, left on wider screens) */}
                <div className="relative aspect-[16/8] w-full shrink-0 overflow-hidden bg-white/[0.04] sm:aspect-auto sm:w-56 md:w-64">
                    {image && (
                        <img src={image} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent sm:bg-gradient-to-r sm:from-black/50" />
                    <div className="absolute left-3 top-3 w-14 rounded-xl bg-black/75 py-1.5 text-center text-white backdrop-blur-sm">
                        <span className="block text-xs font-semibold uppercase tracking-wider text-amber-300">{start.toLocaleDateString("en-IN", { weekday: "short" })}</span>
                        <span className="block text-2xl font-bold leading-none tabular-nums">{start.getDate()}</span>
                        <span className="block text-xs font-semibold uppercase tracking-wider text-gray-300">{start.toLocaleDateString("en-IN", { month: "short" })}</span>
                    </div>
                    {soon && <span className="absolute bottom-3 left-3 rounded-full bg-amber-300 px-2.5 py-1 text-xs font-semibold text-black">{soon}</span>}
                </div>

                <div className="flex min-w-0 flex-1 flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-6 sm:p-5">
                    <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-gray-400">
                            {[TYPE_LABEL[d.event_type] || typeName(d.event_type) || "Experience", duration, d.difficulty].filter(Boolean).join(" · ")}
                        </p>
                        <h3 className="mt-1 text-lg font-semibold leading-snug text-white">{title}</h3>
                        <p className="mt-2 flex items-center gap-2 text-sm text-gray-300">
                            <FaRegCalendarAlt className="shrink-0 text-[12px] text-gray-400" aria-hidden="true" />
                            {dateRange(start, end)}
                        </p>
                        {d.cities?.length > 0 && (
                            <p className="mt-1 flex items-center gap-2 text-sm text-gray-400">
                                <FaMapMarkerAlt className="shrink-0 text-[12px] text-gray-400" aria-hidden="true" />
                                <span className="min-w-0 truncate">From {d.cities.join(", ")}</span>
                            </p>
                        )}
                        <div className="mt-3 flex flex-wrap gap-1.5">
                            {seats && (
                                <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${seats.className}`}>
                                    <FaUsers className="text-xs" aria-hidden="true" />{seats.label}
                                </span>
                            )}
                            {!open && <span className="rounded-full bg-white/[0.06] px-2.5 py-1 text-xs font-medium text-gray-300">Booking opens soon</span>}
                            {d.group_discount && <span className="rounded-full bg-sky-400/10 px-2.5 py-1 text-xs font-medium text-sky-300">Group discount</span>}
                        </div>
                    </div>

                    <div className="flex items-end justify-between gap-3 border-t border-white/[0.08] pt-3 sm:w-40 sm:shrink-0 sm:flex-col sm:items-end sm:border-0 sm:pt-0 sm:text-right">
                        <div>
                            <p className="text-xs text-gray-400">from</p>
                            <p className="text-xl font-semibold text-white tabular-nums">{formatPrice(d.from_price)}</p>
                            <p className="text-xs text-gray-400">per person</p>
                        </div>
                        <span className={`inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors ${open && !full ? "bg-white text-black group-hover:bg-amber-300" : "border border-white/20 text-white group-hover:bg-white/10"}`}>
                            {open && !full ? "Book now" : full ? "Get notified" : "View trip"}
                            <FaArrowRight className="text-xs" aria-hidden="true" />
                        </span>
                    </div>
                </div>
            </Link>
        </li>
    );
}

/** Same height as the real page, so nothing jumps when the dates arrive. */
function Skeleton() {
    return (
        <div className="animate-pulse" aria-hidden="true">
            <div className="mb-8 space-y-3 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 sm:p-5">
                {[0, 1, 2].map((row) => (
                    <div key={row} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                        <div className="h-4 w-20 rounded bg-white/[0.06] sm:w-28" />
                        <div className="flex h-9 gap-1.5 overflow-hidden">
                            {[0, 1, 2].map((chip) => <div key={chip} className="h-9 w-24 shrink-0 rounded-full bg-white/[0.06]" />)}
                        </div>
                    </div>
                ))}
                <div className="pt-1"><div className="h-4 w-28 rounded bg-white/[0.06]" /></div>
            </div>
            <div className="mb-4 h-8 w-44 rounded bg-white/[0.06] sm:h-9" />
            <div className="space-y-4">
                {[0, 1, 2, 3].map((card) => (
                    <div key={card} className="overflow-hidden rounded-2xl border border-white/10 sm:flex sm:h-44">
                        <div className="aspect-[16/8] bg-white/[0.06] sm:aspect-auto sm:w-56 md:w-64" />
                        <div className="h-64 flex-1 space-y-3 p-5 sm:h-auto">
                            <div className="h-3 w-1/4 rounded bg-white/[0.06]" />
                            <div className="h-5 w-3/5 rounded bg-white/[0.06]" />
                            <div className="h-3 w-2/5 rounded bg-white/[0.06]" />
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

export default function Departures() {
    const [items, setItems] = useState(() => peekDepartures() ?? null);
    const [error, setError] = useState("");
    const { tabs } = useTabs();
    const [now] = useState(() => Date.now());
    const [params, setParams] = useSearchParams();
    const type = params.get("type") || "all";
    const month = params.get("month") || "all";
    const city = params.get("city") || "all";

    useEffect(() => {
        let active = true;
        loadDepartures()
            .then((list) => { if (active) setItems(list); })
            .catch((err) => { if (active) setError(getApiErrorMessage(err, "Please check your internet and try again.")); });
        return () => { active = false; };
    }, []);

    const setFilter = (key, value) => {
        const next = new URLSearchParams(params);
        if (value === "all") next.delete(key);
        else next.set(key, value);
        setParams(next, { replace: true });
    };

    const list = useMemo(() => (items || []).filter((d) => toDate(d.start_datetime)), [items]);

    // Each filter's counts take the other two filters into account.
    const matches = (d, skip) =>
        (skip === "type" || type === "all" || d.event_type === type)
        && (skip === "month" || month === "all" || monthKey(toDate(d.start_datetime)) === month)
        && (skip === "city" || city === "all" || (d.cities || []).some((c) => c.toLowerCase() === city));

    const typeItems = [...TYPES, ...tabs.filter((t) => !t.builtin && !KNOWN_TYPES.has(t.key)).map((t) => ({ id: t.key, label: t.name }))]
        .map((t) => ({ ...t, count: list.filter((d) => matches(d, "type") && (t.id === "all" || d.event_type === t.id)).length }))
        .filter((t) => t.id === "all" || t.count > 0 || t.id === type);
    const months = [...new Set(list.map((d) => monthKey(toDate(d.start_datetime))))].sort();
    const monthItems = [{ id: "all", label: "Any month" }, ...months.map((m) => ({ id: m, label: monthName(m, true) }))]
        .map((m) => ({ ...m, count: list.filter((d) => matches(d, "month") && (m.id === "all" || monthKey(toDate(d.start_datetime)) === m.id)).length }));
    const cityNames = new Map();
    list.forEach((d) => (d.cities || []).forEach((c) => cityNames.set(c.toLowerCase(), c)));
    const cityItems = [{ id: "all", label: "Any city" }, ...[...cityNames].sort((a, b) => a[1].localeCompare(b[1])).map(([id, label]) => ({ id, label }))]
        .map((c) => ({ ...c, count: list.filter((d) => matches(d, "city") && (c.id === "all" || (d.cities || []).some((x) => x.toLowerCase() === c.id))).length }));

    const visible = list.filter((d) => matches(d));
    const groups = [];
    visible.forEach((d) => {
        const key = monthKey(toDate(d.start_datetime));
        const last = groups[groups.length - 1];
        if (last && last.key === key) last.items.push(d);
        else groups.push({ key, items: [d] });
    });
    const filtered = type !== "all" || month !== "all" || city !== "all";
    const loading = items === null && !error;

    return (
        <div className="min-h-screen bg-neutral-950">
            <InfoHeader title="Upcoming dates">
                <p className="mt-2 min-h-10 max-w-xl text-sm text-gray-300 sm:min-h-0">
                    {loading ? "Finding the next departures…" : list.length
                        ? `${list.length} ${list.length === 1 ? "departure" : "departures"} coming up. Pick a date that suits you and book your seat online.`
                        : "Every trip date, soonest first."}
                </p>
            </InfoHeader>

            <main className="px-4 pb-16 pt-6 sm:pl-24 sm:pr-6">
                <div className="mx-auto max-w-5xl">
                    {!loading && !error && list.length > 0 && (
                        <section aria-label="Filters" className="mb-8 space-y-3 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 sm:p-5">
                            {typeItems.length > 2 && <Chips label="Type" items={typeItems} current={type} onPick={(v) => setFilter("type", v)} />}
                            {monthItems.length > 2 && <Chips label="Month" items={monthItems} current={month} onPick={(v) => setFilter("month", v)} />}
                            {cityItems.length > 2 && <Chips label="Leaving from" items={cityItems} current={city} onPick={(v) => setFilter("city", v)} />}
                            <div className="flex items-center justify-between gap-3 pt-1 text-xs text-gray-400">
                                <p aria-live="polite">Showing <span className="font-semibold text-gray-200">{visible.length}</span> of {list.length}</p>
                                {filtered && (
                                    <button type="button" onClick={() => setParams(new URLSearchParams(), { replace: true })} className="rounded-full px-3 py-1.5 font-medium text-gray-300 hover:bg-white/[0.06] hover:text-white">
                                        Clear all
                                    </button>
                                )}
                            </div>
                        </section>
                    )}

                    {loading ? (
                        <Skeleton />
                    ) : error ? (
                        <div className="mx-auto max-w-md rounded-2xl border border-white/10 p-8 text-center">
                            <p className="font-semibold text-white">We couldn't load the dates</p>
                            <p className="mt-1 text-sm text-gray-400">{error}</p>
                            <button type="button" onClick={() => window.location.reload()} className="mt-5 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black hover:bg-neutral-200">
                                Try again
                            </button>
                        </div>
                    ) : visible.length === 0 ? (
                        <div className="mx-auto max-w-md rounded-2xl border border-white/10 p-8 text-center">
                            <p className="font-semibold text-white">{list.length ? "No dates match" : "New dates are coming soon"}</p>
                            <p className="mt-1 text-sm text-gray-400">
                                {list.length ? "Try another month or city." : "We're planning the next trips. Check back soon, or ask us on WhatsApp."}
                            </p>
                            <div className="mt-5 flex justify-center gap-2">
                                {filtered && (
                                    <button type="button" onClick={() => setParams(new URLSearchParams(), { replace: true })} className="rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black hover:bg-neutral-200">
                                        Clear filters
                                    </button>
                                )}
                                <Link to="/" className="rounded-full border border-white/20 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/10">Back to home</Link>
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-10">
                            {groups.map((g) => (
                                <section key={g.key} aria-labelledby={`m-${g.key}`}>
                                    <h2 id={`m-${g.key}`} className="mb-4 flex items-baseline gap-3 font-bebas text-2xl uppercase tracking-widest text-white sm:text-3xl">
                                        {monthName(g.key)}
                                        <span className="font-sans text-xs normal-case tracking-normal text-gray-400">{g.items.length} {g.items.length === 1 ? "date" : "dates"}</span>
                                    </h2>
                                    <ul className="grid gap-4">
                                        {g.items.map((d) => <DepartureCard key={d.schedule_id} d={d} now={now} />)}
                                    </ul>
                                </section>
                            ))}
                        </div>
                    )}
                </div>
            </main>

            <Footer />
        </div>
    );
}
