import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import axios from "axios";
import { FaChevronRight, FaWater, FaParachuteBox, FaHiking, FaThLarge, FaSlidersH, FaChevronDown, FaTimes } from "react-icons/fa";
import { apiUrl } from "../../api/config.js";
import EventGridCard from "../Common/EventCard/EventGridCard.jsx";
import { STATUS, displayTitle, fetchScheduleSummary, formatDuration, statusKey } from "../Common/EventCard/eventCardData.js";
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

/** One labelled row of filter pills inside the filter panel. */
function FilterRow({ label, items, current, onPick }) {
    return (
        <div className="flex flex-col gap-2.5 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-5 sm:px-5">
            <p className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-500 sm:w-32 sm:whitespace-nowrap">{label}</p>
            <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
                <div className="flex w-max gap-1.5 sm:w-auto sm:flex-wrap" role="radiogroup" aria-label={label}>
                    {items.map((item) => {
                        const active = current === item.id;
                        return (
                            <button
                                key={item.id}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                onClick={() => onPick(item)}
                                className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-full px-3.5 text-[13px] font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${active ? "bg-white text-black shadow-[0_4px_18px_-6px_rgba(255,255,255,0.4)]" : "bg-white/[0.04] text-gray-300 hover:bg-white/[0.09] hover:text-white"}`}
                            >
                                {item.label}
                                <span className={`min-w-[1.25rem] rounded-full px-1.5 text-center text-[11px] leading-5 tabular-nums ${active ? "bg-black/10 text-black/70" : "bg-white/[0.06] text-gray-500"}`}>{item.count}</span>
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>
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
    const [filterGroups, setFilterGroups] = useState([]);
    const [panelOpen, setPanelOpen] = useState(false);
    const [searchParams, setSearchParams] = useSearchParams();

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
                tags: new Set(chosen),
                cities: plan.cities || new Set(),
                id: event.id,
                uuid: event.event_uuid ?? event.id,
                title: displayTitle(event.title),
                // Cards are tall: use the vertical poster, falling back to the cover.
                image: raw.poster_vertical_3_url || event.imageUrl || raw.poster_horizontal_1_url,
                fallbackImage: event.imageUrl || raw.poster_horizontal_1_url || "",
                location: String(event.location || "").trim().replace(/\.$/, ""),
                duration: formatDuration(event.durationDays, event.durationNights),
                difficulty: String(event.difficulty || raw.trek_difficulty_level || raw.peak_difficulty_level || "").trim(),
                status: statusKey(raw.state),
            };
        })
        .sort((a, b) => STATUS[a.status].rank - STATUS[b.status].rank
            || (a.next?.getTime() ?? Infinity) - (b.next?.getTime() ?? Infinity)), [events, schedules, event_type]);


    // Chosen sub-filters live in the URL (?f=id,id) so a filtered page can be shared.
    const picked = useMemo(() => {
        const ids = new Set((searchParams.get("f") || "").split(",").filter(Boolean));
        const map = {};
        filterGroups.forEach((group) => {
            const option = group.options.find((o) => ids.has(o.id));
            if (option) map[group.id] = option;
        });
        return map;
    }, [searchParams, filterGroups]);

    const pick = (groupId, option) => {
        const next = { ...picked };
        if (option) next[groupId] = option;
        else delete next[groupId];
        const ids = Object.values(next).map((o) => o.id);
        setSearchParams((params) => {
            const out = new URLSearchParams(params);
            if (ids.length) out.set("f", ids.join(","));
            else out.delete("f");
            return out;
        }, { replace: true });
    };

    const matchesPicked = (card, skipGroupId) => filterGroups.every((group) => {
        if (group.id === skipGroupId || !picked[group.id]) return true;
        return matchesOption(card, group, picked[group.id]);
    });

    // Filters first (all must match); status tabs count what is left.
    const refined = cards.filter((card) => matchesPicked(card));

    // Each filter row counts events that fit the other rows' choices.
    const shownGroups = filterGroups.map((group) => {
        const pool = cards.filter((card) => matchesPicked(card, group.id));
        const options = group.options
            .map((option) => ({ ...option, count: pool.filter((card) => matchesOption(card, group, option)).length }))
            .filter((option) => option.count > 0 || picked[group.id]?.id === option.id);
        return { ...group, total: pool.length, options };
    }).filter((group) => group.options.length > 0);

    const counts = useMemo(() => refined.reduce((acc, card) => {
        acc[card.status] = (acc[card.status] || 0) + 1;
        return acc;
    }, { all: refined.length }), [refined]);

    const visible = filter === "all" ? refined : refined.filter((card) => card.status === filter);

    const activeFilters = Object.keys(picked).length + (filter !== "all" ? 1 : 0);
    const clearFilters = () => {
        setSearchParams((params) => {
            const out = new URLSearchParams(params);
            out.delete("f");
            return out;
        }, { replace: true });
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
                    {/* Filters: all of them sit in one panel behind the Filters button. */}
                    {!loading && !error && cards.length > 0 && (() => {
                        const rows = shownGroups;
                        const statusItems = FILTERS.filter((item) => item.key === "all" || counts[item.key]);
                        // Filters chosen in the panel, shown as removable chips while it is closed.
                        const chosen = [
                            ...rows.filter((group) => picked[group.id]).map((group) => ({
                                key: group.id,
                                label: picked[group.id].label,
                                remove: () => pick(group.id, null),
                            })),
                            ...(filter !== "all" ? [{ key: "status", label: FILTERS.find((item) => item.key === filter)?.label, remove: () => setFilter("all") }] : []),
                        ];
                        return (
                            <section aria-label="Filters" className="mb-8">
                                {/* Toolbar: Filters button (opens the panel), chosen filters, result count */}
                                <div className="flex flex-wrap items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setPanelOpen((open) => !open)}
                                        aria-expanded={panelOpen}
                                        aria-controls="filter-panel"
                                        className={`inline-flex h-10 items-center gap-2.5 rounded-full border px-4 text-sm font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${panelOpen ? "border-white bg-white text-black" : "border-white/[0.12] bg-white/[0.04] text-white hover:border-white/30 hover:bg-white/[0.08]"}`}
                                    >
                                        <FaSlidersH aria-hidden="true" className="text-[13px]" />
                                        Filters
                                        {chosen.length > 0 && (
                                            <span className={`flex h-5 min-w-[1.25rem] items-center justify-center rounded-full px-1.5 text-[11px] tabular-nums ${panelOpen ? "bg-black text-white" : "bg-white text-black"}`}>{chosen.length}</span>
                                        )}
                                        <FaChevronDown aria-hidden="true" className={`text-[10px] transition-transform duration-300 ${panelOpen ? "rotate-180" : ""}`} />
                                    </button>

                                    {!panelOpen && chosen.map((chip) => (
                                        <button
                                            key={chip.key}
                                            type="button"
                                            onClick={chip.remove}
                                            aria-label={`Remove filter ${chip.label}`}
                                            className="inline-flex h-10 items-center gap-2 rounded-full bg-white/[0.06] pl-4 pr-3 text-[13px] font-medium text-gray-200 transition-colors hover:bg-white/[0.1] hover:text-white"
                                        >
                                            {chip.label}
                                            <FaTimes aria-hidden="true" className="text-[10px] text-gray-500" />
                                        </button>
                                    ))}

                                    <p className="ml-auto text-xs text-gray-500" aria-live="polite">
                                        Showing <span className="font-semibold text-gray-200">{visible.length}</span> of {cards.length}
                                    </p>
                                    {activeFilters > 0 && (
                                        <button type="button" onClick={clearFilters} className="rounded-full px-3 py-1.5 text-xs font-medium text-gray-300 transition-colors hover:bg-white/[0.06] hover:text-white">
                                            Clear all
                                        </button>
                                    )}
                                </div>

                                {/* Panel slides open below the toolbar */}
                                <div id="filter-panel" className={`grid transition-[grid-template-rows,opacity,margin] duration-300 ease-out ${panelOpen ? "mt-3 grid-rows-[1fr] opacity-100" : "mt-0 grid-rows-[0fr] opacity-0"}`} inert={!panelOpen}>
                                    <div className="overflow-hidden">
                                        <div className="divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02]">
                                            {rows.map((group) => (
                                                <FilterRow
                                                    key={group.id}
                                                    label={group.name}
                                                    items={[{ id: "all", label: "All", count: group.total }, ...group.options]}
                                                    current={picked[group.id]?.id || "all"}
                                                    onPick={(item) => pick(group.id, item.id === "all" ? null : item)}
                                                />
                                            ))}
                                            <FilterRow
                                                label="Availability"
                                                items={statusItems.map((item) => ({ id: item.key, label: item.label, count: counts[item.key] || 0 }))}
                                                current={filter}
                                                onPick={(item) => setFilter(item.id)}
                                            />
                                        </div>
                                    </div>
                                </div>
                            </section>
                        );
                    })()}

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
