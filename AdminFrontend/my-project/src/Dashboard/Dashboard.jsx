import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import API from "../api";
import Navbar from "../components/Navbar/NavBar";

const EASE = [0.16, 1, 0.3, 1];

function getAuthHeaders() {
    const token = localStorage.getItem("admin_token");
    return token ? { token } : {};
}

function fmtDate(iso) {
    if (!iso) return "—";
    try {
        return new Date(iso).toLocaleString(undefined, {
            dateStyle: "medium",
            timeStyle: "short",
        });
    } catch {
        return iso;
    }
}

function Section({ title, description, children, className = "" }) {
    return (
        <div className={`bg-white rounded-xl border border-[#0F172A]/8 p-6 md:p-7 mb-5 ${className}`}>
            <div className="mb-5">
                <h3 className="text-lg font-serif text-[#0F172A]">{title}</h3>
                {description && (
                    <p className="text-sm text-[#5B6475] mt-0.5">{description}</p>
                )}
            </div>
            {children}
        </div>
    );
}

/* ---------- Icons (same stroke style as Navbar / other pages) ---------- */

function IconCalendar() {
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <rect x="3" y="4" width="18" height="18" rx="2" />
            <path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
    );
}
function IconCheck() {
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M20 6 9 17l-5-5" />
        </svg>
    );
}
function IconDraft() {
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
    );
}
function IconArchive() {
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <rect x="3" y="4" width="18" height="4" rx="1" />
            <path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4" />
        </svg>
    );
}
function IconClock() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 3" />
        </svg>
    );
}
function IconTrend() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="m3 17 6-6 4 4 8-8M15 7h6v6" />
        </svg>
    );
}
function IconUsers() {
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
    );
}
function IconShieldCheck() {
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M12 2 4 5v6c0 5 3.5 8.5 8 11 4.5-2.5 8-6 8-11V5Z" />
            <path d="m9 12 2 2 4-4" />
        </svg>
    );
}
/* ---------- Small building blocks ---------- */

const EVENTS = "/admin/home";
const USERS = "/admin/users";
const eventsLink = (params) => `${EVENTS}?${new URLSearchParams(params)}`;

const CLICKABLE =
    "cursor-pointer transition-colors hover:border-[#1E4FB4]/40 hover:bg-[#F7F9FD] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E4FB4]/40";

// Wraps a dashboard item so clicking it opens the matching list.
function Go({ to, className = "", children }) {
    if (!to) return <div className={className}>{children}</div>;
    return (
        <Link to={to} className={`${CLICKABLE} ${className}`}>
            {children}
        </Link>
    );
}

function Arrow() {
    return (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="ml-auto shrink-0 text-[#5B6475]/50" aria-hidden="true">
            <path d="m9 18 6-6-6-6" />
        </svg>
    );
}

function ActivityRow({ icon, label, value, to }) {
    return (
        <Go to={to} className="flex items-center justify-between gap-2 px-4 py-3.5 rounded-xl border border-[#0F172A]/8">
            <span className="text-sm text-[#0F172A]/80 flex items-center gap-2">
                {icon} {label}
            </span>
            <span className="flex items-center gap-2 text-lg font-serif text-[#0F172A]">
                {value}
                {to && <Arrow />}
            </span>
        </Go>
    );
}

