import { useState } from "react";
import API from "../api";
import { Dialog } from "../components/AdminDialog";
import { errorText } from "../components/adminUi";
import { ICONS, SHAPES, SIZES } from "./tabOptions";

const NEW = { name: "", icon: "campfire", heading: "", description: "", poster_shape: "", poster_size: "medium", show_on_home: true, show_in_menu: true, visible: true };
const inputClass = "w-full rounded-xl border border-[#E3E8F0] bg-white px-3.5 py-2.5 text-[#0F172A] placeholder:text-[#5B6475]/60 outline-none transition focus:border-[#1E4FB4] focus:ring-4 focus:ring-[#1E4FB4]/10";
const chosen = (on) => (on ? "border-[#1E4FB4] bg-[#EAF0FB] text-[#0F3D91]" : "border-[#E3E8F0] bg-white text-[#334155] hover:border-[#1E4FB4]");

function Part({ title, hint, children }) {
    return (
        <div>
            <p className="mb-1.5 text-sm font-medium text-[#0F172A]">{title}</p>
            {children}
            {hint && <p className="mt-1.5 text-xs leading-5 text-[#5B6475]">{hint}</p>}
        </div>
    );
}

/** A small drawing of a row of posters. */
function PosterDrawing({ shape }) {
    return (
        <span aria-hidden="true" className="flex h-20 items-center justify-center gap-1.5 rounded-xl bg-[#0B1220] p-2">
            {(shape === "horizontal" ? [1, 2] : [1, 2, 3, 4]).map((n) => (
                <span key={n} className={`rounded bg-gradient-to-t from-[#3B5B92] to-[#93B4FA] ${shape === "horizontal" ? "h-10 w-[4.2rem]" : "h-16 w-[2.6rem]"}`} />
            ))}
        </span>
    );
}

function Switch({ checked, onChange, label, hint }) {
    return (
        <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
            className="flex w-full items-start gap-3 rounded-xl border border-[#E3E8F0] px-3 py-2.5 text-left hover:bg-[#F8FAFD]">
            <span className={`mt-0.5 flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${checked ? "bg-[#1E4FB4]" : "bg-[#CBD5E1]"}`}>
                <span className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-4" : ""}`} />
            </span>
            <span className="min-w-0">
                <span className="block text-sm font-medium text-[#0F172A]">{label}</span>
                <span className="block text-xs text-[#5B6475]">{hint}</span>
            </span>
        </button>
    );
}

