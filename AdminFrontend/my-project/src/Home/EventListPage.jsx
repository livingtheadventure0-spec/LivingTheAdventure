import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { loadAllEvents as loadEvents, rememberedAllEvents as rememberedEvents } from "../utils/sharedData";
import Navbar from "../components/Navbar/NavBar";
import { Check, Link2, QrCode } from "lucide-react";
import { eventLink } from "../Share/eventQr";
import ShareEventDialog from "../Share/ShareEventDialog";
import { useAddedTabs } from "../Tabs/tabOptions";

/**
 * Same "Basecamp" palette as the login page and navbar — ink / paper /
 * brass — kept consistent across the whole admin surface.
 */

const EASE = [0.16, 1, 0.3, 1];
const PAGE_SIZE_OPTIONS = [10, 25, 50];

const DIFFICULTY_RANK = {
    easy: 1,
    moderate: 2,
    difficult: 3,
    strenuous: 3,
    hard: 3,
    "very hard": 4,
    extreme: 4,
};

// Raw `event_type` values from the API are inconsistent ("adventure ",
// "peek" instead of "peak"), so normalize before using them to filter/group.
function normalizeType(rawType) {
    const t = (rawType || "").trim().toLowerCase();
    if (t === "peek") return "peak";
    if (t === "special_event") return "special event";
    return t || "unknown";
}

function difficultyOf(event) {
    return (
        event.adventure_difficulty_level ||
        event.trek_difficulty_level ||
        event.peak_difficulty_level ||
        null
    );
}

function difficultyRank(event) {
    const d = (difficultyOf(event) || "").toLowerCase();
    return DIFFICULTY_RANK[d] ?? 0;
}

function durationOf(event) {
    return event.duration_days ?? 0;
}

// Loosely groups the many free-text `state` values seen from the API into a
// small set of visual buckets, without discarding the original label.
function stateBucket(state) {
    const s = (state || "").toLowerCase();
    if (s.includes("launch")) return "live";
    if (s.includes("progress")) return "active";
    if (s.includes("completed")) return "done";
    if (s.includes("upcoming")) return "upcoming";
    return "other";
}

const STATE_STYLES = {
    live: "bg-[#15803D]/10 text-[#15803D] border border-[#15803D]/25",
    active: "bg-[#1E4FB4]/10 text-[#1E4FB4] border border-[#1E4FB4]/30",
    upcoming: "bg-[#0F3D91]/[0.06] text-[#0F172A]/70 border border-[#0F172A]/15",
    done: "bg-[#5B6475]/10 text-[#5B6475] border border-[#5B6475]/20",
    other: "bg-[#C2362F]/[0.08] text-[#C2362F] border border-[#C2362F]/20",
};

const TYPE_LABELS = {
    trek: "Trek",
    adventure: "Adventure",
    // UI copy change: display "Tour" while retaining the API event_type value "trip".
    trip: "Tour",
    peak: "Peak",
    "special event": "Special Event",
    unknown: "Other",
};

// Extra filters that only come from a Dashboard link (?status=, ?label=, ?created=).
const STATUS_LABELS = { published: "Published", draft: "Draft", archived: "Archived" };
const STATUS_STYLES = {
    published: "bg-[#15803D]/10 text-[#15803D] border border-[#15803D]/25",
    draft: "bg-[#B45309]/10 text-[#B45309] border border-[#B45309]/25",
    archived: "bg-[#5B6475]/10 text-[#5B6475] border border-[#5B6475]/20",
};
const CREATED_LABELS = { today: "Created today", week: "Created this week", month: "Created this month" };
const NO_LABEL = "No label";

function createdSince(range) {
    const now = new Date();
    if (range === "today") return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (range === "week") return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    if (range === "month") return new Date(now.getFullYear(), now.getMonth(), 1);
    return null;
}

function SortIcon({ direction }) {
    return (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
            {direction === "asc" ? <path d="m18 15-6-6-6 6" /> : <path d="m6 9 6 6 6-6" />}
        </svg>
    );
}

