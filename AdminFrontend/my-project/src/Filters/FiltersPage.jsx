import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowDown, ArrowUp, Check, Eye, EyeOff, MapPin, Plus, Save, SlidersHorizontal, Trash2, X } from "lucide-react";
import API from "../api";
import Navbar from "../components/Navbar/NavBar";
import { useAddedTabs } from "../Tabs/tabOptions";

/**
 * Website filters: for each website page (Tours, Treks, Adventure…) admins create
 * filters (e.g. "Trip type") with sub-filters (Weekend trip, North India…).
 * Events are then ticked into sub-filters in the event form.
 * Backend: /event-filters (GET /all, POST, PUT /{id}, PUT /order, DELETE /{id}).
 */

const FILTER_PAGES = [
    { key: "trip", label: "Tours", example: "Trip type → Weekend trip, North India · Starting from → Pune, Mumbai" },
    { key: "trek", label: "Treks", example: "Region → Sahyadri, Himalaya · Level → Easy, Moderate" },
    { key: "adventure", label: "Adventure", example: "Activity → Water, Land, Air · Area → Sahyadri, Himalaya" },
    { key: "peak", label: "Peak expedition", example: "Range → Himalaya · Height → Under 6000 m" },
    { key: "special_event", label: "Special events", example: "Type → Festival, Workshop" },
];

const inputClass = "w-full rounded-xl border border-[#E3E8F0] bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-[#5B6475]/60 outline-none transition focus:border-[#1E4FB4] focus:ring-4 focus:ring-[#1E4FB4]/10";

const errorText = (err, fallback) => {
    const detail = err?.response?.data?.detail;
    if (Array.isArray(detail)) return detail[0]?.msg?.replace(/^Value error, /, "") || fallback;
    return typeof detail === "string" ? detail : fallback;
};

function Switch({ checked, onChange, label, hint, icon: Icon }) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            onClick={() => onChange(!checked)}
            className="flex items-start gap-3 rounded-xl border border-[#E3E8F0] px-3 py-2.5 text-left hover:bg-[#F8FAFD]"
        >
            <span className={`mt-0.5 flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${checked ? "bg-[#1E4FB4]" : "bg-[#CBD5E1]"}`}>
                <span className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-4" : ""}`} />
            </span>
            <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-sm font-medium text-[#0F172A]">{Icon && <Icon size={14} />}{label}</span>
                {hint && <span className="block text-xs text-[#5B6475]">{hint}</span>}
            </span>
        </button>
    );
}

