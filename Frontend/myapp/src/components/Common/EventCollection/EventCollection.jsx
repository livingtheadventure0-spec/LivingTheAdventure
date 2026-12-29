import { useEffect, useMemo, useState } from "react";
import CategoryRoller from "../../Common/Roller/CategoryRoller";
import Spinner from "../../Spinner/Spinner";
import { fetchScheduleSummary, peekScheduleSummary, toCardEvent, toPoster } from "../EventCard/eventCardData.js";
import { groupEvents } from "../../../tabs/groups.js";
import { homeRows, isShown, tabOfType } from "../../../tabs/tabs.js";
import GroupTabs from "./GroupTabs.jsx";

const bySoonest = (a, b) => (a.next?.getTime() ?? Infinity) - (b.next?.getTime() ?? Infinity);

/** One row per state (Upcoming, Launched Now!…). */
function stateRows(events, tab, cardById) {
    const byState = new Map();
    for (const item of events) {
        const state = item.state || "Upcoming";
        if (!byState.has(state)) byState.set(state, []);
        byState.get(state).push(item);
    }
    return [...byState].map(([state, items]) => ({
        id: state,
        title: state,
        tab,
        type: items[0].event_type,
        items: [...items]
            .sort((a, b) => bySoonest(cardById.get(a.id), cardById.get(b.id)))
            .map((item) => toPoster(item)),
    }));
}

/**
 * Rows of events. Home page: one row of posters per tab, with the team's own groups
 * (Near Pune, Sahyadri…) above or below them. Other pages: those groups as buttons and
 * rows, or one row per state when the page has no groups. A tab's or group's wide posters
 * are only for the home page; other pages always show tall ones.
 * `tab`: the added tab this page belongs to; `tabs`: every tab, for the home page.
 */
const EventCollection = ({ heroType, tab, tabs, groups = [], data = [], favourites, onToggleFavourite }) => {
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

    // The groups for this page that have a trip on it.
    const shownGroups = useMemo(() => {
        const events = data.filter((event) => isShown(event, tabs));
        return groups
            .filter((group) => (isHome ? group.show_on_home : group.show_on_pages))
            .map((group) => ({ group, events: groupEvents(group, events, (event) => cardById.get(event.id)?.next) }))
            .filter((item) => item.events.length);
    }, [groups, data, tabs, isHome, cardById]);

    const rows = useMemo(() => {
        if (!isHome) return stateRows(data, tab || tabOfType(data[0]?.event_type, tabs || undefined), cardById);
        const own = (place) => shownGroups.filter(({ group }) => group.home_place === place).map(({ group, events }) => ({
            id: `group:${group.key}`, title: group.name, tab: group, items: events.map((item) => toPoster(item, group.poster_shape)),
        }));
        return [
            ...own("top"),
            ...homeRows(data, tabs).map((row) => ({ ...row, items: row.events.map((item) => toPoster(item, row.tab?.poster_shape)) })),
            ...own("bottom"),
        ];
    }, [data, tab, tabs, isHome, cardById, shownGroups]);

    if (!data.length) return null;

    // Which trips have a date decides the rows, so wait for the dates instead of moving the page later.
    if (!scheduleSummary && groups.some((group) => group.kind === "dates" && (isHome ? group.show_on_home : group.show_on_pages))) {
        return <div className="min-h-screen pt-20"><Spinner /></div>;
    }

    const shared = { cardById, favourites, onToggleFavourite };

    return (
        <main className="max-w-screen-2xl mx-auto py-8">
            {!isHome && shownGroups.length > 0 ? (
                <GroupTabs groups={shownGroups} data={data} tab={tab || tabOfType(heroType, tabs || undefined)} {...shared} />
            ) : (
                <div className="space-y-12">
                    {rows.map((row) => (
                        <CategoryRoller key={row.id} title={row.title} tab={row.tab} type={row.type} items={row.items} {...shared} />
                    ))}
                </div>
            )}
        </main>
    );
};

export default EventCollection;