function StatCard({ icon, label, value, tint, delay = 0, to }) {
    return (
        <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: EASE, delay }}
        >
        <Go
            to={to}
            className="h-full bg-white rounded-xl border border-[#0F172A]/8 p-4 flex flex-col items-start gap-3 sm:p-5 sm:flex-row sm:items-center sm:gap-4"
        >
            <div className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 sm:h-11 sm:w-11 ${tint}`}>
                {icon}
            </div>
            <div className="min-w-0">
                <p className="text-2xl font-serif text-[#0F172A] leading-none">{value}</p>
                <p className="text-[11px] text-[#5B6475] uppercase tracking-wide mt-1.5 sm:truncate sm:text-xs">
                    {label}
                </p>
            </div>
            {to && <span className="hidden sm:block sm:ml-auto"><Arrow /></span>}
        </Go>
        </motion.div>
    );
}

function BarRow({ label, value, max, barClass, delay = 0, to }) {
    const pct = max > 0 ? Math.round((value / max) * 100) : 0;
    return (
        <Go to={to} className="block -mx-2 rounded-lg border border-transparent px-2 py-1.5">
            <div className="flex items-center justify-between mb-1.5">
                <span className="text-sm text-[#0F172A]">{label}</span>
                <span className="text-sm font-medium text-[#0F172A]">{value}</span>
            </div>
            <div className="h-2 rounded-full bg-[#0F3D91]/[0.06] overflow-hidden">
                <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${pct}%` }}
                    transition={{ duration: 0.6, ease: EASE, delay }}
                    className={`h-full rounded-full ${barClass}`}
                />
            </div>
        </Go>
    );
}

function StatePill({ label, value, styleClass, delay = 0, to }) {
    return (
        <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: EASE, delay }}
        >
            <Go
                to={to}
                className="h-full flex items-center justify-between gap-2 px-4 py-3.5 rounded-xl border border-[#0F172A]/8 bg-white"
            >
                <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-medium ${styleClass}`}>
                    {label}
                </span>
                <span className="text-lg font-serif text-[#0F172A]">{value}</span>
            </Go>
        </motion.div>
    );
}

/* ---------- Finished trips that need new dates ---------- */

function shortDate(iso) {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function tidy(title) {
    const t = String(title || "").replace(/\s+/g, " ").trim();
    return t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) : t;
}

function NeedsDates({ events }) {
    const [showAll, setShowAll] = useState(false);
    const list = showAll ? events : events.slice(0, 4);
    return (
        <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: EASE }}
            className="mb-5 rounded-xl border border-[#B45309]/25 bg-[#B45309]/[0.06] p-5 md:p-6"
        >
            <div className="mb-4 flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#B45309]/10 text-[#B45309]">
                    <IconCalendar />
                </div>
                <div>
                    <h3 className="text-lg font-serif text-[#0F172A]">
                        {events.length === 1 ? "1 trip has finished" : `${events.length} trips have finished`} — add the next dates
                    </h3>
                    <p className="mt-0.5 text-sm text-[#5B6475]">
                        These are now marked Completed on the website. Add new dates and booking opens again by itself.
                    </p>
                </div>
            </div>
            <ul className="space-y-2">
                {list.map((e) => (
                    <li key={e.event_id} className="flex flex-col gap-2 rounded-xl border border-[#0F172A]/8 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-[#0F172A]">{tidy(e.title)}</p>
                            <p className="text-xs text-[#5B6475]">Last trip ended {shortDate(e.last_trip_ended)}</p>
                        </div>
                        <Link
                            to={`/admin/events/${e.event_id}#dates`}
                            className="inline-flex shrink-0 items-center justify-center rounded-xl bg-[#0F3D91] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1E4FB4]"
                        >
                            Add next dates
                        </Link>
                    </li>
                ))}
            </ul>
            {events.length > 4 && (
                <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-3 text-sm font-medium text-[#1E4FB4] hover:underline">
                    {showAll ? "Show fewer" : `Show all ${events.length}`}
                </button>
            )}
        </motion.div>
    );
}

/* ---------- Page ---------- */

