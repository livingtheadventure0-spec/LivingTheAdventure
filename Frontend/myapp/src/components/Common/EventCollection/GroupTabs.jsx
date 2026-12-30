import { useEffect, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import CategoryRoller from "../../Common/Roller/CategoryRoller";
import EventCard from "../EventCard/EventCard";
import { toPoster } from "../EventCard/eventCardData.js";

/**
 * The team's groups inside a page such as Treks: a button for each, and under them either
 * one row per group ("All") or every trip of the chosen one. The choice is in the address
 * (?group=near-pune), so it can be shared and the back button works.
 * `groups`: [{ group, events }], only those with a trip on this page.
 */
export default function GroupTabs({ groups, data, tab, cardById, favourites, onToggleFavourite }) {
    const [params] = useSearchParams();
    const chosen = groups.find(({ group }) => group.key === params.get("group"));
    const top = useRef(null);
    const bar = useRef(null);
    const before = useRef(chosen?.group.key);

    // On a phone the chosen button may be past the side of the screen: slide it into view.
    useEffect(() => {
        const button = bar.current.querySelector("[aria-current]");
        if (button) bar.current.scrollLeft = button.offsetLeft - (bar.current.clientWidth - button.offsetWidth) / 2;
    }, [chosen]);

    // Chosen from a row far down the page: go back up to the buttons.
    useEffect(() => {
        const now = chosen?.group.key;
        if (before.current === now) return;
        before.current = now;
        if (top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView({ block: "start", behavior: "instant" });
    }, [chosen]);

    const grouped = new Set(groups.flatMap(({ events }) => events.map((event) => event.id)));
    const rest = data.filter((event) => !grouped.has(event.id));
    const type = data[0].event_type;
    const row = { tab, type, cardById, favourites, onToggleFavourite };
    const buttons = [{ key: "", name: "All", count: data.length }, ...groups.map(({ group, events }) => ({ key: group.key, name: group.name, count: events.length }))];

    return (
        <div ref={top} className="scroll-mt-4">
            <nav ref={bar} aria-label="Groups of trips" className="scrollbar-hide relative mb-8 flex gap-2 overflow-x-auto px-4 py-1 sm:px-6 md:px-8">
                {buttons.map(({ key, name, count }) => {
                    const on = key === (chosen?.group.key || "");
                    return (
                        <Link key={key} to={key ? `?group=${key}` : "?"} aria-current={on ? "true" : undefined}
                            className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${on ? "border-white bg-white text-black" : "border-white/15 bg-white/[0.04] text-white hover:border-white/40 hover:bg-white/[0.08]"}`}>
                            {name}
                            <span className={`text-xs font-medium tabular-nums ${on ? "text-black/60" : "text-white/60"}`}>{count}</span>
                        </Link>
                    );
                })}
            </nav>

            {chosen ? (
                <div className="grid grid-cols-2 gap-x-4 gap-y-8 px-4 sm:grid-cols-3 sm:gap-x-5 sm:px-6 md:px-8 lg:grid-cols-4 xl:grid-cols-5">
                    {chosen.events.map((event) => (
                        <EventCard key={event.id} item={toPoster(event)} card={cardById.get(event.id)} size="fill" saveOnPhone
                            favourites={favourites} onToggleFavourite={onToggleFavourite} />
                    ))}
                </div>
            ) : (
                <div className="space-y-6 sm:space-y-10">
                    {groups.map(({ group, events }) => (
                        <CategoryRoller key={group.key} title={group.name} to={`?group=${group.key}`} items={events.map((event) => toPoster(event))} {...row} />
                    ))}
                    {rest.length > 0 && <CategoryRoller title={`More ${tab?.name || "trips"}`} to={tab?.viewAll} items={rest.map((event) => toPoster(event))} {...row} />}
                </div>
            )}
        </div>
    );
}
