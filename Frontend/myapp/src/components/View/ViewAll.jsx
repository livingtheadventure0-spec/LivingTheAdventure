import { createElement, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { FaChevronRight, FaMapMarkerAlt, FaRegClock, FaMountain, FaRegCalendarAlt, FaWater, FaParachuteBox, FaHiking, FaThLarge } from "react-icons/fa";
import { apiUrl } from "../../api/config.js";
import { GoPlus, GoCheck } from "react-icons/go";
import fetchEventsByType from "./FetchEvent";
import Footer from "../Footer/Footer";
import { getApiErrorMessage } from "../../api/errors.js";
import { useAuth } from "../../context/AuthContext";
import { fetchFavourites, toggleFavourite } from "../../api/favourites";

const PAGE_TITLES = {
    adventure: "Adventure Activities",
    trek: "Treks",
    trip: "Tours & Trips",
    peak: "Peak Expeditions",
    special_event: "Special Events",
    best_of_the_year: "Best of the Year",
};

// Booking status shown on each card, in the order the page lists them.
const STATUS = {
    open: { label: "Booking open", dot: "bg-emerald-400", rank: 0 },
    live: { label: "Happening now", dot: "bg-sky-400", rank: 1 },
    soon: { label: "Coming soon", dot: "bg-amber-400", rank: 2 },
    done: { label: "Completed", dot: "bg-neutral-500", rank: 3 },
};

const FILTERS = [
    { key: "all", label: "All" },
    { key: "open", label: "Booking open" },
    { key: "soon", label: "Coming soon" },
    { key: "live", label: "Happening now" },
    { key: "done", label: "Completed" },
];

// Adventure activity groups. Set per event in the admin panel ("Activity type");
// events saved before that field existed are sorted by keywords in their category and title.
const ACTIVITY_GROUPS = [
    { key: "all", label: "All activities", icon: FaThLarge },
    {
        key: "water",
        label: "Water sports",
        icon: FaWater,
        words: ["water", "rafting", "kayak", "canoe", "boat", "scuba", "snorkel", "swim", "river", "lake", "jet ski", "surf", "banana ride", "cliff jump"],
    },
    {
        key: "land",
        label: "Land activities",
        icon: FaHiking,
        words: ["climb", "rappel", "trek", "hik", "camp", "valley", "pinnacle", "fort", "jungle", "cycl", "atv", "bouldering", "caving", "via ferrata", "zorb"],
    },
    {
        key: "air",
        label: "Air sports",
        icon: FaParachuteBox,
        words: ["paraglid", "parasail", "paramotor", "skydiv", "zipline", "zip line", "flying fox", "bungee", "hot air", "giant swing", "sky cycl"],
    },
];

/** Groups chosen in the admin panel win; older events without a choice are guessed from their text. */
function activityGroups(chosen, text) {
    const picked = (Array.isArray(chosen) ? chosen : [])
        .map((item) => String(item || "").toLowerCase())
        .filter((item) => ["water", "land", "air"].includes(item));
    if (picked.length) return [...new Set(picked)];
    const value = String(text || "").toLowerCase();
    const groups = ACTIVITY_GROUPS.filter((group) => group.words?.some((word) => value.includes(word))).map((group) => group.key);
    return groups.length ? groups : ["land"];
}

/** Next upcoming batch date and lowest price for every event, from one schedules request. */
async function fetchScheduleSummary() {
    const { data } = await axios.get(apiUrl("/event-schedules/"), { params: { limit: 500 } });
    const now = Date.now();
    const summary = new Map();
    for (const schedule of Array.isArray(data) ? data : []) {
        if (String(schedule?.status || "active").toLowerCase() !== "active") continue;
        const details = schedule?.schedule_data || {};
        const start = new Date(details.basic_details?.start_datetime);
        const end = new Date(details.basic_details?.end_datetime || details.basic_details?.start_datetime);
        if (Number.isNaN(start.getTime()) || end.getTime() < now) continue;
        const entry = summary.get(schedule.event_id) || { next: null, price: null };
        if (!entry.next || start < entry.next) entry.next = start;
        for (const pickup of details.pickups || []) {
            const price = Number(pickup?.price_per_person);
            if (price > 0 && (entry.price === null || price < entry.price)) entry.price = price;
        }
        summary.set(schedule.event_id, entry);
    }
    return summary;
}

const formatPrice = (value) => `₹${Math.round(value).toLocaleString("en-IN")}`;
const formatDate = (date) => date.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });

function statusKey(state) {
    const value = String(state || "").toLowerCase();
    if (value.startsWith("launch")) return "open";
    if (value.startsWith("in progress")) return "live";
    if (value.startsWith("upcoming")) return "soon";
    if (value.startsWith("complete")) return "done";
    return "soon";
}

