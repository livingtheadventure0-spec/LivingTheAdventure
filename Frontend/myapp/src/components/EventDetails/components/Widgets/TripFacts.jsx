import { useId, useState } from "react";
import { formatDuration } from "../../../Common/EventCard/eventCardData.js";
import StarCard from "./StarCard.jsx";

const BUILT_IN = ["adventure", "trek", "trip", "peak"];

function duration(event) {
    const days = Number(event.duration_days) || 0;
    const nights = Number(event.duration_nights) || 0;
    if (!BUILT_IN.includes(event.event_type?.toLowerCase())) return formatDuration(days, nights);
    return [days && `${days} day${days === 1 ? "" : "s"}`, nights && `${nights} night${nights === 1 ? "" : "s"}`].filter(Boolean).join(" • ");
}

/** [name, value] for what the team filled in; blank ones are left out. */
function factsOf(event) {
    const type = event.event_type?.toLowerCase();
    const difficulty = { trek: event.trek_difficulty_level, peak: event.peak_difficulty_level, trip: "" };
    return [
        ["Location", event.location],
        ["Category", type === "adventure" && event.adventure_activity_category],
        ["Duration", duration(event)],
        ["Fitness", event.fitness_requirement],
        ["Age", event.age_requirement && `${event.age_requirement}+`],
        ["Difficulty", type in difficulty ? difficulty[type] : event.adventure_difficulty_level],
        ["Group Type", type === "peak" && event.peak_group_type],
    ]
        .map(([title, value]) => [title, String(value || "").replace(/\s+/g, " ").trim()])
        .filter(([, value]) => value);
}

/** One line of the phone list; a long text opens in place. */
function FactRow({ title, value }) {
    const [open, setOpen] = useState(false);
    const textId = useId();
    const isLong = value.length > 90;

    return (
        <div className={`px-4 py-3 ${isLong ? "" : "flex items-baseline justify-between gap-6"}`}>
            <dt className="shrink-0 text-sm text-neutral-400">{title}</dt>
            <dd className={`min-w-0 text-[15px] leading-6 text-white [overflow-wrap:anywhere] ${isLong ? "mt-1" : "text-right font-medium"}`}>
                <span id={textId} className={isLong && !open ? "line-clamp-2" : "block"}>{value}</span>
                {isLong && (
                    <button
                        type="button"
                        onClick={() => setOpen((shown) => !shown)}
                        aria-expanded={open}
                        aria-controls={textId}
                        className="-mb-2 -ml-2 inline-flex min-h-11 items-center rounded-md px-2 text-sm font-semibold text-white underline decoration-white/40 underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    >
                        {open ? "Show less" : "Show more"}
                    </button>
                )}
            </dd>
        </div>
    );
}

const COLUMNS = { 1: "lg:grid-cols-1", 2: "lg:grid-cols-2", 4: "lg:grid-cols-4" };

/** Location, duration, age…: one small list on phones, cards on bigger screens. */
export default function TripFacts({ event }) {
    const facts = factsOf(event);
    if (!facts.length) return null;

    return (
        <>
            <dl className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-neutral-900/70 sm:hidden">
                {facts.map(([title, value]) => <FactRow key={title} title={title} value={value} />)}
            </dl>
            <div className={`hidden items-start gap-5 sm:grid sm:grid-cols-2 lg:gap-6 ${COLUMNS[facts.length] || "lg:grid-cols-3"}`}>
                {facts.map(([title, value]) => <StarCard key={title} title={title} value={value} />)}
            </div>
        </>
    );
}