/** One filter with its sub-filters. `filter.id` is null until it is saved the first time. */
function FilterCard({ filter, index, count, onSaved, onDeleted, onMove, onCancelNew }) {
    const [draft, setDraft] = useState(() => ({ ...filter, options: [...(filter.options || [])] }));
    const [newOption, setNewOption] = useState("");
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState(null);
    const isNew = !filter.id;
    const dirty = isNew || JSON.stringify({ ...draft, position: 0 }) !== JSON.stringify({ ...filter, position: 0, options: filter.options || [] });

    const addOption = () => {
        const label = newOption.trim().replace(/\s+/g, " ");
        if (!label) return;
        if (draft.options.some((o) => o.label.toLowerCase() === label.toLowerCase())) {
            setMessage({ ok: false, text: `"${label}" is already in this filter.` });
            return;
        }
        setDraft((d) => ({ ...d, options: [...d.options, { id: null, label }] }));
        setNewOption("");
        setMessage(null);
    };
    const renameOption = (i, label) => setDraft((d) => ({ ...d, options: d.options.map((o, k) => (k === i ? { ...o, label } : o)) }));
    const removeOption = (i) => setDraft((d) => ({ ...d, options: d.options.filter((_, k) => k !== i) }));
    const moveOption = (i, step) => setDraft((d) => {
        const options = [...d.options];
        const j = i + step;
        if (j < 0 || j >= options.length) return d;
        [options[i], options[j]] = [options[j], options[i]];
        return { ...d, options };
    });

    const save = async () => {
        if (!draft.name.trim()) { setMessage({ ok: false, text: "Give the filter a name, e.g. Trip type." }); return; }
        const pending = newOption.trim();
        const options = pending && !draft.options.some((o) => o.label.toLowerCase() === pending.toLowerCase())
            ? [...draft.options, { id: null, label: pending }]
            : draft.options;
        if (!options.length) { setMessage({ ok: false, text: "Add at least one sub-filter." }); return; }
        setSaving(true);
        setMessage(null);
        try {
            const payload = {
                event_type: draft.event_type,
                name: draft.name,
                visible: draft.visible,
                match_pickup_city: draft.match_pickup_city,
                options: options.map((o) => ({ id: o.id || undefined, label: o.label })),
            };
            const { data } = isNew ? await API.post("/event-filters", payload) : await API.put(`/event-filters/${filter.id}`, payload);
            setNewOption("");
            onSaved(data, filter);
        } catch (err) {
            setMessage({ ok: false, text: errorText(err, "Couldn't save. Please try again.") });
        } finally {
            setSaving(false);
        }
    };

    const remove = async () => {
        if (isNew) { onCancelNew(filter); return; }
        if (!window.confirm(`Delete the filter "${filter.name}"? Events keep their other details; this filter just disappears from the website.`)) return;
        try {
            await API.delete(`/event-filters/${filter.id}`);
            onDeleted(filter);
        } catch (err) {
            setMessage({ ok: false, text: errorText(err, "Couldn't delete. Please try again.") });
        }
    };

    return (
        <section className="rounded-3xl border border-[#E3E8F0] bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EAF0FB] text-[#1E4FB4]"><SlidersHorizontal size={16} /></span>
                <div className="min-w-0 flex-1">
                    <label className="block">
                        <span className="mb-1 block text-xs font-medium text-[#5B6475]">Filter name (shown on the website)</span>
                        <input value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} placeholder="Trip type" maxLength={60} className={inputClass} />
                    </label>
                </div>
                {!isNew && (
                    <div className="flex items-center gap-1 pt-5">
                        <button type="button" onClick={() => onMove(index, -1)} disabled={index === 0} aria-label="Move filter up" className="rounded-lg p-2 text-[#5B6475] hover:bg-[#F3F6FB] disabled:opacity-30"><ArrowUp size={16} /></button>
                        <button type="button" onClick={() => onMove(index, 1)} disabled={index === count - 1} aria-label="Move filter down" className="rounded-lg p-2 text-[#5B6475] hover:bg-[#F3F6FB] disabled:opacity-30"><ArrowDown size={16} /></button>
                    </div>
                )}
            </div>

            <div className="mt-5">
                <p className="mb-2 text-xs font-medium text-[#5B6475]">Sub-filters <span className="font-normal">· {draft.options.length}</span></p>
                <ul className="space-y-2">
                    {draft.options.map((o, i) => (
                        <li key={o.id || `new-${i}`} className="flex items-center gap-2">
                            <input value={o.label} onChange={(e) => renameOption(i, e.target.value)} maxLength={60} aria-label={`Sub-filter ${i + 1}`} className={inputClass} />
                            <button type="button" onClick={() => moveOption(i, -1)} disabled={i === 0} aria-label={`Move ${o.label} up`} className="rounded-lg p-2 text-[#5B6475] hover:bg-[#F3F6FB] disabled:opacity-30"><ArrowUp size={15} /></button>
                            <button type="button" onClick={() => moveOption(i, 1)} disabled={i === draft.options.length - 1} aria-label={`Move ${o.label} down`} className="rounded-lg p-2 text-[#5B6475] hover:bg-[#F3F6FB] disabled:opacity-30"><ArrowDown size={15} /></button>
                            <button type="button" onClick={() => removeOption(i)} aria-label={`Remove ${o.label}`} className="rounded-lg p-2 text-[#5B6475] hover:bg-[#C2362F]/10 hover:text-[#C2362F]"><X size={15} /></button>
                        </li>
                    ))}
                </ul>
                <div className="mt-2 flex gap-2">
                    <input
                        value={newOption}
                        onChange={(e) => setNewOption(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addOption(); } }}
                        placeholder={draft.match_pickup_city ? "Add a city, e.g. Pune" : "Add a sub-filter, e.g. Weekend trip"}
                        maxLength={60}
                        className={inputClass}
                    />
                    <button type="button" onClick={addOption} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#E3E8F0] px-3.5 text-sm font-medium text-[#0F172A] hover:bg-[#F3F6FB]"><Plus size={15} />Add</button>
                </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Switch
                    checked={draft.visible}
                    onChange={(v) => setDraft((d) => ({ ...d, visible: v }))}
                    icon={draft.visible ? Eye : EyeOff}
                    label="Show on website"
                    hint={draft.visible ? "Visitors can use this filter." : "Hidden from visitors; you can still tick events."}
                />
                <Switch
                    checked={draft.match_pickup_city}
                    onChange={(v) => setDraft((d) => ({ ...d, match_pickup_city: v }))}
                    icon={MapPin}
                    label="Match pickup cities"
                    hint="For “Starting from”: a sub-filter named Pune also shows events with a pickup in Pune."
                />
            </div>

            {message && (
                <p className={`mt-4 rounded-xl border px-4 py-2.5 text-sm ${message.ok ? "border-[#15803D]/20 bg-[#15803D]/[0.06] text-[#15803D]" : "border-[#C2362F]/20 bg-[#C2362F]/[0.06] text-[#C2362F]"}`}>{message.text}</p>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#EBEFF5] pt-4">
                <button type="button" onClick={remove} className="inline-flex items-center gap-1.5 text-sm font-medium text-[#C2362F] hover:underline">
                    {isNew ? <><X size={15} />Cancel</> : <><Trash2 size={15} />Delete filter</>}
                </button>
                <div className="flex items-center gap-3">
                    {!isNew && dirty && <span className="text-xs text-[#B45309]">Unsaved changes</span>}
                    {!isNew && !dirty && <span className="inline-flex items-center gap-1 text-xs text-[#15803D]"><Check size={13} />Saved</span>}
                    <button type="button" onClick={save} disabled={saving || !dirty} className="inline-flex items-center gap-2 rounded-xl bg-[#0F3D91] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1E4FB4] disabled:opacity-50">
                        {saving ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : <Save size={15} />}
                        {isNew ? "Create filter" : "Save"}
                    </button>
                </div>
            </div>
        </section>
    );
}

