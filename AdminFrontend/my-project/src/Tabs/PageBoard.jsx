import { createElement, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Reorder, useDragControls } from "framer-motion";
import { ArrowDown, ArrowUp, CalendarClock, Eye, EyeOff, GripVertical, House, MapPinned, Pencil, Plus } from "lucide-react";
import API from "../api";
import { useAccess } from "../access";
import { errorText } from "../components/adminUi";
import BannerStrip from "./BannerStrip";
import { pageOfType } from "./banners";
import { counted, iconOf } from "./tabOptions";

const LINE = "line"; // everything below it in the list is hidden on this page
const photoOf = (event) => (event.photo && !/^https?:/.test(event.photo) ? `${API.defaults.baseURL}/${event.photo}` : event.photo);
const inGroup = (group, event) => (group.kind === "dates" ? event.dated : group.event_ids.includes(event.id));

/** The rows of the home page: { id, kind, item, trips, on }, in the website's order (the hidden ones last). */
function homeRows(tabs, groups, live) {
    const shownTabs = tabs.filter((tab) => tab.visible && !tab.menu_only);
    const placeOf = (group) => {
        if (group.home_place === "top") return -1;
        const place = shownTabs.findIndex((tab) => tab.key === group.home_place);
        return place < 0 ? shownTabs.length : place + 0.5;
    };
    return [
        ...shownTabs.map((tab, place) => ({ id: `tab:${tab.id}`, kind: "tab", item: tab, place, on: tab.show_on_home, trips: live.filter((event) => event.row === tab.key) })),
        ...groups.map((group) => ({ id: `group:${group.id}`, kind: "group", item: group, place: placeOf(group), on: group.show_on_home, trips: live.filter((event) => inGroup(group, event)) })),
    ].sort((a, b) => a.place - b.place || (a.item.home_order ?? 0) - (b.item.home_order ?? 0));
}

/** The groups inside a page such as Treks. The same rule as pagePlace in Frontend/myapp/src/tabs/groups.js */
function pageRows(tab, groups, live) {
    const here = live.filter((event) => pageOfType(event.event_type) === tab.key || event.row === tab.key);
    return groups
        .map((group) => {
            const set = group.pages?.[tab.key];
            return { id: `group:${group.id}`, kind: "group", item: group, on: set === undefined ? group.show_on_pages : set >= 0, place: set >= 0 ? set : 1000 + group.position, trips: here.filter((event) => inGroup(group, event)) };
        })
        .filter((row) => row.trips.length)
        .sort((a, b) => a.place - b.place);
}

