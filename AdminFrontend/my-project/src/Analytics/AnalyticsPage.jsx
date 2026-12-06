import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
    CalendarClock, CircleAlert, IndianRupee, Percent, RefreshCw, Ticket, Users,
} from "lucide-react";
import API from "../api";
import Navbar from "../components/Navbar/NavBar";

/**
 * Analytics: numbers worked out from the bookings list the admin already has
 * (/payments/get-all-bookings), plus seats left from the event schedules.
 * Read-only: this page never changes any data.
 */

const EASE = [0.16, 1, 0.3, 1];
const PAGE_SIZE = 100; // the most the backend returns per page
const NAVY = "#1E4FB4";

const PERIODS = [
    { key: "30", label: "Last 30 days", days: 30 },
    { key: "90", label: "Last 90 days", days: 90 },
    { key: "year", label: "This year" },
    { key: "all", label: "All time" },
];

const isPaid = (b) => String(b.payment_status || "").toUpperCase() === "SUCCESS";
const isUnpaid = (b) => String(b.payment_status || "").toUpperCase() === "PENDING";
const money = (b) => Number(b.amount_paid ?? b.final_amount) || 0;
const people = (b) => Number(b.number_of_people) || 0;

const fmtRupees = (v) => `₹${Math.round(v || 0).toLocaleString("en-IN")}`;
const fmtShortRupees = (v) => {
    const n = Math.round(v || 0);
    const short = (x, digits) => x.toFixed(digits).replace(/\.0$/, "");
    if (n >= 100000) return `₹${short(n / 100000, n >= 1000000 ? 0 : 1)}L`;
    if (n >= 1000) return `₹${short(n / 1000, n >= 10000 ? 0 : 1)}k`;
    return `₹${n}`;
};
const fmtDay = (d) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const fmtDateTime = (iso) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
};
const tidyTitle = (t) => {
    const s = String(t || "Untitled event").replace(/\s+/g, " ").trim();
    return s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) : s;
};

function periodStart(key, now) {
    if (key === "all") return null;
    if (key === "year") return new Date(now.getFullYear(), 0, 1);
    const days = PERIODS.find((p) => p.key === key)?.days || 30;
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - (days - 1));
    return d;
}

/** Group paid bookings into day / week / month buckets for the chart. */
function buildBuckets(paid, start, now) {
    const first = start || paid.reduce((min, b) => {
        const d = new Date(b.paid_at || b.created_at);
        return !min || d < min ? d : min;
    }, null) || now;
    const spanDays = (now - first) / 86400000;
    const unit = spanDays <= 31 ? "day" : spanDays <= 120 ? "week" : "month";

    const keyOf = (date) => {
        const d = new Date(date);
        if (unit === "month") return new Date(d.getFullYear(), d.getMonth(), 1);
        d.setHours(0, 0, 0, 0);
        if (unit === "week") d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday
        return d;
    };

    const buckets = [];
    const cursor = keyOf(first);
    const end = keyOf(now);
    while (cursor <= end && buckets.length < 400) {
        buckets.push({ start: new Date(cursor), total: 0, count: 0 });
        if (unit === "month") cursor.setMonth(cursor.getMonth() + 1);
        else cursor.setDate(cursor.getDate() + (unit === "week" ? 7 : 1));
    }
    const index = new Map(buckets.map((b, i) => [b.start.getTime(), i]));
    for (const b of paid) {
        const i = index.get(keyOf(b.paid_at || b.created_at).getTime());
        if (i === undefined) continue;
        buckets[i].total += money(b);
        buckets[i].count += 1;
    }
    const label = (d) => unit === "month"
        ? d.toLocaleDateString("en-IN", { month: "short", year: "2-digit" })
        : unit === "week" ? `Week of ${fmtDay(d)}` : fmtDay(d);
    return { unit, buckets: buckets.map((b) => ({ ...b, label: label(b.start) })) };
}

/* ---------- Small building blocks ---------- */

function Card({ title, description, children, className = "" }) {
    return (
        <section className={`rounded-3xl border border-[#E3E8F0] bg-white p-5 shadow-sm md:p-6 ${className}`}>
            <div className="mb-4">
                <h3 className="text-base font-semibold text-[#0F172A]">{title}</h3>
                {description && <p className="mt-0.5 text-sm text-[#5B6475]">{description}</p>}
            </div>
            {children}
        </section>
    );
}

