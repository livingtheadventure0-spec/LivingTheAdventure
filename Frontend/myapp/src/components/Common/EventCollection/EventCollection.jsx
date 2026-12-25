import { useEffect, useMemo, useState } from "react";
import CategoryRoller from "../../Common/Roller/CategoryRoller";
import { fetchScheduleSummary, peekScheduleSummary, toCardEvent } from "../EventCard/eventCardData.js";
import { preferWebp } from "../webp.js";
import { homeRows } from "../../../tabs/tabs.js";

const bySoonest = (a, b) => (a.next?.getTime() ?? Infinity) - (b.next?.getTime() ?? Infinity);

/** A poster on the home page. */
const toPoster = (item, tab) => {
    const photo = (field) => preferWebp(item[field], item.webp_urls?.[field]);
    const wide = tab && !tab.builtin && tab.poster_shape === "horizontal" && item.poster_horizontal_1_url;
    return {
        id: item.id,
        event_uuid: item.event_id,
        name: item.title,
        imageUrl: photo(wide ? "poster_horizontal_1_url" : "cover_image_url"),
        // Tall cards show the vertical poster; the cover is the fallback.
        posterUrl: photo("poster_vertical_3_url"),
        description: item.short_description,
    };
};

/**
 * Rows of events. Home page: one row of posters per tab. Other pages: one row per
 * state (Upcoming, Launched Now!…) with the same cards as "View all".
 * `tab`: the added tab this page belongs to; `tabs`: every tab, for the home page.
 */
const EventCollection = ({ heroType, tab, tabs, data = [], favourites, onToggleFavourite }) => {
    const isHome = heroType === "home";
    const [scheduleSummary, setScheduleSummary] = useState(() => peekScheduleSummary() || null);

    useEffect(() => {
        let mounted = true;
        fetchScheduleSummary()
            .then((summary) => { if (mounted) setScheduleSummary(summary); })
            .catch(() => { if (mounted) setScheduleSummary(new Map()); });
        return () => { mounted = false; };
    }, []);

    const rows = useMemo(() => {
        if (isHome) {
            return homeRows(data, tabs).map((row) => ({ ...row, items: row.events.map((item) => toPoster(item, row.tab)) }));
        }
        const wide = tab?.poster_shape === "horizontal";
        const byState = new Map();
        for (const item of data) {
            const state = item.state || "Upcoming";
            if (!byState.has(state)) byState.set(state, []);
            byState.get(state).push(item);
        }
        return [...byState].map(([state, items]) => ({
            id: state,
            title: state,
            tab,
            type: items[0].event_type,
            items,
            cards: items.map((item) => toCardEvent(item, scheduleSummary, wide)).sort(bySoonest),
        }));
    }, [data, tab, tabs, isHome, scheduleSummary]);

    // Card details (status, place, price, next date) for the home page posters.
    const cardById = useMemo(
        () => new Map(isHome ? data.map((item) => [item.id, toCardEvent(item, scheduleSummary)]) : []),
        [data, isHome, scheduleSummary],
    );

    if (!data.length) return null;

    return (
        <main className="max-w-screen-2xl mx-auto py-8">
            <div className="space-y-12">
                {rows.map((row) => (
                    <CategoryRoller
                        key={row.id}
                        title={row.title}
                        tab={row.tab}
                        type={row.type}
                        items={row.items}
                        cards={row.cards}
                        cardById={cardById}
                        favourites={favourites}
                        onToggleFavourite={onToggleFavourite}
                    />
                ))}
            </div>
        </main>
    );
};

export default EventCollection;