/** "GORAKHGAD CLIMBING & TREK" -> "Gorakhgad Climbing & Trek"; normal titles are left alone. */
function displayTitle(title) {
    const text = String(title || "").replace(/\s+/g, " ").replace(/\s+,/g, ",").trim();
    if (!text || text !== text.toUpperCase()) return text;
    return text.toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (_, sep, letter) => sep + letter.toUpperCase());
}

function formatDuration(days, nights) {
    const d = Number(days) || 0;
    const n = Number(nights) || 0;
    if (!d && !n) return "";
    if (n) return `${d}D / ${n}N`;
    return `${d} ${d === 1 ? "Day" : "Days"}`;
}

function EventGridCard({ event, isFavourite, onToggleFavourite }) {
    const status = STATUS[event.status];
    const meta = [event.duration, event.difficulty].filter(Boolean);

    return (
        <article className="group relative min-w-0">
            <Link
                to={`/eventDetails/${event.id}`}
                className="block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-4 focus-visible:ring-offset-neutral-950"
            >
                <div className="relative aspect-[4/5] overflow-hidden rounded-2xl bg-neutral-800">
                    {event.image ? (
                        <img
                            src={event.image}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className={`h-full w-full object-cover transition-transform duration-500 group-hover:scale-105 ${event.status === "done" ? "opacity-75" : ""}`}
                            onError={(e) => { e.currentTarget.style.visibility = "hidden"; }}
                        />
                    ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-b from-neutral-800 to-neutral-900 text-gray-500">
                            <FaMountain className="text-3xl" aria-hidden="true" />
                            <span className="text-[11px] uppercase tracking-wider">Photo coming soon</span>
                        </div>
                    )}

                    <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/50 to-transparent" />
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/70 to-transparent" />

                    <span className="absolute bottom-3 left-3 inline-flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                        <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} aria-hidden="true" />
                        {status.label}
                    </span>
                </div>

                <div className="mt-3 px-0.5">
                    <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug text-white transition-colors group-hover:text-gray-200">
                        {event.title}
                    </h3>
                    {event.location && (
                        <p className="mt-1.5 flex items-center gap-1.5 text-xs text-gray-400">
                            <FaMapMarkerAlt className="shrink-0 text-[10px]" aria-hidden="true" />
                            <span className="truncate">{event.location}</span>
                        </p>
                    )}
                    {(event.price || event.next) && (
                        <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            {event.price ? (
                                <span className="text-sm font-semibold text-white">
                                    {formatPrice(event.price)}<span className="ml-1 text-[11px] font-normal text-gray-500">/ person</span>
                                </span>
                            ) : null}
                            {event.next && (
                                <span className="inline-flex items-center gap-1 text-[11px] text-gray-400">
                                    <FaRegCalendarAlt className="text-[9px]" aria-hidden="true" />
                                    {formatDate(event.next)}
                                </span>
                            )}
                        </div>
                    )}
                    {meta.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                            {event.duration && (
                                <span className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-0.5 text-[11px] text-gray-300">
                                    <FaRegClock className="text-[9px]" aria-hidden="true" />
                                    {event.duration}
                                </span>
                            )}
                            {event.difficulty && (
                                <span className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-0.5 text-[11px] capitalize text-gray-300">
                                    <FaMountain className="text-[9px]" aria-hidden="true" />
                                    {event.difficulty}
                                </span>
                            )}
                        </div>
                    )}
                </div>
            </Link>

            <button
                type="button"
                onClick={() => onToggleFavourite(event.uuid)}
                aria-pressed={isFavourite}
                aria-label={isFavourite ? `Remove ${event.title} from favourites` : `Save ${event.title} to favourites`}
                title={isFavourite ? "Saved" : "Save"}
                className={`absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full backdrop-blur-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${isFavourite ? "bg-white text-black" : "bg-black/60 text-white hover:bg-black/80"}`}
            >
                {isFavourite ? <GoCheck className="text-base" /> : <GoPlus className="text-base" />}
            </button>
        </article>
    );
}

function CardSkeleton() {
    return (
        <div className="animate-pulse" aria-hidden="true">
            <div className="aspect-[4/5] rounded-2xl bg-white/[0.06]" />
            <div className="mt-3 h-4 w-4/5 rounded bg-white/[0.06]" />
            <div className="mt-2 h-3 w-3/5 rounded bg-white/[0.06]" />
            <div className="mt-3 flex gap-1.5">
                <div className="h-5 w-14 rounded bg-white/[0.06]" />
                <div className="h-5 w-16 rounded bg-white/[0.06]" />
            </div>
        </div>
    );
}