export default function EventsListPage() {
    // Events seen earlier in this tab show at once; a fresh copy replaces them.
    const [events, setEvents] = useState(() => rememberedEvents() || []);
    const [loading, setLoading] = useState(() => !rememberedEvents());
    const [error, setError] = useState("");
    const [sharing, setSharing] = useState(null); // event whose QR and link are open

    const [searchParams, setSearchParams] = useSearchParams();
    const [search, setSearch] = useState("");
    const [typeFilter, setTypeFilter] = useState(() => searchParams.get("type") || "all");
    const [stateFilter, setStateFilter] = useState(() => searchParams.get("state") || "all");
    const [statusFilter, setStatusFilter] = useState(() => searchParams.get("status") || "");
    const labelFilter = searchParams.get("label") || "";
    const createdFilter = searchParams.get("created") || "";
    const [sortKey, setSortKey] = useState("created_desc");
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(25);

    const navigate = useNavigate();
    const addedTabs = useAddedTabs();
    const typeLabel = (type) => TYPE_LABELS[normalizeType(type)] || addedTabs.find((tab) => tab.key === type)?.name || type;

    const [copiedId, setCopiedId] = useState(null); // event whose link was just copied
    const copyLink = async (event) => {
        try {
            await navigator.clipboard.writeText(eventLink(event));
            setCopiedId(event.event_id);
            setTimeout(() => setCopiedId((id) => (id === event.event_id ? null : id)), 2000);
        } catch {
            setSharing(event); // copying is blocked here: show the link instead
        }
    };

    useEffect(() => {
        let cancelled = false;
        async function load() {
            if (!rememberedEvents()) setLoading(true);
            setError("");
            try {
                const list = await loadEvents();
                if (!cancelled) setEvents(list);
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err.response?.data?.message ||
                        "Couldn't load events. Try refreshing the page."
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

    const typeOptions = useMemo(() => {
        const set = new Set(events.map((e) => normalizeType(e.event_type)));
        if (typeFilter !== "all") set.add(typeFilter);
        return Array.from(set).sort();
    }, [events, typeFilter]);

    const stateOptions = useMemo(() => {
        const set = new Set(events.map((e) => e.state).filter(Boolean));
        if (stateFilter !== "all") set.add(stateFilter);
        return Array.from(set).sort();
    }, [events, stateFilter]);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        const since = createdSince(createdFilter);
        return events.filter((e) => {
            if (typeFilter !== "all" && normalizeType(e.event_type) !== typeFilter) return false;
            if (stateFilter !== "all" && e.state !== stateFilter) return false;
            if (statusFilter && e.status !== statusFilter) return false;
            if (labelFilter && ((e.label || "").trim() || NO_LABEL) !== labelFilter) return false;
            if (since && !(e.created_at && new Date(e.created_at) >= since)) return false;
            if (q) {
                const hay = `${e.title} ${e.location}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }, [events, search, typeFilter, stateFilter, statusFilter, labelFilter, createdFilter]);

    const sorted = useMemo(() => {
        const arr = [...filtered];
        switch (sortKey) {
            case "created_desc":
                return arr.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
            case "created_asc":
                return arr.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
            case "title_asc":
                return arr.sort((a, b) => a.title.localeCompare(b.title));
            case "title_desc":
                return arr.sort((a, b) => b.title.localeCompare(a.title));
            case "type_asc":
                return arr.sort((a, b) =>
                    normalizeType(a.event_type).localeCompare(normalizeType(b.event_type))
                );
            case "duration_asc":
                return arr.sort((a, b) => durationOf(a) - durationOf(b));
            case "duration_desc":
                return arr.sort((a, b) => durationOf(b) - durationOf(a));
            case "difficulty_asc":
                return arr.sort((a, b) => difficultyRank(a) - difficultyRank(b));
            case "difficulty_desc":
                return arr.sort((a, b) => difficultyRank(b) - difficultyRank(a));
            default:
                return arr;
        }
    }, [filtered, sortKey]);

    const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
    const clampedPage = Math.min(page, totalPages);
    const pageItems = sorted.slice(
        (clampedPage - 1) * pageSize,
        clampedPage * pageSize
    );

    // Reset to page 1 whenever the result set changes shape
    useEffect(() => {
        setPage(1);
    }, [search, typeFilter, stateFilter, statusFilter, labelFilter, createdFilter, sortKey, pageSize]);

    const resetFilters = () => {
        setSearch("");
        setTypeFilter("all");
        setStateFilter("all");
        setSortKey("created_desc");
        setStatusFilter("");
        setSearchParams({}, { replace: true });
    };

    const dropParam = (key) => {
        const next = new URLSearchParams(searchParams);
        next.delete(key);
        setSearchParams(next, { replace: true });
    };

    const linkChips = [
        labelFilter && { key: "label", text: `Label: ${labelFilter}` },
        createdFilter && { key: "created", text: CREATED_LABELS[createdFilter] || createdFilter },
    ].filter(Boolean);

    return (
        <div className="min-h-screen bg-[#F3F6FB]">
            <Navbar />

            <main className="max-w-7xl mx-auto px-4 py-6 sm:px-6 sm:py-10">
                {/* Header */}
                <div className="flex flex-wrap items-end justify-between gap-4 mb-5 sm:mb-8">
                    <div>
                        <p className="text-[11px] font-medium tracking-[0.3em] text-[#1E4FB4] uppercase mb-1">
                            Basecamp
                        </p>
                        <h1 className="text-3xl font-serif text-[#0F172A]">Events</h1>
                    </div>
                    <button
                        onClick={() => navigate("/admin/events/new")}
                        className="bg-[#0F3D91] hover:bg-[#1E4FB4] text-white text-sm font-medium px-5 py-2.5 rounded-xl transition-colors"
                    >
                        + New event
                    </button>
                </div>

                {/* Toolbar */}
                <div className="mb-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
                    <div className="relative col-span-2 sm:flex-1 sm:min-w-[220px]">
                        <svg
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-[#5B6475]/60"
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                        >
                            <circle cx="11" cy="11" r="7" />
                            <path d="m21 21-4.35-4.35" />
                        </svg>
                        <input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search by title or location"
                            className="w-full bg-white border border-[#0F172A]/12 rounded-xl pl-9 pr-3 py-2.5 text-sm text-[#0F172A] placeholder:text-[#5B6475]/50 outline-none focus:border-[#1E4FB4] transition-colors"
                        />
                    </div>

                    <select
                        value={typeFilter}
                        onChange={(e) => setTypeFilter(e.target.value)}
                        className="min-w-0 w-full bg-white border border-[#0F172A]/12 rounded-xl px-2.5 py-2.5 text-[13px] text-[#0F172A] outline-none focus:border-[#1E4FB4] transition-colors sm:w-auto sm:px-3 sm:text-sm"
                    >
                        <option value="all">All types</option>
                        {typeOptions.map((t) => (
                            <option key={t} value={t}>
                                {typeLabel(t)}
                            </option>
                        ))}
                    </select>

                    <select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        aria-label="Status"
                        className="min-w-0 w-full bg-white border border-[#0F172A]/12 rounded-xl px-2.5 py-2.5 text-[13px] text-[#0F172A] outline-none focus:border-[#1E4FB4] transition-colors sm:w-auto sm:px-3 sm:text-sm"
                    >
                        <option value="">All status</option>
                        <option value="published">Published</option>
                        <option value="draft">Draft</option>
                        <option value="archived">Archived</option>
                    </select>

                    <select
                        value={stateFilter}
                        onChange={(e) => setStateFilter(e.target.value)}
                        className="min-w-0 w-full bg-white border border-[#0F172A]/12 rounded-xl px-2.5 py-2.5 text-[13px] text-[#0F172A] outline-none focus:border-[#1E4FB4] transition-colors sm:w-auto sm:px-3 sm:text-sm"
                    >
                        <option value="all">All states</option>
                        {stateOptions.map((s) => (
                            <option key={s} value={s}>
                                {s === "Upcoming" ? "Upcoming (Coming soon)" : s}
                            </option>
                        ))}
                    </select>

                    <select
                        value={sortKey}
                        onChange={(e) => setSortKey(e.target.value)}
                        className="min-w-0 w-full bg-white border border-[#0F172A]/12 rounded-xl px-2.5 py-2.5 text-[13px] text-[#0F172A] outline-none focus:border-[#1E4FB4] transition-colors sm:w-auto sm:px-3 sm:text-sm"
                    >
                        <option value="created_desc">Newest first</option>
                        <option value="created_asc">Oldest first</option>
                        <option value="title_asc">Title A–Z</option>
                        <option value="title_desc">Title Z–A</option>
                        <option value="type_asc">Type</option>
                        <option value="duration_asc">Shortest duration</option>
                        <option value="duration_desc">Longest duration</option>
                        <option value="difficulty_asc">Easiest first</option>
                        <option value="difficulty_desc">Hardest first</option>
                    </select>

                    {linkChips.map((chip) => (
                        <button
                            key={chip.key}
                            type="button"
                            onClick={() => dropParam(chip.key)}
                            aria-label={`Remove filter ${chip.text}`}
                            className="col-span-2 justify-self-start inline-flex items-center gap-1.5 rounded-full border border-[#1E4FB4]/30 bg-[#1E4FB4]/10 px-3 py-1.5 text-sm text-[#1E4FB4] hover:bg-[#1E4FB4]/15 sm:col-span-1"
                        >
                            {chip.text}
                            <span aria-hidden="true">×</span>
                        </button>
                    ))}

                    {(search || typeFilter !== "all" || stateFilter !== "all" || statusFilter || linkChips.length > 0 || sortKey !== "created_desc") && (
                        <button
                            onClick={resetFilters}
                            className="col-span-2 justify-self-start text-sm text-[#C2362F] hover:underline"
                        >
                            Clear
                        </button>
                    )}
                </div>

                {/* Phones: one card per event */}
                <div className="space-y-2.5 md:hidden">
                    {loading && Array.from({ length: 5 }).map((_, i) => (
                        <div key={i} className="h-24 animate-pulse rounded-2xl bg-white" />
                    ))}
                    {!loading && error && <p className="rounded-2xl bg-white px-4 py-8 text-center text-sm text-[#C2362F]">{error}</p>}
                    {!loading && !error && pageItems.length === 0 && (
                        <p className="rounded-2xl bg-white px-4 py-8 text-center text-sm text-[#5B6475]">No events match these filters.</p>
                    )}
                    {!loading && !error && pageItems.map((event) => {
                        const bucket = stateBucket(event.state);
                        const meta = [difficultyOf(event), `${event.duration_days}D / ${event.duration_nights}N`, event.max_participants_allowed ? `${event.max_participants_allowed} seats` : null].filter(Boolean);
                        return (
                            <div key={event.event_id} className="relative">
                            <button
                                type="button"
                                onClick={() => navigate(`/admin/events/${event.event_id}`)}
                                className="flex w-full gap-3 rounded-2xl border border-[#0F172A]/8 bg-white p-3 pr-14 text-left transition-colors active:bg-[#F3F6FB]"
                            >
                                <img
                                    src={event.cover_image_url || event.poster_horizontal_1_url || event.poster_vertical_3_url}
                                    alt=""
                                    className="h-20 w-20 shrink-0 rounded-xl bg-[#0F3D91]/5 object-cover"
                                    onError={(e) => { e.currentTarget.style.visibility = "hidden"; }}
                                />
                                <div className="min-w-0 flex-1">
                                    <p className="line-clamp-2 text-[15px] font-medium leading-snug text-[#0F172A]">{event.title}</p>
                                    {event.location && <p className="mt-0.5 truncate text-xs text-[#5B6475]">{event.location}</p>}
                                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                        {event.status && event.status !== "published" && (
                                            <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLES[event.status] || STATUS_STYLES.draft}`}>{STATUS_LABELS[event.status] || event.status}</span>
                                        )}
                                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATE_STYLES[bucket]}`}>{event.state}</span>
                                        <span className="rounded-full bg-[#0F3D91]/[0.06] px-2 py-0.5 text-[11px] font-medium text-[#0F172A]/75">
                                            {typeLabel(event.event_type)}
                                        </span>
                                        <span className="text-[11px] text-[#5B6475]">{meta.join(" · ")}</span>
                                    </div>
                                </div>
                            </button>
                            <button
                                type="button"
                                onClick={() => setSharing(event)}
                                aria-label={`QR code and link for ${event.title}`}
                                className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-xl text-[#1E4FB4] active:bg-[#1E4FB4]/10"
                            >
                                <QrCode size={20} />
                            </button>
                            </div>
                        );
                    })}
                </div>

                {/* Wider screens: table */}
                <div className="hidden bg-white rounded-xl border border-[#0F172A]/8 overflow-hidden md:block">
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="border-b border-[#0F172A]/8 text-left">
                                    <th className="px-5 py-3 font-medium text-[#5B6475] w-[34%]">Event</th>
                                    <th className="px-5 py-3 font-medium text-[#5B6475]">Type</th>
                                    <th className="px-5 py-3 font-medium text-[#5B6475]">Difficulty</th>
                                    <th className="px-5 py-3 font-medium text-[#5B6475]">Duration</th>
                                    <th className="px-5 py-3 font-medium text-[#5B6475]">Capacity</th>
                                    <th className="px-5 py-3 font-medium text-[#5B6475]">State</th>
                                </tr>
                            </thead>
                            <tbody>
                                {loading &&
                                    Array.from({ length: 6 }).map((_, i) => (
                                        <tr key={i} className="border-b border-[#0F172A]/6 last:border-0">
                                            <td className="px-5 py-4" colSpan={6}>
                                                <div className="h-10 bg-[#0F3D91]/5 rounded-xl animate-pulse" />
                                            </td>
                                        </tr>
                                    ))}

                                {!loading && error && (
                                    <tr>
                                        <td colSpan={6} className="px-5 py-10 text-center text-[#C2362F]">
                                            {error}
                                        </td>
                                    </tr>
                                )}

                                {!loading && !error && pageItems.length === 0 && (
                                    <tr>
                                        <td colSpan={6} className="px-5 py-10 text-center text-[#5B6475]">
                                            No events match these filters.
                                        </td>
                                    </tr>
                                )}

                                {!loading &&
                                    !error &&
                                    pageItems.map((event, i) => {
                                        const bucket = stateBucket(event.state);
                                        return (
                                            <motion.tr
                                                key={event.event_id}
                                                initial={{ opacity: 0 }}
                                                animate={{ opacity: 1 }}
                                                transition={{ duration: 0.25, ease: EASE, delay: i * 0.02 }}
                                                onClick={() => navigate(`/admin/events/${event.event_id}`)}
                                                className="border-b border-[#0F172A]/6 last:border-0 cursor-pointer hover:bg-[#1E4FB4]/[0.04] transition-colors"
                                            >
                                                <td className="px-5 py-3.5">
                                                    <div className="flex items-center gap-3">
                                                        <img
                                                            src={event.cover_image_url}
                                                            alt=""
                                                            className="h-11 w-11 rounded-xl object-cover shrink-0 bg-[#0F3D91]/5"
                                                        />
                                                        <div className="min-w-0">
                                                            <p className="text-[#0F172A] font-medium truncate">
                                                                {event.title}
                                                            </p>
                                                            <p className="text-[#5B6475] text-xs truncate">
                                                                {event.location}
                                                            </p>
                                                        </div>
                                                        <div className="ml-auto flex shrink-0 items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                                                            {event.status === "published" && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => copyLink(event)}
                                                                    title="Copy link"
                                                                    aria-label={`Copy link for ${event.title}`}
                                                                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#0F172A]/12 bg-white text-[#1E4FB4] transition-colors hover:border-[#1E4FB4]"
                                                                >
                                                                    {copiedId === event.event_id ? <Check size={15} /> : <Link2 size={15} />}
                                                                </button>
                                                            )}
                                                            <button
                                                                type="button"
                                                                onClick={() => setSharing(event)}
                                                                title="QR code & link"
                                                                aria-label={`QR code and link for ${event.title}`}
                                                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#0F172A]/12 bg-white text-[#1E4FB4] transition-colors hover:border-[#1E4FB4]"
                                                            >
                                                                <QrCode size={15} />
                                                            </button>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-5 py-3.5">
                                                    <span className="inline-block px-2.5 py-1 rounded-full text-xs font-medium bg-[#0F3D91]/[0.06] text-[#0F172A]/75">
                                                        {typeLabel(event.event_type)}
                                                    </span>
                                                </td>
                                                <td className="px-5 py-3.5 text-[#0F172A]/80">
                                                    {difficultyOf(event) || "—"}
                                                </td>
                                                <td className="px-5 py-3.5 text-[#0F172A]/80">
                                                    {event.duration_days}D / {event.duration_nights}N
                                                </td>
                                                <td className="px-5 py-3.5 text-[#0F172A]/80">
                                                    {event.max_participants_allowed ?? "—"}
                                                </td>
                                                <td className="px-5 py-3.5">
                                                    <span
                                                        className={`inline-block px-2.5 py-1 rounded-full text-xs font-medium ${STATE_STYLES[bucket]}`}
                                                    >
                                                        {event.state}
                                                    </span>
                                                    {event.status && event.status !== "published" && (
                                                        <span className={`ml-1.5 inline-block px-2.5 py-1 rounded-full text-xs font-medium ${STATUS_STYLES[event.status] || STATUS_STYLES.draft}`}>
                                                            {STATUS_LABELS[event.status] || event.status}
                                                        </span>
                                                    )}
                                                </td>
                                            </motion.tr>
                                        );
                                    })}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* Pagination */}
                {!loading && !error && sorted.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-4 mt-5">
                        <p className="text-sm text-[#5B6475]">
                            Showing {(clampedPage - 1) * pageSize + 1}–
                            {Math.min(clampedPage * pageSize, sorted.length)} of {sorted.length}
                        </p>

                        <div className="flex items-center gap-3">
                            <select
                                value={pageSize}
                                onChange={(e) => setPageSize(Number(e.target.value))}
                                className="bg-white border border-[#0F172A]/12 rounded-xl px-2.5 py-1.5 text-sm text-[#0F172A] outline-none focus:border-[#1E4FB4]"
                            >
                                {PAGE_SIZE_OPTIONS.map((n) => (
                                    <option key={n} value={n}>
                                        {n} / page
                                    </option>
                                ))}
                            </select>

                            <div className="flex items-center gap-1">
                                <button
                                    disabled={clampedPage === 1}
                                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                                    className="h-8 w-8 flex items-center justify-center rounded-xl border border-[#0F172A]/12 text-[#0F172A] disabled:opacity-30 disabled:cursor-not-allowed hover:border-[#1E4FB4] transition-colors"
                                    aria-label="Previous page"
                                >
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="m15 18-6-6 6-6" />
                                    </svg>
                                </button>
                                <span className="px-3 text-sm text-[#0F172A]">
                                    {clampedPage} / {totalPages}
                                </span>
                                <button
                                    disabled={clampedPage === totalPages}
                                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                                    className="h-8 w-8 flex items-center justify-center rounded-xl border border-[#0F172A]/12 text-[#0F172A] disabled:opacity-30 disabled:cursor-not-allowed hover:border-[#1E4FB4] transition-colors"
                                    aria-label="Next page"
                                >
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="m9 18 6-6-6-6" />
                                    </svg>
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </main>
            {sharing && <ShareEventDialog event={sharing} onClose={() => setSharing(null)} />}
        </div>
    );
}