/** Add a tab, or change one. The website's own tabs (Tours, Treks…) keep their name and texts. */
export default function TabDialog({ tab, onClose, onSaved }) {
    const [form, setForm] = useState(() => (tab ? Object.fromEntries(Object.keys(NEW).map((key) => [key, tab[key]])) : NEW));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const own = Boolean(tab?.builtin);
    const missing = (!tab?.menu_only && tab?.missing_posters?.[form.poster_shape]) || [];
    const set = (key) => (value) => setForm((now) => ({ ...now, [key]: value }));

    const save = async (event) => {
        event.preventDefault();
        if (!own && form.name.trim().length < 2) { setError("Give the tab a name, e.g. Camping."); return; }
        if (!tab && !form.poster_shape) { setError("Choose vertical or horizontal posters."); return; }
        setSaving(true);
        setError("");
        try {
            const { name, icon, heading, description, ...looks } = form;
            const words = { name, icon, heading, description };
            const { data } = tab
                ? await API.put(`/tabs/${tab.id}`, own ? looks : { ...words, ...looks })
                : await API.post("/tabs", { ...words, ...looks });
            onSaved(data);
        } catch (err) {
            setError(errorText(err, "Couldn't save. Please try again."));
            setSaving(false);
        }
    };

    return (
        <Dialog title={tab ? `Edit ${tab.name}` : "Add a new tab"} onClose={onClose} wide>
            <form onSubmit={save} className="space-y-5">
                {!own && (
                    <Part title="Tab name" hint={tab ? "Events in this tab keep their row on the home page when you rename it." : "Shown in the website menu and above its row on the home page."}>
                        <input value={form.name} onChange={(e) => set("name")(e.target.value)} placeholder="Camping" maxLength={30} aria-label="Tab name" autoFocus={!tab} className={inputClass} />
                    </Part>
                )}

                {!tab?.menu_only && (
                    <Part title="Poster direction" hint="For its row on the home page and for its own pages. Every event's own poster is used, and you can change this any time.">
                        <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Poster direction">
                            {Object.entries(SHAPES).map(([shape, label]) => (
                                <button key={shape} type="button" role="radio" aria-checked={form.poster_shape === shape} onClick={() => set("poster_shape")(shape)}
                                    className={`rounded-2xl border-2 p-2 text-center text-sm font-semibold transition-colors ${chosen(form.poster_shape === shape)}`}>
                                    <PosterDrawing shape={shape} />
                                    <span className="mt-2 block">{label}</span>
                                </button>
                            ))}
                        </div>
                    </Part>
                )}
                {missing.length > 0 && (
                    <div className="rounded-xl border border-[#B45309]/25 bg-[#B45309]/[0.06] px-4 py-3 text-sm text-[#B45309]">
                        <p className="font-medium">No {form.poster_shape} poster yet: the cover photo is shown for these</p>
                        <p className="mt-1">{missing.join(", ")}</p>
                    </div>
                )}

                {!tab?.menu_only && (
                    <Part title="Poster size in rows">
                        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Poster size">
                            {SIZES.map(([size, label]) => (
                                <button key={size} type="button" role="radio" aria-checked={form.poster_size === size} onClick={() => set("poster_size")(size)}
                                    className={`rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors ${chosen(form.poster_size === size)}`}>{label}</button>
                            ))}
                        </div>
                    </Part>
                )}

                {!own && (
                    <>
                        <Part title="Menu icon">
                            <div className="grid grid-cols-8 gap-1.5" role="radiogroup" aria-label="Menu icon">
                                {Object.entries(ICONS).map(([key, { Icon, label }]) => (
                                    <button key={key} type="button" role="radio" aria-checked={form.icon === key} aria-label={label} title={label} onClick={() => set("icon")(key)}
                                        className={`flex h-10 items-center justify-center rounded-xl border transition-colors ${chosen(form.icon === key)}`}><Icon size={18} /></button>
                                ))}
                            </div>
                        </Part>
                        <Part title="Page heading (optional)" hint="Also used by Google. If empty, the tab name is used.">
                            <input value={form.heading} onChange={(e) => set("heading")(e.target.value)} placeholder="Lake camping near Pune and Mumbai" maxLength={90} aria-label="Page heading" className={inputClass} />
                        </Part>
                        <Part title="Short description (optional)" hint="Two or three lines at the bottom of the page and in Google results.">
                            <textarea value={form.description} onChange={(e) => set("description")(e.target.value)} rows={3} maxLength={600} aria-label="Short description" className={`${inputClass} resize-y text-base`} />
                        </Part>
                    </>
                )}

                <div className="grid gap-2 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                        <Switch checked={form.visible} onChange={set("visible")} label="Show on the website" hint={form.visible ? "Visitors can see this tab." : "Hidden from the menu and the home page."} />
                    </div>
                    {form.visible && !tab?.menu_only && <Switch checked={form.show_on_home} onChange={set("show_on_home")} label="Row on the home page" hint="Shows its posters there." />}
                    {form.visible && <Switch checked={form.show_in_menu} onChange={set("show_in_menu")} label="Button in the menu" hint="Side menu, and phone menu." />}
                </div>

                {error && <p role="alert" className="rounded-xl border border-[#C2362F]/20 bg-[#C2362F]/[0.06] px-4 py-2.5 text-sm text-[#C2362F]">{error}</p>}

                <div className="bk-dialog-footer flex justify-end gap-2">
                    <button type="button" onClick={onClose} className="inline-flex items-center rounded-xl border border-[#E3E8F0] px-4 py-2.5 text-sm font-medium text-[#0F172A] hover:bg-[#F3F6FB]">Cancel</button>
                    <button type="submit" disabled={saving} className="inline-flex items-center rounded-xl bg-[#0F3D91] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1E4FB4]">
                        {saving ? "Saving…" : tab ? "Save" : "Create tab"}
                    </button>
                </div>
            </form>
        </Dialog>
    );
}
