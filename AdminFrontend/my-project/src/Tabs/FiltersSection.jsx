import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Reorder, useDragControls } from "framer-motion";
import { ArrowDown, ArrowUp, Eye, EyeOff, GripVertical, Pencil, Plus, SlidersHorizontal } from "lucide-react";
import API from "../api";
import { errorText } from "../components/adminUi";
import FilterDialog from "./FilterDialog";
import { pageOfType } from "./banners";
import { BrowserBar, PageButtons } from "./tabParts";
import { counted, iconOf } from "./tabOptions";

const toolClass = "flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-white/15 disabled:opacity-30";
const EXAMPLES = {
    trip: "Trip type: Weekend trip, International", trek: "Level: Easy, Moderate, Hard", adventure: "Activity: Water, Land, Air",
    peak: "Height: Under 6000 m, Above 6000 m", special_event: "Type: Festival, Workshop",
};
const SAVED = "Saved. The website shows it within about 5 minutes.";

function FilterRow({ filter, live, first, last, onMove, onToggle, onEdit, onDropped }) {
    const controls = useDragControls();
    // With a mouse the whole row can be grabbed. With a finger only the dots, so the page still scrolls.
    const grab = (event) => {
        if (event.button || event.target.closest("[data-tools]")) return;
        if (event.pointerType !== "mouse" && !event.target.closest("[data-handle]")) return;
        event.preventDefault();
        controls.start(event);
    };
    const choices = filter.options.map((option) => ({ ...option, trips: [...new Set([...option.event_ids, ...option.city_ids])].filter((id) => live.has(id)) }));
    const empty = choices.filter((choice) => !choice.trips.length).length;
    const left = live.size - new Set(choices.flatMap((choice) => choice.trips)).size;
    return (
        <Reorder.Item value={filter.id} data-row={filter.name} dragListener={false} dragControls={controls} onPointerDown={grab} onDragEnd={onDropped}
            whileDrag={{ scale: 1.02, boxShadow: "0 18px 40px -12px rgba(0,0,0,0.9)", zIndex: 5 }}
            className="relative flex cursor-grab select-none items-start gap-2 rounded-xl border p-2.5 active:cursor-grabbing"
            style={{ background: "#141414", borderColor: "rgba(255,255,255,0.12)", opacity: filter.visible ? 1 : 0.6 }}>
            <span data-handle aria-hidden="true" title="Drag to move" className="touch-none px-1 py-2" style={{ color: "#9CA3AF" }}><GripVertical size={18} /></span>
            <div className="min-w-0 flex-1">
                <p className="mr-36 flex min-h-9 flex-wrap items-center gap-x-2 text-sm font-semibold sm:mr-40" style={{ color: "#fff" }}>
                    {filter.name}
                    {!filter.visible && <span className="text-xs font-normal" style={{ color: "#9CA3AF" }}>Hidden</span>}
                </p>
                <button data-tools type="button" onClick={onEdit} aria-label={`Change the choices of ${filter.name}`} className="mt-1 flex w-full flex-wrap gap-1.5 text-left">
                    {choices.map((choice) => (
                        <span key={choice.id} className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold"
                            style={choice.trips.length ? { color: "#fff", borderColor: choice.group ? "rgba(252,211,77,0.6)" : "rgba(255,255,255,0.25)" } : { color: "#9CA3AF", borderColor: "rgba(255,255,255,0.25)", borderStyle: "dashed" }}>
                            {choice.label}<span className="font-normal" style={{ color: choice.group ? "#FCD34D" : "#9CA3AF" }}>{choice.trips.length}</span>
                        </span>
                    ))}
                </button>
                {(empty > 0 || left > 0) && (
                    <p className="mt-2 text-xs" style={{ color: "#9CA3AF" }}>
                        {[empty > 0 && (empty === choices.length ? "No trips yet, so visitors don't see it." : "Choices with 0 trips are hidden from visitors."), left > 0 && empty < choices.length && `${counted(left, "trip")} of this page ${left === 1 ? "is" : "are"} in no choice.`].filter(Boolean).join(" ")}
                    </p>
                )}
            </div>
            <div data-tools className="absolute right-2.5 top-2.5 flex cursor-default" style={{ color: "#D1D5DB" }}>
                <button type="button" onClick={() => onMove(-1)} disabled={first} aria-label={`Move ${filter.name} up`} title="Move up" className={toolClass}><ArrowUp size={16} /></button>
                <button type="button" onClick={() => onMove(1)} disabled={last} aria-label={`Move ${filter.name} down`} title="Move down" className={toolClass}><ArrowDown size={16} /></button>
                <button type="button" onClick={onToggle} aria-label={`${filter.visible ? "Hide" : "Show"} ${filter.name}`} title={filter.visible ? "Hide on the website" : "Show on the website"} className={toolClass}>{filter.visible ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                <button type="button" onClick={onEdit} aria-label={`Edit ${filter.name}`} title="Choices and trips" className={toolClass}><Pencil size={15} /></button>
            </div>
        </Reorder.Item>
    );
}

/**
 * The filters visitors use on each page (Tours, Treks…), drawn as on the website: a filter such as "Trip type",
 * its choices, and how many live trips each has. The trips are ticked here, or come from a group.
 * Backend: /event-filters (GET /all, POST, PUT /{id}, PUT /order, DELETE /{id}). ?page= keeps the page.
 */
export default function FiltersSection({ tabs }) {
    const [params, setParams] = useSearchParams();
    const [filters, setFilters] = useState(null);
    const [events, setEvents] = useState([]);
    const [groups, setGroups] = useState([]);
    const [dialog, setDialog] = useState(null); // { filter } to edit, {} to add
    const [notice, setNotice] = useState(null);
    const latest = useRef([]);
    const saving = useRef(Promise.resolve());

    const show = useCallback((list) => { latest.current = list; setFilters(list); }, []);
    const load = useCallback(() => Promise.all([API.get("/event-filters/all"), API.get("/groups/all")])
        .then(([all, trips]) => { setEvents(trips.data.events); setGroups(trips.data.groups); show(all.data.filters); })
        .catch((err) => setNotice({ ok: false, text: errorText(err, "Couldn't load the filters. Please refresh the page.") })), [show]);
    useEffect(() => { load(); }, [load]);

    const pages = tabs.filter((tab) => tab.visible && !tab.menu_only);
    const page = pages.find((tab) => tab.key === params.get("page")) || pages[0];
    const of = (key) => (filters || []).filter((filter) => filter.event_type === key).sort((a, b) => a.position - b.position || a.id - b.id);
    const here = page ? of(page.key) : [];
    const trips = events.filter((event) => pageOfType(event.event_type) === page?.key);
    const live = new Set(trips.filter((event) => event.live).map((event) => event.id));
    const picked = groups.filter((group) => group.kind === "picked")
        .map((group) => ({ key: group.key, name: group.name, trips: trips.filter((event) => group.event_ids.includes(event.id)).map((event) => event.id) }));

    // One save at a time, so quick clicks can't arrive in the wrong order.
    const save = (request) => {
        saving.current = saving.current.then(async () => {
            try {
                await request();
                setNotice({ ok: true, text: SAVED });
            } catch (err) {
                setNotice({ ok: false, text: errorText(err, "Couldn't save. Please try again.") });
                await load();
            }
        });
    };
    const arrange = (ids) => show(latest.current.map((filter) => (ids.includes(filter.id) ? { ...filter, position: ids.indexOf(filter.id) } : filter)));
    const saveOrder = () => {
        const ids = latest.current.filter((filter) => filter.event_type === page.key).sort((a, b) => a.position - b.position || a.id - b.id).map((filter) => filter.id);
        save(() => API.put("/event-filters/order", { event_type: page.key, ids }));
    };
    const move = (index, by) => {
        const ids = here.map((filter) => filter.id);
        ids.splice(index + by, 0, ...ids.splice(index, 1));
        arrange(ids);
        saveOrder();
    };
    const toggle = (filter) => {
        const visible = !filter.visible;
        show(latest.current.map((item) => (item.id === filter.id ? { ...item, visible } : item)));
        // Without trips or groups in it, those stay as they are.
        save(() => API.put(`/event-filters/${filter.id}`, { event_type: filter.event_type, name: filter.name, visible, match_pickup_city: filter.match_pickup_city, options: filter.options.map(({ id, label }) => ({ id, label })) }));
    };
    const saved = (filter) => {
        show(dialog.filter ? latest.current.map((item) => (item.id === filter.id ? filter : item)) : [...latest.current, filter]);
        setNotice({ ok: true, text: `${filter.name} saved. The website shows it within about 5 minutes.` });
        setDialog(null);
    };
    const remove = async () => {
        const { filter } = dialog;
        if (!window.confirm(`Delete the filter "${filter.name}"? Its trips stay on the website.`)) return;
        setDialog(null);
        save(async () => {
            await API.delete(`/event-filters/${filter.id}`);
            show(latest.current.filter((item) => item.id !== filter.id));
        });
    };

    if (!filters || !page) return notice ? <p role="alert" className="mt-5 text-sm text-[#C2362F]">{notice.text}</p> : <div className="mt-6 h-96 animate-pulse rounded-3xl bg-white" />;
    return (
        <section aria-label="Filters" className="mt-6">
            <PageButtons pages={pages.map((tab) => ({ key: tab.key, name: tab.name, Icon: iconOf(tab), count: of(tab.key).length }))} here={page.key}
                onOpen={(key) => { setParams({ view: "filters", page: key }, { replace: true }); setNotice(null); }} />
            <div className="mt-4 overflow-hidden rounded-2xl border border-[#E3E8F0]" style={{ background: "#000" }}>
                <BrowserBar name={page.name} />
                <div className="flex items-center justify-between gap-3 px-3 pt-4">
                    <h2 className="flex items-center gap-2 text-sm font-semibold" style={{ color: "#fff" }}><SlidersHorizontal size={15} aria-hidden="true" />Filters <span className="text-xs font-normal" style={{ color: "#9CA3AF" }}>{counted(live.size, "live trip")}</span></h2>
                    <button type="button" onClick={() => setDialog({})} className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold" style={{ background: "#fff", color: "#000" }}><Plus size={14} />Add a filter</button>
                </div>
                {here.length > 0 ? (
                    <Reorder.Group as="ol" axis="y" values={here.map((filter) => filter.id)} onReorder={arrange} className="space-y-2 p-3">
                        {here.map((filter, index) => (
                            <FilterRow key={filter.id} filter={filter} live={live} first={index === 0} last={index === here.length - 1} onDropped={saveOrder}
                                onMove={(by) => move(index, by)} onToggle={() => toggle(filter)} onEdit={() => setDialog({ filter })} />
                        ))}
                    </Reorder.Group>
                ) : <p className="px-4 py-8 text-center text-sm" style={{ color: "#9CA3AF" }}>No filters of your own on this page yet.{EXAMPLES[page.key] && <> For example {EXAMPLES[page.key]}.</>}</p>}
                <p className="px-4 pb-4 text-xs" style={{ color: "#9CA3AF" }}>The website adds these by itself: Availability, Difficulty, Duration and Price.</p>
            </div>
            <p role={notice && !notice.ok ? "alert" : "status"} className={`mt-3 min-h-5 text-sm ${!notice ? "text-[#5B6475]" : notice.ok ? "text-[#15803D]" : "text-[#C2362F]"}`}>
                {notice?.text || "Yellow numbers are choices that follow one of your groups."}
            </p>
            {dialog && <FilterDialog key={dialog.filter?.id || "new"} page={page} filter={dialog.filter} trips={trips} groups={picked} onClose={() => setDialog(null)} onSaved={saved} onDelete={remove} />}
        </section>
    );
}