function Posters({ trips }) {
    if (!trips.length) return <p className="mt-2 text-xs" style={{ color: "#9CA3AF" }}>No live trips yet, so visitors don't see it.</p>;
    return (
        <div className="mt-2 flex gap-1.5 overflow-hidden" aria-hidden="true">
            {trips.slice(0, 9).map((event) => (
                <span key={event.id} title={event.title} className="h-[4.5rem] w-12 shrink-0 overflow-hidden rounded-md" style={{ background: "#262626" }}>
                    {event.photo && <img src={photoOf(event)} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" />}
                </span>
            ))}
        </div>
    );
}

const toolClass = "flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-white/15 disabled:opacity-30";

function Row({ row, on, first, last, onMove, onToggle, onEdit, onDropped }) {
    const controls = useDragControls();
    // With a mouse the whole row can be grabbed. With a finger only the dots, so the page still scrolls.
    const grab = (event) => {
        if (event.button || event.target.closest("[data-tools]")) return;
        if (event.pointerType !== "mouse" && !event.target.closest("[data-handle]")) return;
        event.preventDefault();
        controls.start(event);
    };
    const { item, kind, trips } = row;
    const Icon = kind === "tab" ? iconOf(item) : item.kind === "dates" ? CalendarClock : MapPinned;
    const group = kind === "group";
    return (
        <Reorder.Item value={row.id} data-row={item.name} dragListener={false} dragControls={controls} onPointerDown={grab} onDragEnd={onDropped}
            whileDrag={{ scale: 1.02, boxShadow: "0 18px 40px -12px rgba(0,0,0,0.9)", zIndex: 5 }}
            className="relative flex cursor-grab select-none items-start gap-2 rounded-xl border p-2.5 active:cursor-grabbing"
            style={{ background: group ? "#1c1608" : "#141414", borderColor: group ? "rgba(252,211,77,0.45)" : "rgba(255,255,255,0.12)", opacity: on ? 1 : 0.6 }}>
            <span data-handle aria-hidden="true" title="Drag to move" className="touch-none px-1 py-2" style={{ color: "#9CA3AF" }}><GripVertical size={18} /></span>
            <div className="min-w-0 flex-1">
                <p className="mr-36 flex min-h-9 flex-wrap items-center gap-x-2 text-sm font-semibold sm:mr-40" style={{ color: "#fff" }}>
                    <span className="flex min-w-0 items-center gap-2">{createElement(Icon, { size: 15, "aria-hidden": true, className: "shrink-0", style: { color: group ? "#FCD34D" : "#D1D5DB" } })}{item.name}</span>
                    <span className="text-xs font-normal" style={{ color: "#9CA3AF" }}>{counted(trips.length, "trip")}</span>
                </p>
                <Posters trips={trips} />
            </div>
            <div data-tools className="absolute right-2.5 top-2.5 flex cursor-default" style={{ color: "#D1D5DB" }}>
                <button type="button" onClick={() => onMove(row.id, -1)} disabled={first} aria-label={`Move ${item.name} up on this page`} title="Move up" className={toolClass}><ArrowUp size={16} /></button>
                <button type="button" onClick={() => onMove(row.id, 1)} disabled={last} aria-label={`Move ${item.name} down on this page`} title="Move down" className={toolClass}><ArrowDown size={16} /></button>
                <button type="button" onClick={() => onToggle(row.id)} aria-label={`${on ? "Hide" : "Show"} ${item.name} on this page`} title={on ? "Hide on this page" : "Show on this page"} className={toolClass}>{on ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                {group && <button type="button" onClick={() => onEdit(item)} aria-label={`Choose the trips of ${item.name}`} title="Choose its trips" className={toolClass}><Pencil size={15} /></button>}
            </div>
        </Reorder.Item>
    );
}

const layoutOf = (rows) => [...rows.filter((row) => row.on).map((row) => row.id), LINE, ...rows.filter((row) => !row.on).map((row) => row.id)];
/** What a layout means: the order of the shown rows, and which ones are hidden. */
const meaningOf = (list) => { const cut = list.indexOf(LINE); return `${list.slice(0, cut).join()}|${list.slice(cut + 1).sort().join()}`; };

/** The rows of one page. They are dragged into order; below the line they are hidden. */
function Picture({ page, rows, missing, idle, onSave, onEdit }) {
    const [list, setList] = useState(() => layoutOf(rows));
    const latest = useRef(list);
    const saved = useRef(meaningOf(list));
    const byId = new Map(rows.map((row) => [row.id, row]));
    const show = (next) => { latest.current = next; setList(next); };
    const save = () => {
        if (meaningOf(latest.current) === saved.current) return;
        saved.current = meaningOf(latest.current);
        const cut = latest.current.indexOf(LINE);
        onSave(latest.current.slice(0, cut), latest.current.slice(cut + 1));
    };
    // Changed elsewhere (a tab moved in the list above, a group edited), or a save that failed: show that.
    const given = layoutOf(rows).join();
    useEffect(() => {
        const next = given.split(",");
        if (!idle || meaningOf(next) === saved.current) return;
        saved.current = meaningOf(next);
        latest.current = next;
        setList(next);
    }, [idle, given]);

    const change = (next) => { show(next); save(); };
    const move = (id, by) => {
        const next = latest.current.filter((item) => item !== id);
        next.splice(latest.current.indexOf(id) + by, 0, id);
        change(next);
    };
    // Shown again: last on the page. Hidden: first under the line.
    const toggle = (id) => {
        const on = latest.current.indexOf(id) < latest.current.indexOf(LINE);
        const next = latest.current.filter((item) => item !== id);
        next.splice(next.indexOf(LINE) + (on ? 1 : 0), 0, id);
        change(next);
    };
    const line = list.indexOf(LINE);
    const shown = list.slice(0, line).map((id) => byId.get(id)).filter((row) => row?.trips.length);

    return (
        <>
            {page && shown.length > 0 && (
                <div className="flex flex-wrap gap-1.5 px-3 pt-3" aria-label="Buttons on this page">
                    {["All", ...shown.map((row) => row.item.name)].map((name, index) => (
                        <span key={name} className="rounded-full border px-3 py-1 text-xs font-semibold" style={index ? { borderColor: "rgba(255,255,255,0.2)", color: "#fff" } : { background: "#fff", color: "#000" }}>{name}</span>
                    ))}
                </div>
            )}

            <Reorder.Group as="ol" axis="y" values={list} onReorder={show} className="space-y-2 p-3">
                {list.map((id, index) => (id === LINE ? (
                    <Reorder.Item key={LINE} value={LINE} dragListener={false} className="flex items-center gap-3 py-2 text-xs" style={{ color: "#9CA3AF" }}>
                        <span className="h-px flex-1" style={{ background: "#4B5563" }} />
                        <span className="flex items-center gap-1.5"><EyeOff size={13} aria-hidden="true" />{index === list.length - 1 ? "Drag below this line to hide" : "Hidden on this page"}</span>
                        <span className="h-px flex-1" style={{ background: "#4B5563" }} />
                    </Reorder.Item>
                ) : (
                    byId.has(id) && <Row key={id} row={byId.get(id)} on={index < line} first={index === 0} last={index === list.length - 1} onMove={move} onToggle={toggle} onEdit={onEdit} onDropped={save} />
                )))}
            </Reorder.Group>
            {page && !shown.length && <p className="px-4 pb-4 text-xs" style={{ color: "#9CA3AF" }}>No groups shown here, so visitors see its trips by status: Upcoming, Launched Now…</p>}
            {missing.length > 0 && <p className="px-4 pb-4 text-xs" style={{ color: "#9CA3AF" }}>Not listed, because they have no live trips in {page.name}: {missing.join(", ")}.</p>}
        </>
    );
}

/**
 * A picture of the home page and of each page (Treks, Tours…): its banners on top, then its rows, both arranged by dragging.
 * Without `groups` only the banners. The address keeps the page: ?page=trek, and &banner=new opens the form for a new banner.
 * Backend: /heroes, PUT /groups/home and PUT /groups/page/{tab key}.
 */
export default function PageBoard({ tabs, groups, events = [], onGroups, onTabsMoved, onEdit, onAddGroup }) {
    const [params, setParams] = useSearchParams();
    const { can } = useAccess();
    const key = params.get("page") || "home";
    const open = (next) => setParams((now) => {
        const all = new URLSearchParams(now);
        all.delete("banner");
        if (next === "home") all.delete("page"); else all.set("page", next);
        return all;
    }, { replace: true });
    const [notice, setNotice] = useState(null);
    const [pending, setPending] = useState(0); // saves on their way
    const saving = useRef(Promise.resolve());
    const live = events.filter((event) => event.live);
    const shownGroups = (groups || []).filter((group) => group.visible);
    const pages = tabs.filter((tab) => tab.visible && !tab.menu_only);
    const page = pages.find((tab) => tab.key === key);
    const rows = page ? pageRows(page, shownGroups, live) : homeRows(tabs, shownGroups, live);
    const missing = page ? shownGroups.filter((group) => !rows.some((row) => row.item.id === group.id)).map((group) => group.name) : [];

    // One save at a time, so quick moves can't arrive in the wrong order.
    const save = (shown, hidden) => {
        setPending((count) => count + 1);
        saving.current = saving.current.then(async () => {
            const ref = (id) => { const [kind, number] = id.split(":"); return { kind, id: Number(number) }; };
            const ids = (list) => list.map((id) => (page ? ref(id).id : ref(id)));
            try {
                const { data } = await API.put(page ? `/groups/page/${page.key}` : "/groups/home", { shown: ids(shown), hidden: ids(hidden) });
                onGroups(data.groups);
                if (!page) await onTabsMoved();
                setNotice({ ok: true, text: "Saved. The website shows it within about 5 minutes." });
            } catch (err) {
                setNotice({ ok: false, text: errorText(err, "Couldn't save. Please try again.") });
            }
            setPending((count) => count - 1);
        });
    };
    // Drawn from scratch for another page, and when a row is added or removed.
    const version = `${page?.key || "home"}|${rows.map((row) => row.id).sort().join()}`;

    const choices = [{ key: "home", name: "Home page", Icon: House }, ...pages.map((tab) => ({ key: tab.key, name: tab.name, Icon: iconOf(tab) }))];
    const here = page?.key || "home";

    return (
        <div className="mt-6">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Page to arrange">
                {choices.map((item) => {
                    const on = item.key === here;
                    return (
                        <button key={item.key} type="button" aria-pressed={on} onClick={() => { open(item.key); setNotice(null); }}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm transition-colors ${on ? "border-[#1E4FB4] bg-[#EAF0FB] font-medium text-[#0F3D91]" : "border-[#E3E8F0] bg-white text-[#334155] hover:border-[#1E4FB4]"}`}>
                            {createElement(item.Icon, { size: 15, "aria-hidden": true })}{item.name}
                        </button>
                    );
                })}
            </div>
            <div className="mt-4 overflow-hidden rounded-2xl border border-[#E3E8F0]" style={{ background: "#000" }}>
                <div className="flex items-center gap-1.5 px-3 py-2.5 text-xs" style={{ background: "#1f1f1f", color: "#9CA3AF" }}>
                    {[1, 2, 3].map((dot) => <span key={dot} className="h-2 w-2 rounded-full" style={{ background: "#4B5563" }} />)}
                    <span className="ml-2 truncate">livingtheadventure.in, {page ? page.name : "Home"}</span>
                </div>
                <BannerStrip key={`banners:${here}`} page={here} pages={choices} canEdit={can.path("/admin/heroes")} adding={params.get("banner") === "new"} onAdded={() => open(here)} onNotice={setNotice} />
                {groups && (
                    <>
                        <div className="flex items-center justify-between gap-3 px-3 pt-4">
                            <h3 className="text-sm font-semibold" style={{ color: "#fff" }}>{page ? "Groups below them" : "Rows below them"}</h3>
                            <button type="button" onClick={onAddGroup} className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold" style={{ background: "#fff", color: "#000" }}><Plus size={14} />Add a group</button>
                        </div>
                        <Picture key={version} page={page} rows={rows} missing={missing} idle={!pending} onSave={save} onEdit={onEdit} />
                    </>
                )}
            </div>
            <p role={notice && !notice.ok ? "alert" : "status"} className={`mt-3 min-h-5 text-sm ${!notice ? "text-[#5B6475]" : notice.ok ? "text-[#15803D]" : "text-[#C2362F]"}`}>
                {notice?.text || (!groups ? "" : page ? `Drag the groups into the order you want inside ${page.name}. Other pages keep their own order.` : "Yellow rows are your groups, the others are your tabs. Moving a tab here also moves it in the menu.")}
            </p>
        </div>
    );
}