function StatTile({ icon: Icon, label, value, note, tone = "navy" }) {
    const toneClass = tone === "amber" ? "bg-[#FFF8EB] text-[#8A5A11]" : "bg-[#EAF0FB] text-[#0F3D91]";
    return (
        <div className="rounded-3xl border border-[#E3E8F0] bg-white p-5 shadow-sm">
            <div className="flex items-center gap-3">
                <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${toneClass}`}>
                    <Icon size={18} aria-hidden="true" />
                </span>
                <p className="text-sm font-medium text-[#5B6475]">{label}</p>
            </div>
            <p className="mt-3 text-2xl font-semibold tracking-tight text-[#0F172A] md:text-[28px]">{value}</p>
            {note && <p className="mt-1 text-xs leading-5 text-[#5B6475]">{note}</p>}
        </div>
    );
}

function Empty({ children }) {
    return <p className="rounded-2xl bg-[#F8FAFD] px-4 py-8 text-center text-sm text-[#5B6475]">{children}</p>;
}

/** Single-series column chart with a hover tooltip. One colour, so no legend needed. */
function MoneyChart({ data, unit }) {
    const [hover, setHover] = useState(null);
    const max = Math.max(...data.map((d) => d.total), 0);
    if (!max) return <Empty>No paid bookings in this period yet.</Empty>;

    // Round the top of the scale to a tidy number and draw 4 light guide lines.
    const step = 10 ** Math.floor(Math.log10(max));
    const top = Math.ceil(max / step) * step;
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * top);
    const every = Math.max(1, Math.ceil(data.length / 8)); // label at most ~8 bars
    const active = hover !== null ? data[hover] : null;

    return (
        <div>
            <div className="relative h-60 pl-12">
                {ticks.map((t) => (
                    <div key={t} className="absolute left-12 right-0 border-t border-[#E3E8F0]" style={{ bottom: `${(t / top) * 100}%` }}>
                        <span className="absolute -left-12 -translate-y-1/2 text-[11px] text-[#5B6475]">{fmtShortRupees(t)}</span>
                    </div>
                ))}
                <div className="absolute inset-y-0 left-12 right-0 flex items-end gap-[2px]" onMouseLeave={() => setHover(null)}>
                    {data.map((d, i) => (
                        <button
                            key={d.label}
                            type="button"
                            className="group relative flex h-full flex-1 items-end focus:outline-none"
                            onMouseEnter={() => setHover(i)}
                            onFocus={() => setHover(i)}
                            onBlur={() => setHover(null)}
                            aria-label={`${d.label}: ${fmtRupees(d.total)} from ${d.count} paid booking${d.count === 1 ? "" : "s"}`}
                        >
                            <span
                                className="mx-auto w-full max-w-[36px] rounded-t-[4px] transition-opacity"
                                style={{
                                    height: d.total ? `max(${(d.total / top) * 100}%, 3px)` : 0,
                                    background: NAVY,
                                    opacity: hover === null || hover === i ? 1 : 0.45,
                                }}
                            />
                        </button>
                    ))}
                </div>
                {active && (
                    <div
                        className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-xl border border-[#E3E8F0] bg-white px-3 py-2 text-xs shadow-lg"
                        style={{ left: `calc(3rem + (100% - 3rem) * ${(hover + 0.5) / data.length})` }}
                    >
                        <p className="font-medium text-[#0F172A]">{active.label}</p>
                        <p className="mt-0.5 text-[#0F172A]">{fmtRupees(active.total)}</p>
                        <p className="text-[#5B6475]">{active.count} paid booking{active.count === 1 ? "" : "s"}</p>
                    </div>
                )}
            </div>
            <div className="mt-2 flex gap-[2px] pl-12">
                {data.map((d, i) => (
                    <span key={d.label} className="flex-1 truncate text-center text-[11px] text-[#5B6475]">
                        {i % every === 0 ? (unit === "week" ? fmtDay(d.start) : d.label) : ""}
                    </span>
                ))}
            </div>
        </div>
    );
}

/** Horizontal bars: label, bar, value. Used for pickup cities. */
function BarList({ rows, valueLabel }) {
    const max = Math.max(...rows.map((r) => r.value), 0);
    if (!max) return <Empty>Nothing to show yet.</Empty>;
    return (
        <ul className="space-y-3">
            {rows.map((r) => (
                <li key={r.label} className="grid grid-cols-[minmax(0,8rem)_1fr_auto] items-center gap-3 text-sm" title={`${r.label}: ${r.value} ${valueLabel}`}>
                    <span className="truncate text-[#0F172A]">{r.label}</span>
                    <span className="h-2.5 rounded-full bg-[#F3F6FB]">
                        <span className="block h-full rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: NAVY }} />
                    </span>
                    <span className="tabular-nums text-[#5B6475]">{r.value}</span>
                </li>
            ))}
        </ul>
    );
}

/* ---------- Page ---------- */

export default function AnalyticsPage() {
    const [bookings, setBookings] = useState([]);
    const [seatsBySchedule, setSeatsBySchedule] = useState(new Map());
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [period, setPeriod] = useState("90");
    const [loadedAt, setLoadedAt] = useState(() => new Date());

    const load = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            // Fetch every page of bookings (100 at a time).
            const all = [];
            for (let page = 1; page <= 50; page += 1) {
                const { data } = await API.get("/payments/get-all-bookings", { params: { page, limit: PAGE_SIZE } });
                all.push(...(data.bookings || []));
                if (all.length >= (data.total || 0) || !(data.bookings || []).length) break;
            }
            setBookings(all);

            // Seats left per departure date (optional; the page still works without it).
            try {
                const { data } = await API.get("/event-schedules/", { params: { limit: 500 } });
                setSeatsBySchedule(new Map((Array.isArray(data) ? data : []).map((s) => [
                    s.schedule_id,
                    s.schedule_data?.capacity_pricing?.seats_available,
                ])));
            } catch {
                setSeatsBySchedule(new Map());
            }
            setLoadedAt(new Date());
        } catch (err) {
            setError(err.readableMessage || err.response?.data?.detail || "Couldn't load bookings. Please try again.");
        } finally {
            setLoading(false);
        }
    }, []);

    // Load once when the page opens (state is set after the request finishes).
    useEffect(() => {
        let cancelled = false;
        Promise.resolve().then(() => { if (!cancelled) load(); });
        return () => { cancelled = true; };
    }, [load]);

    const stats = useMemo(() => {
        const now = loadedAt;
        const start = periodStart(period, now);
        const inPeriod = bookings.filter((b) => {
            if (!start) return true;
            const d = new Date(isPaid(b) ? b.paid_at || b.created_at : b.created_at);
            return d >= start;
        });
        const paid = inPeriod.filter(isPaid);
        const unpaid = inPeriod.filter(isUnpaid);
        const revenue = paid.reduce((s, b) => s + money(b), 0);
        const travellers = paid.reduce((s, b) => s + people(b), 0);
        const discounts = paid.reduce((s, b) => s + (Number(b.discount_amount) || 0) + (Number(b.coupon_discount) || 0), 0);

        const byEvent = new Map();
        for (const b of paid) {
            const row = byEvent.get(b.event_id) || { id: b.event_id, title: tidyTitle(b.event_title), bookings: 0, people: 0, revenue: 0 };
            row.bookings += 1;
            row.people += people(b);
            row.revenue += money(b);
            byEvent.set(b.event_id, row);
        }
        const topEvents = [...byEvent.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 8);

        const byCity = new Map();
        for (const b of paid) {
            const city = String(b.pickup_city || "Not given").trim() || "Not given";
            byCity.set(city, (byCity.get(city) || 0) + people(b));
        }
        const cities = [...byCity.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value).slice(0, 8);

        // Upcoming departures: all bookings (any period) whose trip has not started yet.
        const upcomingMap = new Map();
        for (const b of bookings) {
            const startAt = new Date(b.event_start_datetime);
            if (Number.isNaN(startAt.getTime()) || startAt < now) continue;
            const key = b.schedule_id || `${b.event_id}-${b.event_start_datetime}`;
            const row = upcomingMap.get(key) || {
                key, eventId: b.event_id, title: tidyTitle(b.event_title), start: b.event_start_datetime,
                going: 0, waiting: 0, seatsLeft: seatsBySchedule.get(b.schedule_id),
            };
            if (isPaid(b)) row.going += people(b);
            else if (isUnpaid(b)) row.waiting += people(b);
            upcomingMap.set(key, row);
        }
        const upcoming = [...upcomingMap.values()].sort((a, b) => new Date(a.start) - new Date(b.start)).slice(0, 8);

        return {
            ...buildBuckets(paid, start, now),
            revenue, travellers, discounts,
            paidCount: paid.length,
            unpaidCount: unpaid.length,
            unpaidValue: unpaid.reduce((s, b) => s + money(b), 0),
            average: paid.length ? revenue / paid.length : 0,
            conversion: paid.length + unpaid.length ? Math.round((paid.length / (paid.length + unpaid.length)) * 100) : null,
            topEvents, cities, upcoming,
        };
    }, [bookings, period, seatsBySchedule, loadedAt]);

    const periodLabel = PERIODS.find((p) => p.key === period)?.label.toLowerCase();

    return (
        <div className="min-h-screen bg-[#F3F6FB]">
            <Navbar />
            <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: EASE }}>
                    <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                        <div>
                            <p className="text-xs font-semibold uppercase tracking-wider text-[#1E4FB4]">Insights</p>
                            <h1 className="mt-1 text-3xl font-serif text-[#0F172A]">Analytics</h1>
                            <p className="mt-1 text-sm text-[#5B6475]">Money, bookings and travellers, worked out from your bookings.</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="flex rounded-2xl border border-[#E3E8F0] bg-white p-1" role="group" aria-label="Time period">
                                {PERIODS.map((p) => (
                                    <button
                                        key={p.key}
                                        type="button"
                                        onClick={() => setPeriod(p.key)}
                                        aria-pressed={period === p.key}
                                        className={`rounded-xl px-3 py-1.5 text-sm font-medium transition-colors ${period === p.key ? "bg-[#0F3D91] text-white" : "text-[#334155] hover:bg-[#F3F6FB]"}`}
                                    >
                                        {p.label}
                                    </button>
                                ))}
                            </div>
                            <button
                                type="button"
                                onClick={load}
                                disabled={loading}
                                className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[#E3E8F0] bg-white text-[#334155] hover:text-[#0F172A] disabled:opacity-50"
                                aria-label="Refresh"
                                title="Refresh"
                            >
                                <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
                            </button>
                        </div>
                    </div>

                    {error && (
                        <div className="mb-5 rounded-2xl border border-[#C2362F]/20 bg-[#C2362F]/[0.06] px-4 py-3 text-sm text-[#C2362F]">{error}</div>
                    )}

                    {loading && !bookings.length ? (
                        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                            {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-32 animate-pulse rounded-3xl bg-white" />)}
                        </div>
                    ) : (
                        <>
                            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                                <StatTile icon={IndianRupee} label="Money received" value={fmtRupees(stats.revenue)} note={`From paid bookings, ${periodLabel}.`} />
                                <StatTile icon={Ticket} label="Paid bookings" value={stats.paidCount.toLocaleString("en-IN")} note={stats.paidCount ? `Average ${fmtRupees(stats.average)} each.` : "No paid bookings yet."} />
                                <StatTile icon={Users} label="Travellers" value={stats.travellers.toLocaleString("en-IN")} note="People in paid bookings." />
                                <StatTile
                                    icon={CircleAlert}
                                    tone="amber"
                                    label="Payment not finished"
                                    value={stats.unpaidCount.toLocaleString("en-IN")}
                                    note={stats.unpaidCount ? `${fmtRupees(stats.unpaidValue)} started but not paid.` : "Everyone who started, paid."}
                                />
                            </div>

                            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
                                <Card
                                    className="lg:col-span-2"
                                    title="Money received"
                                    description={`Paid bookings per ${stats.unit}, ${periodLabel}. Hover a bar for details.`}
                                >
                                    <MoneyChart data={stats.buckets} unit={stats.unit} />
                                </Card>
                                <div className="grid grid-cols-1 gap-4">
                                    <StatTile
                                        icon={Percent}
                                        label="Payment success rate"
                                        value={stats.conversion === null ? "—" : `${stats.conversion}%`}
                                        note="Of people who started booking, how many paid."
                                    />
                                    <StatTile icon={IndianRupee} label="Discounts given" value={fmtRupees(stats.discounts)} note="Group discounts on paid bookings." />
                                </div>
                            </div>

                            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
                                <Card className="lg:col-span-2" title="Top events" description={`By money received, ${periodLabel}.`}>
                                    {stats.topEvents.length ? (
                                        <div className="-mx-2 overflow-x-auto">
                                            <table className="w-full min-w-[480px] text-sm">
                                                <thead>
                                                    <tr className="text-left text-xs text-[#5B6475]">
                                                        <th className="px-2 pb-2 font-medium">Event</th>
                                                        <th className="px-2 pb-2 text-right font-medium">Bookings</th>
                                                        <th className="px-2 pb-2 text-right font-medium">Travellers</th>
                                                        <th className="px-2 pb-2 text-right font-medium">Money</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {stats.topEvents.map((e) => (
                                                        <tr key={e.id} className="border-t border-[#E3E8F0]">
                                                            <td className="max-w-[280px] px-2 py-2.5">
                                                                <Link to={`/admin/events/${e.id}`} className="block truncate font-medium text-[#0F172A] hover:text-[#1E4FB4]">{e.title}</Link>
                                                            </td>
                                                            <td className="px-2 py-2.5 text-right tabular-nums text-[#334155]">{e.bookings}</td>
                                                            <td className="px-2 py-2.5 text-right tabular-nums text-[#334155]">{e.people}</td>
                                                            <td className="px-2 py-2.5 text-right tabular-nums font-medium text-[#0F172A]">{fmtRupees(e.revenue)}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    ) : <Empty>No paid bookings in this period yet.</Empty>}
                                </Card>
                                <Card title="Pickup cities" description="Travellers by pickup city.">
                                    <BarList rows={stats.cities} valueLabel="travellers" />
                                </Card>
                            </div>

                            <Card className="mt-4" title="Upcoming trips" description="Next departures with bookings. Paid people are going; waiting means payment not finished.">
                                {stats.upcoming.length ? (
                                    <ul className="divide-y divide-[#E3E8F0]">
                                        {stats.upcoming.map((u) => (
                                            <li key={u.key} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                                                <div className="flex min-w-0 items-center gap-3">
                                                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EAF0FB] text-[#0F3D91]">
                                                        <CalendarClock size={18} aria-hidden="true" />
                                                    </span>
                                                    <div className="min-w-0">
                                                        <Link to={`/admin/events/${u.eventId}`} className="block truncate text-sm font-medium text-[#0F172A] hover:text-[#1E4FB4]">{u.title}</Link>
                                                        <p className="text-xs text-[#5B6475]">{fmtDateTime(u.start)}</p>
                                                    </div>
                                                </div>
                                                <div className="flex flex-wrap gap-2 pl-12 text-xs sm:pl-0">
                                                    <span className="rounded-full bg-[#15803D]/10 px-2.5 py-1 font-medium text-[#15803D]">{u.going} going</span>
                                                    {u.waiting > 0 && <span className="rounded-full bg-[#FFF8EB] px-2.5 py-1 font-medium text-[#8A5A11]">{u.waiting} waiting</span>}
                                                    {u.seatsLeft !== undefined && u.seatsLeft !== null && (
                                                        <span className="rounded-full bg-[#F3F6FB] px-2.5 py-1 font-medium text-[#334155]">{u.seatsLeft} seats left</span>
                                                    )}
                                                </div>
                                            </li>
                                        ))}
                                    </ul>
                                ) : <Empty>No upcoming trips with bookings.</Empty>}
                            </Card>

                            <p className="mt-4 text-xs text-[#5B6475]">
                                Based on {bookings.length.toLocaleString("en-IN")} bookings, loaded {loadedAt.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}.
                            </p>
                        </>
                    )}
                </motion.div>
            </main>
        </div>
    );
}
