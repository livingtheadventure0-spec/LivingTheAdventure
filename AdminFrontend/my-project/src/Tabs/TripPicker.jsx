import { useState } from "react";
import { Check, Search } from "lucide-react";
import { counted } from "./tabOptions";

const TYPES = { trip: "Tour", trek: "Trek", adventure: "Adventure", peak: "Peak", peek: "Peak" };
const typeOf = (event) => {
    const type = String(event.event_type || "").toLowerCase();
    return TYPES[type] || type.replace(/[-_]+/g, " ");
};

/** The list of trips to tick, with a search by name, place or type. */
export default function TripPicker({ events, picked, onChange }) {
    const [search, setSearch] = useState("");
    const [onlyTicked, setOnlyTicked] = useState(false);
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const shown = events.filter((event) => {
        const text = `${event.title} ${event.location} ${typeOf(event)}`.toLowerCase();
        return words.every((word) => text.includes(word)) && (!onlyTicked || picked.includes(event.id));
    });
    const allOn = shown.length > 0 && shown.every((event) => picked.includes(event.id));
    const toggle = (id) => onChange(picked.includes(id) ? picked.filter((item) => item !== id) : [...picked, id]);
    const toggleShown = () => {
        const ids = shown.map((event) => event.id);
        onChange(allOn ? picked.filter((id) => !ids.includes(id)) : [...new Set([...picked, ...ids])]);
    };

    return (
        <div className="overflow-hidden rounded-xl border border-[#E3E8F0]">
            <label className="flex items-center gap-2 border-b border-[#E3E8F0] px-3">
                <Search size={16} className="shrink-0 text-[#5B6475]" aria-hidden="true" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
                    placeholder="Search a name or place, e.g. Pune" aria-label="Search trips" className="w-full bg-transparent py-2.5 text-[#0F172A] outline-none placeholder:text-[#5B6475]/60" />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E8F0] bg-[#F8FAFD] px-3 py-2 text-xs">
                <span aria-live="polite" className="font-medium text-[#0F172A]">{counted(picked.length, "trip")} ticked</span>
                <span className="flex gap-4">
                    <button type="button" aria-pressed={onlyTicked} onClick={() => setOnlyTicked(!onlyTicked)} className="font-medium text-[#1E4FB4] hover:underline">{onlyTicked ? "Show all" : "Show only ticked"}</button>
                    {shown.length > 0 && <button type="button" onClick={toggleShown} className="font-medium text-[#1E4FB4] hover:underline">{allOn ? "Untick" : "Tick"} these {shown.length}</button>}
                </span>
            </div>
            <ul className="max-h-64 overflow-y-auto">
                {shown.map((event) => {
                    const on = picked.includes(event.id);
                    return (
                        <li key={event.id}>
                            <button type="button" role="checkbox" aria-checked={on} onClick={() => toggle(event.id)} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-[#F8FAFD]">
                                <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${on ? "border-[#1E4FB4] bg-[#1E4FB4] text-white" : "border-[#CBD5E1] bg-white"}`}>{on && <Check size={14} />}</span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm text-[#0F172A]">{event.title}</span>
                                    {event.location && <span className="block truncate text-xs text-[#5B6475]">{event.location}</span>}
                                </span>
                                <span className="shrink-0 text-xs capitalize text-[#5B6475]">{event.live ? typeOf(event) : "Draft"}</span>
                            </button>
                        </li>
                    );
                })}
                {!shown.length && <li className="px-3 py-6 text-center text-sm text-[#5B6475]">No trips found.</li>}
            </ul>
        </div>
    );
}
