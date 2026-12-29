import { useState } from "react";
import API from "../api";
import { Dialog } from "../components/AdminDialog";
import { errorText } from "../components/adminUi";
import TripPicker from "./TripPicker";
import { Part, PosterDrawing, Switch } from "./tabParts";
import { SHAPES, SIZES, chosen, inputClass } from "./tabOptions";

const NEW = { name: "", kind: "picked", event_ids: [], show_on_home: true, home_place: "top", show_on_pages: true, poster_shape: "vertical", poster_size: "medium", visible: true };
const KINDS = [
    ["picked", "I tick the trips", "For places and ideas: Near Pune, Sahyadri, Family trips."],
    ["dates", "Trips with a date", "Fills itself. A trip joins when it has an open date and leaves after its last one."],
];
const PLACES = [["top", "At the top"], ["bottom", "At the bottom"]];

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