export default function DashboardPage() {
    const [meta, setMeta] = useState(null);
    const [userMeta, setUserMeta] = useState(null);
    const [needsDates, setNeedsDates] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let cancelled = false;
        async function load() {
            setLoading(true);
            setError("");
            try {
                // First bring event states up to date (finished trips -> Completed),
                // so the numbers below are fresh. Never blocks the dashboard.
                try {
                    const { data } = await API.get("/events/admin/needs-dates", { headers: getAuthHeaders() });
                    if (!cancelled) setNeedsDates(Array.isArray(data?.events) ? data.events : []);
                } catch {
                    if (!cancelled) setNeedsDates([]);
                }
                const [eventsRes, usersRes] = await Promise.all([
                    API.get("/metadata/events", { headers: getAuthHeaders() }),
                    API.get("/metadata/users", { headers: getAuthHeaders() }),
                ]);
                if (!cancelled) {
                    setMeta(eventsRes.data);
                    setUserMeta(usersRes.data);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err.response?.data?.message ||
                        "Couldn't load dashboard metrics. Try refreshing the page."
                    );
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        }
        load();
        return () => {
            cancelled = true;
        };
    }, []);

    if (loading) {
        return (
            <div className="min-h-screen bg-[#F3F6FB]">
                <Navbar />
                <main className="max-w-7xl mx-auto px-4 py-6 sm:px-6 sm:py-10">
                    <div className="h-8 w-48 bg-[#0F3D91]/5 rounded-xl animate-pulse mb-8" />
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
                        {Array.from({ length: 4 }).map((_, i) => (
                            <div key={i} className="h-20 bg-[#0F3D91]/5 rounded-xl animate-pulse" />
                        ))}
                    </div>
                    <div className="h-56 bg-[#0F3D91]/5 rounded-xl animate-pulse mb-5" />
                    <div className="h-56 bg-[#0F3D91]/5 rounded-xl animate-pulse" />
                </main>
            </div>
        );
    }

    if (error || !meta) {
        return (
            <div className="min-h-screen bg-[#F3F6FB]">
                <Navbar />
                <main className="max-w-7xl mx-auto px-4 py-6 sm:px-6 sm:py-10">
                    <div className="pl-4 py-3 border-l-2 border-[#C2362F] bg-[#C2362F]/[0.06]">
                        <p className="text-sm text-[#C2362F]">{error || "No data available."}</p>
                    </div>
                </main>
            </div>
        );
    }

    const typeStats = [
        { key: "trek_events", label: "Trek", type: "trek" },
        // UI copy change: "Tour" is the display label; analytics key remains trip_events.
        { key: "trip_events", label: "Tour", type: "trip" },
        { key: "adventure_events", label: "Adventure", type: "adventure" },
        { key: "peak_events", label: "Peak", type: "peak" },
        { key: "special_events", label: "Special Event", type: "special event" },
        ...(meta.tabs || []).map((tab) => ({ key: `tab-${tab.key}`, label: tab.name, type: tab.key, value: tab.events })),
    ].map((t) => ({ ...t, value: t.value ?? meta[t.key] ?? 0 }));
    const maxTypeValue = Math.max(1, ...typeStats.map((t) => t.value));

    const labelEntries = Object.entries(meta.labels || {}).sort((a, b) => b[1] - a[1]);
    const maxLabelValue = Math.max(1, ...labelEntries.map(([, v]) => v));

    const TYPE_BAR_COLORS = [
        "bg-[#1E4FB4]",
        "bg-[#15803D]",
        "bg-[#0F3D91]",
        "bg-[#C2362F]",
        "bg-[#2C5AA8]",
    ];

    return (
        <div className="min-h-screen bg-[#F3F6FB]">
            <Navbar />

            <main className="max-w-7xl mx-auto px-4 py-6 sm:px-6 sm:py-10">
                {/* Header */}
                <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
                    <div>
                        <p className="text-[11px] font-medium tracking-[0.3em] text-[#1E4FB4] uppercase mb-1">
                            Basecamp
                        </p>
                        <h1 className="text-3xl font-serif text-[#0F172A]">Dashboard</h1>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-[#5B6475]">
                        <IconClock />
                        Last updated {fmtDate(meta.last_updated)}
                    </div>
                </div>

                {needsDates.length > 0 && <NeedsDates events={needsDates} />}

                {/* Top stat cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
                    <StatCard
                        icon={<IconCalendar />}
                        label="Total events"
                        to={EVENTS}
                        value={meta.total_events}
                        tint="bg-[#0F3D91]/[0.06] text-[#0F172A]"
                        delay={0}
                    />
                    <StatCard
                        icon={<IconCheck />}
                        label="Published"
                        to={eventsLink({ status: "published" })}
                        value={meta.published_events}
                        tint="bg-[#15803D]/10 text-[#15803D]"
                        delay={0.04}
                    />
                    <StatCard
                        icon={<IconDraft />}
                        label="Draft"
                        to={eventsLink({ status: "draft" })}
                        value={meta.draft_events}
                        tint="bg-[#1E4FB4]/10 text-[#1E4FB4]"
                        delay={0.08}
                    />
                    <StatCard
                        icon={<IconArchive />}
                        label="Archived"
                        to={eventsLink({ status: "archived" })}
                        value={meta.archived_events}
                        tint="bg-[#5B6475]/10 text-[#5B6475]"
                        delay={0.12}
                    />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                    {/* Left column */}
                    <div className="lg:col-span-2">
                        {/* Event states */}
                        <Section title="Event states" description="Where events currently stand.">
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                <StatePill
                                    label="Coming soon"
                                    to={eventsLink({ state: "Upcoming" })}
                                    value={meta.upcoming_events}
                                    styleClass="bg-[#0F3D91]/[0.06] text-[#0F172A]/70 border border-[#0F172A]/15"
                                    delay={0}
                                />
                                <StatePill
                                    label="In Progress"
                                    to={eventsLink({ state: "In Progress" })}
                                    value={meta.in_progress_events}
                                    styleClass="bg-[#1E4FB4]/10 text-[#1E4FB4] border border-[#1E4FB4]/30"
                                    delay={0.04}
                                />
                                <StatePill
                                    label="Completed"
                                    to={eventsLink({ state: "Completed" })}
                                    value={meta.completed_events}
                                    styleClass="bg-[#5B6475]/10 text-[#5B6475] border border-[#5B6475]/20"
                                    delay={0.08}
                                />
                                <StatePill
                                    label="Sold Out"
                                    to={eventsLink({ state: "Sold Out" })}
                                    value={meta.sold_out_events}
                                    styleClass="bg-[#C2362F]/[0.08] text-[#C2362F] border border-[#C2362F]/20"
                                    delay={0.12}
                                />
                            </div>
                        </Section>

                        {/* Event types */}
                        <Section title="Events by type" description="Breakdown across event categories.">
                            <div className="space-y-1">
                                {typeStats.map((t, i) => (
                                    <BarRow
                                        key={t.key}
                                        label={t.label}
                                        value={t.value}
                                        to={eventsLink({ type: t.type })}
                                        max={maxTypeValue}
                                        barClass={TYPE_BAR_COLORS[i % TYPE_BAR_COLORS.length]}
                                        delay={i * 0.05}
                                    />
                                ))}
                            </div>
                        </Section>

                        {/* Labels */}
                        <Section
                            title="Labels"
                            description="Display labels currently assigned across events."
                        >
                            {labelEntries.length === 0 ? (
                                <p className="text-sm text-[#5B6475]/60">No labels assigned yet.</p>
                            ) : (
                                <div className="space-y-1">
                                    {labelEntries.map(([label, value], i) => (
                                        <BarRow
                                            key={label}
                                            label={label}
                                            value={value}
                                            to={eventsLink({ label })}
                                            max={maxLabelValue}
                                            barClass="bg-[#1E4FB4]"
                                            delay={i * 0.04}
                                        />
                                    ))}
                                </div>
                            )}
                        </Section>
                        {userMeta && (
                            <Section title="Users" description="Account activity and verification status.">
                                <div className="grid grid-cols-2 gap-3 mb-4">
                                    <StatCard
                                        icon={<IconUsers />}
                                        label="Total users"
                        to={USERS}
                                        value={userMeta.total_users}
                                        tint="bg-[#0F3D91]/[0.06] text-[#0F172A]"
                                        delay={0}
                                    />
                                    <StatCard
                                        icon={<IconShieldCheck />}
                                        label="Verified"
                        to={USERS}
                                        value={userMeta.verified_users}
                                        tint="bg-[#15803D]/10 text-[#15803D]"
                                        delay={0.04}
                                    />
                                </div>

                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                    <StatePill
                                        label="Active"
                                        to={USERS}
                                        value={userMeta.active_users}
                                        styleClass="bg-[#15803D]/10 text-[#15803D] border border-[#15803D]/25"
                                        delay={0}
                                    />
                                    <StatePill
                                        label="Inactive"
                                        to={USERS}
                                        value={userMeta.inactive_users}
                                        styleClass="bg-[#5B6475]/10 text-[#5B6475] border border-[#5B6475]/20"
                                        delay={0.04}
                                    />
                                    <StatePill
                                        label="With email"
                                        to={USERS}
                                        value={userMeta.users_with_email}
                                        styleClass="bg-[#1E4FB4]/10 text-[#1E4FB4] border border-[#1E4FB4]/30"
                                        delay={0.08}
                                    />
                                    <StatePill
                                        label="Without email"
                                        to={USERS}
                                        value={userMeta.users_without_email}
                                        styleClass="bg-[#C2362F]/[0.08] text-[#C2362F] border border-[#C2362F]/20"
                                        delay={0.12}
                                    />
                                </div>
                            </Section>
                        )}
                    </div>

                    {/* Right column */}
                    <div>
                        <Section
                            title="Recent activity"
                            description="New events and users added to Basecamp."
                        >
                            <p className="text-xs font-medium tracking-wide text-[#5B6475] uppercase mb-2">
                                Events
                            </p>
                            <div className="space-y-3 mb-5">
                                <ActivityRow icon={<IconTrend />} label="Today" value={meta.created_today} to={eventsLink({ created: "today" })} />
                                <ActivityRow icon={<IconTrend />} label="This week" value={meta.created_this_week} to={eventsLink({ created: "week" })} />
                                <ActivityRow icon={<IconTrend />} label="This month" value={meta.created_this_month} to={eventsLink({ created: "month" })} />
                            </div>

                            {userMeta && (
                                <>
                                    <p className="text-xs font-medium tracking-wide text-[#5B6475] uppercase mb-2">
                                        Users
                                    </p>
                                    <div className="space-y-3">
                                        <ActivityRow icon={<IconUsers />} label="Today" value={userMeta.new_users_today} to={USERS} />
                                        <ActivityRow icon={<IconUsers />} label="This week" value={userMeta.new_users_this_week} to={USERS} />
                                        <ActivityRow icon={<IconUsers />} label="This month" value={userMeta.new_users_this_month} to={USERS} />
                                    </div>
                                </>
                            )}
                        </Section>

                        <Section title="Quick summary">
                            <div className="space-y-2 text-sm">
                                <div className="flex justify-between">
                                    <span className="text-[#5B6475]">Publish rate</span>
                                    <span className="text-[#0F172A] font-medium">
                                        {meta.total_events > 0
                                            ? Math.round((meta.published_events / meta.total_events) * 100)
                                            : 0}
                                        %
                                    </span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-[#5B6475]">Distinct labels</span>
                                    <span className="text-[#0F172A] font-medium">
                                        {labelEntries.length}
                                    </span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-[#5B6475]">Event types in use</span>
                                    <span className="text-[#0F172A] font-medium">
                                        {typeStats.filter((t) => t.value > 0).length}
                                    </span>
                                </div>
                            </div>
                        </Section>
                    </div>
                </div>

                <div className="mb-16" />
            </main>
        </div>
    );
}