import { useEffect, useMemo, useState } from "react";
import CategoryRoller from "../../Common/Roller/CategoryRoller";
import { fetchScheduleSummary, peekScheduleSummary, toCardEvent, toPoster } from "../EventCard/eventCardData.js";
import { homeRows, tabOfType } from "../../../tabs/tabs.js";

const bySoonest = (a, b) => (a.next?.getTime() ?? Infinity) - (b.next?.getTime() ?? Infinity);

/**
 * Rows of events. Home page: one row of posters per tab. Other pages: one row per
 * state (Upcoming, Launched Now!…). A tab's wide posters are only for its home page row;
 * other pages always show tall ones.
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

    // Status, place, price and next date, shown on the posters.
    const cardById = useMemo(
        () => new Map(data.map((item) => [item.id, toCardEvent(item, scheduleSummary)])),
        [data, scheduleSummary],
    );

    const rows = useMemo(() => {
        if (isHome) {
            return homeRows(data, tabs).map((row) => ({ ...row, items: row.events.map((item) => toPoster(item, row.tab?.poster_shape)) }));
        }
        const ownTab = tab || tabOfType(data[0]?.event_type, tabs || undefined);
        const byState = new Map();
        for (const item of data) {
            const state = item.state || "Upcoming";
            if (!byState.has(state)) byState.set(state, []);
            byState.get(state).push(item);
        }
        return [...byState].map(([state, items]) => ({
            id: state,
            title: state,
            tab: ownTab,
            type: items[0].event_type,
            items: [...items]
                .sort((a, b) => bySoonest(cardById.get(a.id), cardById.get(b.id)))
                .map((item) => toPoster(item)),
        }));
    }, [data, tab, tabs, isHome, cardById]);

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