export default function FiltersPage() {
    const [params] = useSearchParams();
    const [page, setPage] = useState(params.get("page") || "trip"); // ?page= comes from the Tab manager
    const addedTabs = useAddedTabs();
    const pages = [...FILTER_PAGES, ...addedTabs.map((tab) => ({ key: tab.key, label: tab.name, example: "Area → Pawna, Bhandardara · Stay → Tent, Cottage" }))];
    const [filters, setFilters] = useState([]);
    const [drafts, setDrafts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const load = useCallback(() => {
        API.get("/event-filters/all")
            .then(({ data }) => { setFilters(data.filters || []); setError(""); })
            .catch((err) => setError(err.response?.status === 404 ? "Website filters aren't on the server yet. They appear after the next backend update." : errorText(err, "Couldn't load filters.")))
            .finally(() => setLoading(false));
    }, []);
    useEffect(() => { load(); }, [load]);

    const pageFilters = useMemo(() => filters.filter((f) => f.event_type === page).sort((a, b) => a.position - b.position || a.id - b.id), [filters, page]);
    const pageDrafts = drafts.filter((d) => d.event_type === page);
    const pageInfo = pages.find((p) => p.key === page) || pages[0];

    const addDraft = () => setDrafts((list) => [...list, { key: `d${Date.now()}`, id: null, event_type: page, name: "", visible: true, match_pickup_city: false, options: [], position: 0 }]);
    const saved = (data, before) => {
        setFilters((list) => (before.id ? list.map((f) => (f.id === data.id ? data : f)) : [...list, data]));
        if (!before.id) setDrafts((list) => list.filter((d) => d.key !== before.key));
    };
    const deleted = (f) => setFilters((list) => list.filter((x) => x.id !== f.id));
    const cancelNew = (d) => setDrafts((list) => list.filter((x) => x.key !== d.key));
    const move = async (index, step) => {
        const order = pageFilters.map((f) => f.id);
        const j = index + step;
        if (j < 0 || j >= order.length) return;
        [order[index], order[j]] = [order[j], order[index]];
        setFilters((list) => list.map((f) => (f.event_type === page ? { ...f, position: order.indexOf(f.id) } : f)));
        try { await API.put("/event-filters/order", { event_type: page, ids: order }); } catch { load(); }
    };

    const visibleOnSite = pageFilters.filter((f) => f.visible && f.options.length);

    return (
        <div className="min-h-screen bg-[#F3F6FB]">
            <Navbar />
            <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#1E4FB4]">Website</p>
                <h1 className="mt-1 text-3xl font-serif text-[#0F172A]">Website filters</h1>
                <p className="mt-1 max-w-2xl text-sm text-[#5B6475]">
                    Make the filters visitors use on each page. Create a filter, add its sub-filters, then open an event
                    and tick the sub-filters it belongs to (in <Link to="/admin/home" className="font-medium text-[#1E4FB4] hover:underline">Events</Link> → edit → Website filters).
                </p>

                <div className="-mx-4 mt-6 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
                    <div className="flex w-max gap-1 rounded-2xl border border-[#E3E8F0] bg-white p-1" role="tablist" aria-label="Website page">
                        {pages.map((p) => {
                            const n = filters.filter((f) => f.event_type === p.key).length;
                            const active = page === p.key;
                            return (
                                <button key={p.key} type="button" role="tab" aria-selected={active} onClick={() => setPage(p.key)}
                                    className={`rounded-xl px-4 py-2 text-sm font-medium transition-colors ${active ? "bg-[#0F3D91] text-white" : "text-[#5B6475] hover:bg-[#F3F6FB] hover:text-[#0F172A]"}`}>
                                    {p.label}{n ? <span className={`ml-1.5 text-xs ${active ? "text-white/70" : "text-[#94A3B8]"}`}>{n}</span> : null}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Preview of what visitors see */}
                <section className="mt-5 rounded-2xl border border-[#E3E8F0] bg-[#F8FAFD] p-4">
                    <p className="text-xs font-medium text-[#5B6475]">On the {pageInfo.label} page visitors will see</p>
                    {visibleOnSite.length ? (
                        <div className="mt-2 space-y-2">
                            {visibleOnSite.map((f) => (
                                <div key={f.id} className="flex flex-wrap items-center gap-1.5">
                                    <span className="mr-1 text-xs font-semibold text-[#0F172A]">{f.name}:</span>
                                    <span className="rounded-full bg-[#0F3D91] px-2.5 py-1 text-xs font-medium text-white">All</span>
                                    {f.options.map((o) => <span key={o.id} className="rounded-full border border-[#E3E8F0] bg-white px-2.5 py-1 text-xs text-[#334155]">{o.label}</span>)}
                                </div>
                            ))}
                        </div>
                    ) : (
                        <p className="mt-1 text-sm text-[#5B6475]">No filters yet. Example: {pageInfo.example}</p>
                    )}
                </section>

                {error && <p className="mt-5 rounded-xl border border-[#C2362F]/20 bg-[#C2362F]/[0.06] px-4 py-3 text-sm text-[#C2362F]">{error}</p>}

                <div className="mt-5 space-y-4">
                    {loading && <div className="h-40 animate-pulse rounded-3xl bg-white" />}
                    {!loading && pageFilters.map((f, i) => (
                        <FilterCard key={`${f.id}-${f.position}`} filter={f} index={i} count={pageFilters.length} onSaved={saved} onDeleted={deleted} onMove={move} onCancelNew={cancelNew} />
                    ))}
                    {pageDrafts.map((d) => (
                        <FilterCard key={d.key} filter={d} index={0} count={0} onSaved={saved} onDeleted={deleted} onMove={move} onCancelNew={cancelNew} />
                    ))}
                </div>

                {!loading && !error && (
                    <button type="button" onClick={addDraft} className="mt-4 flex w-full items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-[#CBD5E1] py-5 text-sm font-medium text-[#1E4FB4] hover:border-[#1E4FB4] hover:bg-white">
                        <Plus size={16} />Add a filter to {pageInfo.label}
                    </button>
                )}
            </main>
        </div>
    );
}
