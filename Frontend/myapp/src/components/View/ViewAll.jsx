import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import axios from "axios";
import { FaChevronRight, FaWater, FaParachuteBox, FaHiking, FaThLarge } from "react-icons/fa";
import { LuListFilter, LuChevronDown, LuMapPin, LuMountain, LuTag, LuCalendarCheck, LuSignalHigh, LuClock, LuIndianRupee } from "react-icons/lu";
import Filters, { FilterPills } from "../ui/filters.jsx";
import { apiUrl } from "../../api/config.js";
import EventCard from "../Common/EventCard/EventCard.jsx";
import { tabOfType, useTabs } from "../../tabs/tabs.js";
import { STATUS, displayTitle, fetchScheduleSummary, formatDuration, statusKey, toPoster } from "../Common/EventCard/eventCardData.js";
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

// Used when the server has no filters for the Adventure page (keeps Water / Land / Air working).
const FALLBACK_ADVENTURE_FILTERS = [{
    id: "activity",
    name: "Activity",
    match_pickup_city: false,
    options: ACTIVITY_GROUPS.filter((group) => group.words).map((group) => ({ id: group.key, label: group.label })),
}];

/** Filters made in the admin "Website filters" page. Failure just means no filters. */
async function fetchEventFilters(eventType) {
    const { data } = await axios.get(apiUrl("/event-filters"), { params: { event_type: eventType } });
    return Array.isArray(data?.filters) ? data.filters : [];
}

function matchesOption(card, group, option) {
    return card.tags.has(option.id) || (group.match_pickup_city && card.cities.has(String(option.label).trim().toLowerCase()));
}

/** Admin-made filter groups get an icon from their name. */
function groupIcon(name) {
    const text = String(name || "").toLowerCase();
    if (/area|city|region|location|place|pickup|district|state/.test(text)) return <LuMapPin />;
    if (/activit|sport|type|category/.test(text)) return <LuMountain />;
    return <LuTag />;
}

const DURATION_BANDS = [
    { value: "1", label: "1 day", test: (days) => days <= 1 },
    { value: "2-3", label: "2–3 days", test: (days) => days >= 2 && days <= 3 },
    { value: "4+", label: "4 days or more", test: (days) => days >= 4 },
];

const PRICE_BANDS = [
    { value: "under-2k", label: "Under ₹2,000", test: (price) => price < 2000 },
    { value: "2k-5k", label: "₹2,000 – ₹5,000", test: (price) => price >= 2000 && price < 5000 },
    { value: "5k-10k", label: "₹5,000 – ₹10,000", test: (price) => price >= 5000 && price < 10000 },
    { value: "10k+", label: "₹10,000 and above", test: (price) => price >= 10000 },
];

// Chosen filters live in the URL so a filtered page can be shared:
// ?f=status:open|soon,!difficulty:hard  ("!" means "is not").
function readFilters(params, state) {
    const filters = (params.get("f") || "").split(",").filter(Boolean).map((part) => {
        const exclude = part.startsWith("!");
        const body = exclude ? part.slice(1) : part;
        const cut = body.lastIndexOf(":");
        if (cut < 1) return null;
        const values = body.slice(cut + 1).split("|").filter(Boolean).map(decodeURIComponent);
        return values.length ? { key: body.slice(0, cut), values, exclude } : null;
    }).filter(Boolean);
    // Pages like /trek/upcoming start with that availability chosen.
    if (state && !filters.some((f) => f.key === "status")) filters.push({ key: "status", values: [statusKey(state)], exclude: false });
    return filters;
}

function writeFilters(filters) {
    return filters
        .filter((f) => f.values.length)
        .map((f) => `${f.exclude ? "!" : ""}${f.key}:${f.values.map(encodeURIComponent).join("|")}`)
        .join(",");
}

// Posters follow the direction chosen for the tab in the admin's Tab manager.
const GRID = {
    vertical: "grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4 xl:grid-cols-5",
    horizontal: "grid grid-cols-1 gap-x-4 gap-y-8 sm:grid-cols-2 sm:gap-x-5 lg:grid-cols-3",
};

function CardSkeleton({ shape }) {
    return (
        <div className="animate-pulse" aria-hidden="true">
            <div className={`rounded-2xl bg-white/[0.06] ${shape === "horizontal" ? "aspect-[5/3]" : "aspect-[2/3]"}`} />
            <div className="mt-3 h-4 w-4/5 rounded bg-white/[0.06]" />
            <div className="mt-2 h-3 w-3/5 rounded bg-white/[0.06]" />
            <div className="mt-3 flex gap-1.5">
                <div className="h-5 w-14 rounded bg-white/[0.06]" />
                <div className="h-5 w-16 rounded bg-white/[0.06]" />
            </div>
        </div>
    );
}

