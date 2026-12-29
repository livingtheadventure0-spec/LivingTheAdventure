import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, MapPinned, Plus, Trash2 } from "lucide-react";
import API from "../api";
import { Dialog } from "../components/AdminDialog";
import { errorText } from "../components/adminUi";
import TripPicker from "./TripPicker";
import { Part, Switch } from "./tabParts";
import { chosen, counted, inputClass, toolClass } from "./tabOptions";

let count = 0;
const withKey = (option) => ({ city_ids: [], ...option, key: `c${++count}` });
const clean = (text) => text.trim().replace(/\s+/g, " ");
const same = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();

/** One choice of the filter, e.g. "Weekend trip". Opened, its trips are ticked or taken from one of the groups. */
function Choice({ option, index, last, open, onOpen, onChange, onMove, onRemove, trips, groups }) {
    const group = groups.find((item) => item.key === option.group);
    const ids = group ? group.trips : option.event_ids;
    const byCity = group ? 0 : option.city_ids.filter((id) => !ids.includes(id)).length;
    return (
        <li className="rounded-xl border border-[#E3E8F0] bg-white">
            <div className="flex items-center gap-2 p-2">
                <input value={option.label} onChange={(e) => onChange({ label: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
                    maxLength={60} aria-label={`Name of choice ${index + 1}`} className={`${inputClass} min-w-0 flex-1`} />
                <button type="button" onClick={onOpen} aria-expanded={open} aria-label={`Trips of ${option.label}`}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors ${chosen(open)}`}>
                    {group && <MapPinned size={14} aria-hidden="true" />}{counted(ids.length + byCity, "trip")}
                    <ChevronDown size={15} aria-hidden="true" className={`transition-transform ${open ? "rotate-180" : ""}`} />
                </button>
            </div>
            {open && (
                <div className="space-y-3 border-t border-[#E3E8F0] p-3">
                    {groups.length > 0 && (
                        <label className="block">
                            <span className="mb-1.5 block text-sm font-medium text-[#0F172A]">Its trips</span>
                            <select value={group ? group.key : ""} onChange={(e) => onChange(e.target.value ? { group: e.target.value } : { group: null, event_ids: ids, touched: true })} className={inputClass}>
                                <option value="">I tick the trips</option>
                                {groups.map((item) => <option key={item.key} value={item.key}>Same as my group: {item.name}</option>)}
                            </select>
                        </label>
                    )}
                    {group ? (
                        <p className="rounded-xl bg-[#F3F6FB] px-3.5 py-2.5 text-sm text-[#334155]">
                            {group.trips.length ? <>Follows your group {group.name}. When you change the group, this choice changes too.</> : <>Your group {group.name} has no trips on this page, so visitors don't see this choice.</>}
                        </p>
                    ) : <TripPicker events={trips} picked={ids} onChange={(event_ids) => onChange({ event_ids, touched: true })} />}
                    {byCity > 0 && <p className="text-xs text-[#5B6475]">Also {counted(byCity, "trip")} with a pickup in {option.label}, added by itself.</p>}
                    <div className="flex items-center justify-between gap-2">
                        <span className="flex">
                            <button type="button" onClick={() => onMove(-1)} disabled={index === 0} aria-label={`Move ${option.label} up`} title="Move up" className={toolClass}><ArrowUp size={16} /></button>
                            <button type="button" onClick={() => onMove(1)} disabled={last} aria-label={`Move ${option.label} down`} title="Move down" className={toolClass}><ArrowDown size={16} /></button>
                        </span>
                        <button type="button" onClick={onRemove} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-sm font-medium text-[#C2362F] hover:underline"><Trash2 size={15} />Remove choice</button>
                    </div>
                </div>
            )}
        </li>
    );
}

/** Add a filter to a page, or change one. `trips`: the page's events. `groups`: { key, name, trips: its events on this page }. */
export default function FilterDialog({ page, filter, trips, groups, onClose, onSaved, onDelete }) {
    const [form, setForm] = useState(() => ({
        name: filter?.name || "", visible: filter?.visible ?? true, match_pickup_city: filter?.match_pickup_city ?? false,
        options: (filter?.options || []).map(withKey),
    }));
    const [open, setOpen] = useState(null); // key of the opened choice
    const [adding, setAdding] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const { options } = form;
    const set = (key) => (value) => setForm((now) => ({ ...now, [key]: value }));
    const setOptions = (change) => setForm((now) => ({ ...now, options: change(now.options) }));

    const add = (option) => {
        if (options.some((item) => same(item.label, option.label))) { setError(`"${option.label}" is already in this filter.`); return; }
        const next = withKey(option);
        setOptions((list) => [...list, next]);
        setError("");
        if (!option.group) { setAdding(""); setOpen(next.key); }
    };
    const addTyped = () => { if (clean(adding)) add({ id: null, label: clean(adding), event_ids: [], touched: true }); };
    const move = (index, by) => setOptions((list) => {
        const next = [...list];
        next.splice(index + by, 0, ...next.splice(index, 1));
        return next;
    });

    const save = async (event) => {
        event.preventDefault();
        const typed = clean(adding); // typed but "Add" not pressed
        const all = typed && !options.some((item) => same(item.label, typed)) ? [...options, { label: typed, event_ids: [], touched: true }] : options;
        if (!form.name.trim()) { setError("Give the filter a name, e.g. Trip type."); return; }
        if (!all.length) { setError("Add at least one choice, e.g. Weekend trip."); return; }
        if (all.some((item) => !item.label.trim())) { setError("One choice has no name."); return; }
        setSaving(true);
        setError("");
        try {
            const body = {
                event_type: page.key, name: form.name, visible: form.visible, match_pickup_city: form.match_pickup_city,
                // Only the choices whose ticks were changed send their trips, so nothing else can be undone.
                options: all.map(({ id, label, group, event_ids, touched }) => ({ id: id || undefined, label, group: group || null, ...(touched && !group && { event_ids }) })),
            };
            const { data } = filter ? await API.put(`/event-filters/${filter.id}`, body) : await API.post("/event-filters", body);
            onSaved(data);
        } catch (err) {
            setError(errorText(err, "Couldn't save. Please try again."));
            setSaving(false);
        }
    };

    const unused = groups.filter((group) => group.trips.length && !options.some((item) => item.group === group.key || same(item.label, group.name)));
    const sorted = page.key === "adventure" && options.some((item) => ["water", "land", "air"].includes(item.id));

    return (
        <Dialog title={filter ? `Edit ${filter.name}` : `Add a filter to ${page.name}`} onClose={onClose} wide>
            <form onSubmit={save} className="space-y-5">
                <Part title="Filter name" hint="Visitors see this name.">
                    <input value={form.name} onChange={(e) => set("name")(e.target.value)} placeholder="Trip type" maxLength={60} aria-label="Filter name" autoFocus={!filter} className={inputClass} />
                </Part>

                <Part title="Choices" hint={sorted ? "A trip that is not in Water, Land or Air is sorted by the words in its name." : "Tap the number of trips to change them. A choice with 0 live trips stays hidden from visitors."}>
                    {options.length > 0 && (
                        <ul className="mb-2 space-y-2">
                            {options.map((option, index) => (
                                <Choice key={option.key} option={option} index={index} last={index === options.length - 1} trips={trips} groups={groups}
                                    open={open === option.key} onOpen={() => setOpen(open === option.key ? null : option.key)}
                                    onChange={(change) => setOptions((list) => list.map((item) => (item.key === option.key ? { ...item, ...change } : item)))}
                                    onMove={(by) => move(index, by)} onRemove={() => setOptions((list) => list.filter((item) => item.key !== option.key))} />
                            ))}
                        </ul>
                    )}
                    <div className="flex gap-2">
                        <input value={adding} onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTyped(); } }}
                            placeholder="New choice, e.g. Weekend trip" maxLength={60} aria-label="New choice" className={`${inputClass} min-w-0 flex-1`} />
                        <button type="button" onClick={addTyped} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#E3E8F0] px-3.5 text-sm font-medium text-[#0F172A] hover:bg-[#F3F6FB]"><Plus size={15} />Add</button>
                    </div>
                    {unused.length > 0 && (
                        <div className="mt-3">
                            <p className="mb-1.5 text-xs text-[#5B6475]">Or add one of your groups. Its trips come with it:</p>
                            <div className="flex flex-wrap gap-2">
                                {unused.map((group) => (
                                    <button key={group.key} type="button" onClick={() => add({ id: null, label: group.name, group: group.key, event_ids: [] })}
                                        className="inline-flex items-center gap-1.5 rounded-full border border-[#E3E8F0] bg-white px-3.5 py-2 text-sm text-[#334155] hover:border-[#1E4FB4]">
                                        <Plus size={14} />{group.name}<span className="text-xs text-[#5B6475]">{group.trips.length}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </Part>

                <div className="grid gap-2 sm:grid-cols-2">
                    <Switch checked={form.visible} onChange={set("visible")} label="Show on the website" hint={form.visible ? "Visitors can use this filter." : "Hidden from visitors."} />
                    <Switch checked={form.match_pickup_city} onChange={set("match_pickup_city")} label="These are pickup cities" hint="A choice named Pune also gets every trip with a pickup in Pune." />
                </div>

                {error && <p role="alert" className="rounded-xl border border-[#C2362F]/20 bg-[#C2362F]/[0.06] px-4 py-2.5 text-sm text-[#C2362F]">{error}</p>}
                {filter && <button type="button" onClick={onDelete} className="inline-flex items-center gap-1.5 text-sm font-medium text-[#C2362F] hover:underline"><Trash2 size={15} />Delete this filter</button>}

                <div className="bk-dialog-footer flex justify-end gap-2">
                    <button type="button" onClick={onClose} className="inline-flex items-center rounded-xl border border-[#E3E8F0] px-4 py-2.5 text-sm font-medium text-[#0F172A] hover:bg-[#F3F6FB]">Cancel</button>
                    <button type="submit" disabled={saving} className="inline-flex items-center rounded-xl bg-[#0F3D91] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1E4FB4]">
                        {saving ? "Saving…" : filter ? "Save" : "Create filter"}
                    </button>
                </div>
            </form>
        </Dialog>
    );
}