function ViewAll({ event_type, state }) {
    const [events, setEvents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [favourites, setFavourites] = useState(new Set());
    const [filter, setFilter] = useState(state ? statusKey(state) : "all");
    const [schedules, setSchedules] = useState(new Map());
    const [activity, setActivity] = useState("all");
    const showActivityFilter = event_type === "adventure";

    const { user } = useAuth();
    const pageTitle = PAGE_TITLES[event_type] || "All Events";

    useEffect(() => {
        setFilter(state ? statusKey(state) : "all");
    }, [state, event_type]);

    useEffect(() => {
        let mounted = true;
        setLoading(true);

        const load = async () => {
            try {
                setError(null);
                // Load every event of this type; the status tabs filter on the page.
                const [data, scheduleSummary] = await Promise.all([
                    fetchEventsByType(event_type),
                    // Prices and dates are a bonus: the page still works if this fails.
                    fetchScheduleSummary().catch(() => new Map()),
                ]);

                let favIds = [];
                if (user) {
                    const token = await user.getIdToken();
                    favIds = await fetchFavourites(token);
                }

                if (!mounted) return;
                setEvents(data);
                setSchedules(scheduleSummary);
                setFavourites(new Set(favIds));
            } catch (err) {
                if (mounted) setError(getApiErrorMessage(err, "Failed to load events"));
            } finally {
                if (mounted) setLoading(false);
            }
        };

        load();

        return () => {
            mounted = false;
        };
    }, [event_type, user]);

    const cards = useMemo(() => events
        .map((event) => {
            const raw = event.raw || {};
            const plan = schedules.get(raw.event_id ?? event.event_uuid) || {};
            return {
                price: plan.price ?? null,
                next: plan.next ?? null,
                days: (Number(event.durationDays) || 0) + (Number(event.durationNights) || 0) / 10,
                groups: activityGroups(raw.activity_types, `${event.category || ""} ${event.title}`),
                id: event.id,
                uuid: event.event_uuid ?? event.id,
                title: displayTitle(event.title),
                image: event.imageUrl || raw.poster_vertical_3_url || raw.poster_horizontal_1_url,
                location: String(event.location || "").trim().replace(/\.$/, ""),
                duration: formatDuration(event.durationDays, event.durationNights),
                difficulty: String(event.difficulty || raw.trek_difficulty_level || raw.peak_difficulty_level || "").trim(),
                status: statusKey(raw.state),
            };
        })
        .sort((a, b) => STATUS[a.status].rank - STATUS[b.status].rank
            || (a.next?.getTime() ?? Infinity) - (b.next?.getTime() ?? Infinity)), [events, schedules]);


    // Activity type first; status tabs count what is left.
    const refined = useMemo(
        () => cards.filter((card) => activity === "all" || card.groups.includes(activity)),
        [cards, activity],
    );

    const activityCounts = useMemo(() => {
        const counts = { all: 0 };
        cards.forEach((card) => {
            counts.all += 1;
            card.groups.forEach((group) => { counts[group] = (counts[group] || 0) + 1; });
        });
        return counts;
    }, [cards]);

    const counts = useMemo(() => refined.reduce((acc, card) => {
        acc[card.status] = (acc[card.status] || 0) + 1;
        return acc;
    }, { all: refined.length }), [refined]);

    const visible = filter === "all" ? refined : refined.filter((card) => card.status === filter);

    const activeFilters = (activity !== "all" ? 1 : 0) + (filter !== "all" ? 1 : 0);
    const clearFilters = () => {
        setActivity("all");
        setFilter("all");
    };

    const handleToggleFavourite = async (eventId) => {
        if (!user) {
            alert("Please login to save favourites.");
            return;
        }

        // Optimistic UI update
        setFavourites((prev) => {
            const next = new Set(prev);
            if (next.has(eventId)) next.delete(eventId);
            else next.add(eventId);
            return next;
        });

        try {
            const token = await user.getIdToken();
            const isFavourite = await toggleFavourite(eventId, token);

            // Reconcile with server result
            setFavourites((prev) => {
                const next = new Set(prev);
                if (isFavourite) next.add(eventId);
                else next.delete(eventId);
                return next;
            });
        } catch (err) {
            console.error("Failed to toggle favourite from view-all", err);
        }
    };

    return (
        <div className="min-h-screen bg-neutral-950">
            {/* Page header */}
            <header className="border-b border-white/10 bg-black px-4 py-10 sm:py-12 sm:pl-24 sm:pr-6">
                <div className="mx-auto max-w-7xl">
                    <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-2 text-xs text-gray-500">
                        <Link to="/" className="transition-colors hover:text-white">Home</Link>
                        <FaChevronRight className="text-[10px]" aria-hidden="true" />
                        <span className="text-gray-300">{pageTitle}</span>
                    </nav>
                    <h1 className="font-bebas text-4xl uppercase tracking-widest text-white sm:text-5xl">
                        {pageTitle}
                    </h1>
                    <p className="mt-2 text-sm text-gray-400">
                        {loading
                            ? "Finding the best experiences for you…"
                            : `${cards.length} ${cards.length === 1 ? "experience" : "experiences"} · pick one and book your spot online`}
                    </p>
                </div>
            </header>

            <main className="px-4 pb-16 pt-6 sm:pl-24 sm:pr-6">
                <div className="mx-auto max-w-7xl">
                    {/* Activity type: water / land / air */}
                    {showActivityFilter && !loading && !error && cards.length > 0 && (
                        <div className="-mx-4 mb-5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
                            <div className="flex w-max gap-2 sm:grid sm:w-full sm:grid-cols-4 sm:gap-3" role="radiogroup" aria-label="Activity type">
                                {ACTIVITY_GROUPS.map(({ key, label, icon }) => {
                                    const active = activity === key;
                                    const count = activityCounts[key] || 0;
                                    return (
                                        <button
                                            key={key}
                                            type="button"
                                            role="radio"
                                            aria-checked={active}
                                            onClick={() => setActivity(key)}
                                            className={`flex shrink-0 items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${active ? "border-white bg-white text-black" : "border-white/10 bg-white/[0.03] text-white hover:border-white/30 hover:bg-white/[0.06]"}`}
                                        >
                                            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${active ? "bg-black text-white" : "bg-white/10 text-white"}`}>
                                                {createElement(icon, { "aria-hidden": true, className: "text-sm" })}
                                            </span>
                                            <span>
                                                <span className="block whitespace-nowrap text-sm font-semibold">{label}</span>
                                                <span className={`block text-xs ${active ? "text-black/60" : "text-gray-500"}`}>
                                                    {count ? `${count} ${count === 1 ? "activity" : "activities"}` : "Coming soon"}
                                                </span>
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* Status filter */}
                    {!loading && !error && cards.length > 0 && (
                        <div className="-mx-4 mb-3 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0" role="tablist" aria-label="Filter by status">
                            <div className="flex w-max gap-2">
                                {FILTERS.filter((item) => item.key === "all" || counts[item.key]).map((item) => {
                                    const active = filter === item.key;
                                    return (
                                        <button
                                            key={item.key}
                                            type="button"
                                            role="tab"
                                            aria-selected={active}
                                            onClick={() => setFilter(item.key)}
                                            className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${active ? "border-white bg-white text-black" : "border-white/15 text-gray-300 hover:border-white/40 hover:text-white"}`}
                                        >
                                            {item.label}
                                            <span className={`text-xs ${active ? "text-black/60" : "text-gray-500"}`}>{counts[item.key] || 0}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {!loading && !error && cards.length > 0 && (
                        <p className="mb-6 text-xs text-gray-500" aria-live="polite">
                            Showing {visible.length} of {cards.length}
                        </p>
                    )}

                    {loading ? (
                        <div className="grid grid-cols-2 gap-x-4 gap-y-8 pt-14 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4 xl:grid-cols-5">
                            {Array.from({ length: 10 }, (_, index) => <CardSkeleton key={index} />)}
                        </div>
                    ) : error ? (
                        <div className="mx-auto max-w-md rounded-2xl border border-white/10 p-8 text-center">
                            <p className="font-semibold text-white">We couldn't load these experiences</p>
                            <p className="mt-1 text-sm text-gray-400">{error}</p>
                            <button
                                type="button"
                                onClick={() => window.location.reload()}
                                className="mt-5 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black transition hover:bg-neutral-200"
                            >
                                Try again
                            </button>
                        </div>
                    ) : visible.length === 0 ? (
                        <div className="mx-auto max-w-md rounded-2xl border border-white/10 p-8 text-center">
                            <p className="font-semibold text-white">
                                {cards.length ? "Nothing here right now" : "New experiences are coming soon"}
                            </p>
                            <p className="mt-1 text-sm text-gray-400">
                                {cards.length ? "No experiences match these filters. Try removing one." : "We're planning new dates. Check back soon or explore other activities."}
                            </p>
                            <div className="mt-5 flex justify-center gap-2">
                                {cards.length > 0 && activeFilters > 0 && (
                                    <button
                                        type="button"
                                        onClick={clearFilters}
                                        className="rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black transition hover:bg-neutral-200"
                                    >
                                        Clear filters
                                    </button>
                                )}
                                <Link
                                    to="/"
                                    className="rounded-full border border-white/20 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10"
                                >
                                    Back to home
                                </Link>
                            </div>
                        </div>
                    ) : (
                        <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4 xl:grid-cols-5">
                            {visible.map((event) => (
                                <EventGridCard
                                    key={event.id}
                                    event={event}
                                    isFavourite={favourites.has(event.uuid)}
                                    onToggleFavourite={handleToggleFavourite}
                                />
                            ))}
                        </div>
                    )}
                </div>
            </main>

            <Footer />
        </div>
    );
}

export default ViewAll;