/** `tab`: set for a tab added in the admin (see tabs/TabPage.jsx). */
function ViewAll({ event_type, state, tab }) {
    const [events, setEvents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [favourites, setFavourites] = useState(new Set());
    const [schedules, setSchedules] = useState(new Map());
    const [filterGroups, setFilterGroups] = useState([]);
    const [searchParams, setSearchParams] = useSearchParams();
    const [filters, setFilters] = useState(() => readFilters(searchParams, state));
    const [panelOpen, setPanelOpen] = useState(false);

    const { user } = useAuth();
    const { tabs, status: tabsStatus } = useTabs();
    const shape = (tab || tabOfType(event_type, tabs))?.poster_shape === "horizontal" ? "horizontal" : "vertical";
    const pageTitle = tab?.name || PAGE_TITLES[event_type] || "All Events";

    // A new page type starts from its own URL.
    useEffect(() => {
        setFilters(readFilters(new URLSearchParams(window.location.search), state));
    }, [state, event_type]);

    useEffect(() => {
        const value = writeFilters(filters);
        setSearchParams((params) => {
            if ((params.get("f") || "") === value) return params;
            const out = new URLSearchParams(params);
            if (value) out.set("f", value);
            else out.delete("f");
            return out;
        }, { replace: true });
    }, [filters, setSearchParams]);

    useEffect(() => {
        let mounted = true;
        setLoading(true);

        const load = async () => {
            try {
                setError(null);
                // Load every event of this type; the status tabs filter on the page.
                const [data, scheduleSummary, groups] = await Promise.all([
                    fetchEventsByType(event_type),
                    // Prices, dates and filters are a bonus: the page still works if they fail.
                    fetchScheduleSummary().catch(() => new Map()),
                    fetchEventFilters(event_type).catch(() => []),
                ]);

                let favIds = [];
                if (user) {
                    const token = await user.getIdToken();
                    favIds = await fetchFavourites(token);
                }

                if (!mounted) return;
                setEvents(data);
                setSchedules(scheduleSummary);
                setFilterGroups(groups.length || event_type !== "adventure" ? groups : FALLBACK_ADVENTURE_FILTERS);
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
            const chosen = [...(raw.filter_tags || []), ...(raw.activity_types || []).map((item) => String(item || "").toLowerCase())];
            // Older adventure events with nothing ticked are sorted into Water / Land / Air by their text.
            if (!chosen.length && event_type === "adventure") chosen.push(...activityGroups([], `${event.category || ""} ${event.title}`));
            return {
                price: plan.price ?? null,
                next: plan.next ?? null,
                days: (Number(event.durationDays) || 0) + (Number(event.durationNights) || 0) / 10,
                dayCount: Number(event.durationDays) || 0,
                tags: new Set(chosen),
                cities: plan.cities || new Set(),
                id: event.id,
                uuid: event.event_uuid ?? event.id,
                title: displayTitle(event.title),
                poster: toPoster(raw, shape),
                location: String(event.location || "").trim().replace(/\.$/, ""),
                duration: formatDuration(event.durationDays, event.durationNights),
                difficulty: String(event.difficulty || raw.trek_difficulty_level || raw.peak_difficulty_level || "").trim(),
                status: statusKey(raw.state),
            };
        })
        .sort((a, b) => STATUS[a.status].rank - STATUS[b.status].rank
            || (a.next?.getTime() ?? Infinity) - (b.next?.getTime() ?? Infinity)), [events, schedules, event_type, shape]);


    // Everything a visitor can filter by. Each one knows how to test a card.
    const allViews = useMemo(() => {
        const difficulties = [...new Set(cards.map((card) => card.difficulty).filter(Boolean))].sort();
        return [
            ...filterGroups.map((group) => ({
                key: `g-${group.id}`,
                label: group.name,
                icon: groupIcon(group.name),
                options: group.options.map((option) => ({ value: option.id, label: option.label })),
                test: (card, value) => {
                    const option = group.options.find((o) => o.id === value);
                    return Boolean(option && matchesOption(card, group, option));
                },
            })),
            {
                key: "status",
                label: "Availability",
                icon: <LuCalendarCheck />,
                options: Object.entries(STATUS)
                    .sort(([, a], [, b]) => a.rank - b.rank)
                    .map(([key, info]) => ({ value: key, label: info.label, icon: <span className={`block size-2 rounded-full ${info.dot}`} /> })),
                test: (card, value) => card.status === value,
            },
            {
                key: "difficulty",
                label: "Difficulty",
                icon: <LuSignalHigh />,
                options: difficulties.map((value) => ({ value: value.toLowerCase(), label: value })),
                test: (card, value) => card.difficulty.toLowerCase() === value,
            },
            {
                key: "duration",
                label: "Duration",
                icon: <LuClock />,
                options: DURATION_BANDS.map(({ value, label }) => ({ value, label })),
                test: (card, value) => card.dayCount > 0 && Boolean(DURATION_BANDS.find((b) => b.value === value)?.test(card.dayCount)),
            },
            {
                key: "price",
                label: "Price",
                icon: <LuIndianRupee />,
                options: PRICE_BANDS.map(({ value, label }) => ({ value, label })),
                test: (card, value) => card.price != null && Boolean(PRICE_BANDS.find((b) => b.value === value)?.test(Number(card.price))),
            },
        ];
    }, [cards, filterGroups]);

    const passes = (card, f) => {
        const view = allViews.find((v) => v.key === f.key);
        if (!view || !f.values.length) return true;
        const hit = f.values.some((value) => view.test(card, value));
        return f.exclude ? !hit : hit;
    };

    const visible = cards.filter((card) => filters.every((f) => passes(card, f)));

    // Each option shows how many events it would leave, given the other filters.
    const views = allViews.map((view) => {
        const pool = cards.filter((card) => filters.every((f) => f.key === view.key || passes(card, f)));
        const chosen = filters.find((f) => f.key === view.key)?.values || [];
        const options = view.options
            .map((option) => ({ ...option, count: pool.filter((card) => view.test(card, option.value)).length }))
            .filter((option) => option.count > 0 || chosen.includes(option.value));
        return { ...view, options };
    }).filter((view) => view.options.length > 0);

    const activeFilters = filters.filter((f) => f.values.length).length;
    const clearFilters = () => setFilters([]);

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
                    {/* Filter bar: chosen filters as chips, then rows of choices. */}
                    {!loading && !error && cards.length > 0 && (
                        <section aria-label="Filters" className={`mb-8 ${panelOpen ? "space-y-3" : ""}`}>
                            <div className="flex min-h-9 flex-wrap items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setPanelOpen((open) => !open)}
                                    aria-expanded={panelOpen}
                                    aria-controls="filter-panel"
                                    className={`inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-[13px] font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${panelOpen ? "border-white bg-white text-black" : "border-white/[0.12] bg-white/[0.04] text-white hover:border-white/30 hover:bg-white/[0.08]"}`}
                                >
                                    <LuListFilter aria-hidden="true" className="text-[15px]" />
                                    Filters
                                    {activeFilters > 0 && (
                                        <span className={`flex h-5 min-w-[1.25rem] items-center justify-center rounded-full px-1.5 text-[11px] tabular-nums ${panelOpen ? "bg-black text-white" : "bg-white text-black"}`}>{activeFilters}</span>
                                    )}
                                    <LuChevronDown aria-hidden="true" className={`text-[14px] transition-transform duration-300 ${panelOpen ? "rotate-180" : ""}`} />
                                </button>
                                <Filters views={views} filters={filters} setFilters={setFilters} />
                                {activeFilters > 0 && (
                                    <button type="button" onClick={clearFilters} className="rounded-full px-3 py-1.5 text-xs font-medium text-gray-300 transition-colors hover:bg-white/[0.06] hover:text-white">
                                        Clear all
                                    </button>
                                )}
                                <p className="ml-auto text-xs text-gray-500" aria-live="polite">
                                    Showing <span className="font-semibold text-gray-200">{visible.length}</span> of {cards.length}
                                </p>
                            </div>
                            {/* Pill rows slide open under the Filters button. */}
                            <div id="filter-panel" className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${panelOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`} inert={!panelOpen}>
                                <div className="overflow-hidden">
                                    <FilterPills views={views} filters={filters} setFilters={setFilters} />
                                </div>
                            </div>
                        </section>
                    )}

                    {loading || tabsStatus === "loading" ? (
                        <div className={`${GRID[shape]} pt-14`}>
                            {Array.from({ length: 10 }, (_, index) => <CardSkeleton key={index} shape={shape} />)}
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
                        <div className={GRID[shape]}>
                            {visible.map((event) => (
                                <EventCard
                                    key={event.id}
                                    item={event.poster}
                                    card={event}
                                    shape={shape}
                                    size="fill"
                                    saveOnPhone
                                    favourites={favourites}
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
