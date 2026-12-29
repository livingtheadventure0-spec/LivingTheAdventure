import { useState } from "react";
import { Check, Search } from "lucide-react";
import API from "../api";
import { Dialog } from "../components/AdminDialog";
import { errorText } from "../components/adminUi";
import { Part, PosterDrawing, Switch } from "./tabParts";
import { SHAPES, SIZES, chosen, counted, inputClass } from "./tabOptions";

const NEW = { name: "", kind: "picked", event_ids: [], show_on_home: true, home_place: "top", show_on_pages: true, poster_shape: "vertical", poster_size: "medium", visible: true };
const KINDS = [
    ["picked", "I tick the trips", "For places and ideas: Near Pune, Sahyadri, Family trips."],
    ["dates", "Trips with a date", "Fills itself. A trip joins when it has an open date and leaves after its last one."],
];
const PLACES = [["top", "At the top"], ["bottom", "At the bottom"]];
const TYPES = { trip: "Tour", trek: "Trek", adventure: "Adventure", peak: "Peak", peek: "Peak" };
const typeOf = (event) => {
    const type = String(event.event_type || "").toLowerCase();
    return TYPES[type] || type.replace(/[-_]+/g, " ");
};

/** The list of trips to tick, with a search by name, place or type. */
function TripPicker({ events, picked, onChange }) {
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

function Choices({ label, options, value, onChange }) {
    return (
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
            {options.map(([key, text]) => (
                <button key={key} type="button" role="radio" aria-checked={value === key} onClick={() => onChange(key)}
                    className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors ${chosen(value === key)}`}>{text}</button>
            ))}
        </div>
    );
}

/** Add a group of trips, or change one. */
export default function GroupDialog({ group, events, onClose, onSaved }) {
    const [form, setForm] = useState(() => (group ? Object.fromEntries(Object.keys(NEW).map((key) => [key, group[key]])) : NEW));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const set = (key) => (value) => setForm((now) => ({ ...now, [key]: value }));

    const save = async (event) => {
        event.preventDefault();
        if (form.name.trim().length < 2) { setError("Give the group a name, e.g. Near Pune."); return; }
        if (form.visible && !form.show_on_home && !form.show_on_pages && !Object.values(group?.pages || {}).some((place) => place >= 0)) { setError("Choose where to show it: the home page, inside the pages, or both."); return; }
        setSaving(true);
        setError("");
        try {
            const { data } = group ? await API.put(`/groups/${group.id}`, form) : await API.post("/groups", form);
            onSaved(data);
        } catch (err) {
            setError(errorText(err, "Couldn't save. Please try again."));
            setSaving(false);
        }
    };

    return (
        <Dialog title={group ? `Edit ${group.name}` : "Add a group"} onClose={onClose} wide>
            <form onSubmit={save} className="space-y-5">
                <Part title="Group name" hint="Visitors see this name.">
                    <input value={form.name} onChange={(e) => set("name")(e.target.value)} placeholder="Near Pune" maxLength={30} aria-label="Group name" autoFocus={!group} className={inputClass} />
                </Part>

                <Part title="Which trips">
                    <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Which trips">
                        {KINDS.map(([kind, label, hint]) => (
                            <button key={kind} type="button" role="radio" aria-checked={form.kind === kind} onClick={() => set("kind")(kind)}
                                className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors ${chosen(form.kind === kind)}`}>
                                <span className="block text-sm font-semibold">{label}</span>
                                <span className="mt-0.5 block text-xs leading-5 text-[#5B6475]">{hint}</span>
                            </button>
                        ))}
                    </div>
                </Part>
                {form.kind === "picked" && <TripPicker events={events} picked={form.event_ids} onChange={set("event_ids")} />}

                <div className="grid gap-2 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                        <Switch checked={form.visible} onChange={set("visible")} label="Show on the website" hint={form.visible ? "Visitors can see this group." : "Hidden from visitors."} />
                    </div>
                    {form.visible && <Switch checked={form.show_on_home} onChange={set("show_on_home")} label="Row on the home page" hint="Shows its posters there." />}
                    {form.visible && <Switch checked={form.show_on_pages} onChange={set("show_on_pages")} label="Inside the pages" hint="On each page that has a trip of this group." />}
                </div>

                {form.visible && form.show_on_home && (
                    <>
                        <Part title="Place on the home page" hint="You can also drag it to any place in the picture of the page.">
                            <Choices label="Place on the home page" options={PLACES.some(([place]) => place === group?.home_place) || !group ? PLACES : [...PLACES, [group.home_place, "Where it is now"]]} value={form.home_place} onChange={set("home_place")} />
                        </Part>
                        <Part title="Home page posters">
                            <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Poster direction">
                                {Object.entries(SHAPES).map(([shape, label]) => (
                                    <button key={shape} type="button" role="radio" aria-checked={form.poster_shape === shape} onClick={() => set("poster_shape")(shape)}
                                        className={`rounded-2xl border-2 p-2 text-center text-sm font-semibold transition-colors ${chosen(form.poster_shape === shape)}`}>
                                        <PosterDrawing shape={shape} />
                                        <span className="mt-2 block">{label}</span>
                                    </button>
                                ))}
                            </div>
                            <div className="mt-3"><Choices label="Poster size" options={SIZES} value={form.poster_size} onChange={set("poster_size")} /></div>
                        </Part>
                    </>
                )}

                {error && <p role="alert" className="rounded-xl border border-[#C2362F]/20 bg-[#C2362F]/[0.06] px-4 py-2.5 text-sm text-[#C2362F]">{error}</p>}

                <div className="bk-dialog-footer flex justify-end gap-2">
                    <button type="button" onClick={onClose} className="inline-flex items-center rounded-xl border border-[#E3E8F0] px-4 py-2.5 text-sm font-medium text-[#0F172A] hover:bg-[#F3F6FB]">Cancel</button>
                    <button type="submit" disabled={saving} className="inline-flex items-center rounded-xl bg-[#0F3D91] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1E4FB4]">
                        {saving ? "Saving…" : group ? "Save" : "Create group"}
                    </button>
                </div>
            </form>
        </Dialog>
    );
}
