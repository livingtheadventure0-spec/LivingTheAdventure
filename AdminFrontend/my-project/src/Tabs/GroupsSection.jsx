import { useCallback, useEffect, useRef, useState } from "react";
import { Reorder, useDragControls } from "framer-motion";
import { ArrowDown, ArrowUp, CalendarClock, ExternalLink, EyeOff, GripVertical, MapPinned, Pencil, Plus, Trash2 } from "lucide-react";
import API from "../api";
import { errorText } from "../components/adminUi";
import GroupDialog from "./GroupDialog";
import { Chip } from "./tabParts";
import { SITE, counted, toolClass } from "./tabOptions";

const orderOf = (list) => list.map((group) => group.id).join();

function GroupRow({ group, live, index, count, onMove, onEdit, onDelete, onDropped }) {
    const controls = useDragControls();
    // With a mouse the whole row can be grabbed. With a finger only the dots, so the page still scrolls.
    const grab = (event) => {
        if (event.button || event.target.closest("[data-tools]")) return;
        if (event.pointerType !== "mouse" && !event.target.closest("[data-handle]")) return;
        event.preventDefault();
        controls.start(event);
    };
    const Icon = group.kind === "dates" ? CalendarClock : MapPinned;
    return (
        <Reorder.Item value={group} dragListener={false} dragControls={controls} onPointerDown={grab} onDragEnd={onDropped}
            whileDrag={{ scale: 1.02, boxShadow: "0 18px 40px -12px rgba(0,0,0,0.55)" }}
            className={`relative flex cursor-grab select-none flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-[#E3E8F0] bg-white p-3 shadow-sm hover:border-[#1E4FB4] active:cursor-grabbing sm:flex-nowrap sm:p-4 ${group.visible ? "" : "opacity-70"}`}>
            <span data-handle aria-hidden="true" title="Drag to move" className="-m-1 touch-none p-2 text-[#5B6475]"><GripVertical size={20} /></span>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF0FB] text-[#1E4FB4]"><Icon size={19} aria-hidden="true" /></span>
            <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-semibold text-[#0F172A]">
                    {group.name}
                    {!group.visible && <span className="inline-flex items-center gap-1 rounded-full bg-[#B45309]/10 px-2 py-0.5 text-xs font-medium text-[#B45309]"><EyeOff size={12} />Hidden</span>}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <Chip>{group.kind === "dates" ? "Fills itself: trips with a date" : counted(live, "live trip")}</Chip>
                    {group.visible && <Chip>{group.show_on_home ? `Home page, ${group.home_place === "top" ? "above" : "below"} the tabs` : "Not on home page"}</Chip>}
                    {group.visible && <Chip>{group.show_on_pages ? "Inside pages" : "Not inside pages"}</Chip>}
                </div>
            </div>
            <div data-tools className="flex w-full cursor-default items-center justify-end sm:ml-auto sm:w-auto">
                {group.visible && <a href={`${SITE}/explore/${group.key}`} target="_blank" rel="noreferrer" aria-label={`Open ${group.name} on the website`} title="Open on the website" className={toolClass}><ExternalLink size={16} /></a>}
                <button type="button" onClick={() => onMove(index, index - 1)} disabled={index === 0} aria-label={`Move ${group.name} up`} title="Move up" className={toolClass}><ArrowUp size={17} /></button>
                <button type="button" onClick={() => onMove(index, index + 1)} disabled={index === count - 1} aria-label={`Move ${group.name} down`} title="Move down" className={toolClass}><ArrowDown size={17} /></button>
                <button type="button" onClick={() => onEdit(group)} aria-label={`Edit ${group.name}`} title="Edit" className={toolClass}><Pencil size={16} /></button>
                <button type="button" onClick={() => onDelete(group)} aria-label={`Delete ${group.name}`} title="Delete" className={`${toolClass} hover:text-[#C2362F]`}><Trash2 size={16} /></button>
            </div>
        </Reorder.Item>
    );
}

/**
 * Groups of trips the team makes itself: Near Pune, Sahyadri, Upcoming events…
 * Each is a row on the home page, a button inside the pages (Treks, Tours…), or both.
 * Backend: /groups (GET /all, POST, PUT /{id}, PUT /order, DELETE /{id}).
 */
export default function GroupsSection() {
    const [groups, setGroups] = useState(null);
    const [events, setEvents] = useState([]);
    const [dialog, setDialog] = useState(null); // { group } to edit, {} to add
    const [notice, setNotice] = useState(null);
    const latest = useRef([]); // the order on screen, for when a drag ends
    const saving = useRef(Promise.resolve());
    const savedOrder = useRef("");

    const show = useCallback((list) => { latest.current = list; setGroups(list); }, []);
    const load = useCallback(() => API.get("/groups/all")
        .then(({ data }) => { savedOrder.current = orderOf(data.groups); setEvents(data.events); show(data.groups); })
        .catch((err) => setNotice({ ok: false, text: errorText(err, "Couldn't load your groups. Please refresh the page.") })), [show]);
    useEffect(() => { load(); }, [load]);

    // One save at a time, so quick clicks can't arrive in the wrong order.
    const saveOrder = () => {
        saving.current = saving.current.then(async () => {
            const ids = latest.current.map((group) => group.id);
            if (ids.join() === savedOrder.current) return;
            try {
                await API.put("/groups/order", { ids });
                savedOrder.current = ids.join();
                setNotice({ ok: true, text: "Order saved. The website shows it within about 5 minutes." });
            } catch (err) {
                setNotice({ ok: false, text: errorText(err, "Couldn't save the order. Please try again.") });
                await load();
            }
        });
    };
    const move = (from, to) => {
        const list = [...latest.current];
        list.splice(to, 0, ...list.splice(from, 1));
        show(list);
        saveOrder();
    };
    const saved = (group) => {
        const isNew = !dialog.group;
        const list = isNew ? [...latest.current, group] : latest.current.map((item) => (item.id === group.id ? group : item));
        if (isNew) savedOrder.current = orderOf(list);
        show(list);
        setNotice({ ok: true, text: `${group.name} saved. The website shows it within about 5 minutes.` });
        setDialog(null);
    };
    const remove = async (group) => {
        if (!window.confirm(`Delete the group "${group.name}"? Its trips stay on the website.`)) return;
        try {
            await API.delete(`/groups/${group.id}`);
            const list = latest.current.filter((item) => item.id !== group.id);
            savedOrder.current = orderOf(list);
            show(list);
            setNotice({ ok: true, text: `${group.name} deleted. Its trips are still on the website.` });
        } catch (err) {
            setNotice({ ok: false, text: errorText(err, "Couldn't delete. Please try again.") });
        }
    };

    const live = new Set(events.filter((event) => event.live).map((event) => event.id));

    return (
        <section aria-labelledby="groups-title" className="mt-12 border-t border-[#E3E8F0] pt-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h2 id="groups-title" className="font-serif text-2xl text-[#0F172A]">Your groups</h2>
                    <p className="mt-1 max-w-xl text-sm text-[#5B6475]">
                        Make any group you like, such as Near Pune, Sahyadri or Himalayas, and tick its trips. It becomes a row on the home page, a button inside Treks, Tours and the other pages, or both.
                    </p>
                </div>
                <button type="button" onClick={() => setDialog({})} disabled={!groups} className="inline-flex items-center gap-2 rounded-xl bg-[#0F3D91] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1E4FB4] disabled:opacity-50">
                    <Plus size={16} />Add a group
                </button>
            </div>

            {notice && (
                <p role={notice.ok ? "status" : "alert"} className={`mt-5 rounded-xl border px-4 py-3 text-sm ${notice.ok ? "border-[#15803D]/20 bg-[#15803D]/[0.06] text-[#15803D]" : "border-[#C2362F]/20 bg-[#C2362F]/[0.06] text-[#C2362F]"}`}>{notice.text}</p>
            )}

            {groups?.length > 0 && (
                <Reorder.Group as="ol" axis="y" values={groups} onReorder={show} className="mt-6 space-y-2.5">
                    {groups.map((group, index) => (
                        <GroupRow key={group.id} group={group} live={group.event_ids.filter((id) => live.has(id)).length} index={index} count={groups.length}
                            onMove={move} onDropped={saveOrder} onEdit={(item) => setDialog({ group: item })} onDelete={remove} />
                    ))}
                </Reorder.Group>
            )}
            {groups?.length === 0 && (
                <p className="mt-6 rounded-2xl border border-dashed border-[#CBD5E1] px-4 py-6 text-center text-sm text-[#5B6475]">No groups yet. Pages show their trips by status until you add one.</p>
            )}
            {!groups && !notice && <div className="mt-6 h-40 animate-pulse rounded-3xl bg-white" />}
            {groups?.length > 0 && <p className="mt-4 text-xs leading-5 text-[#5B6475]">A group with no live trips stays hidden from visitors until you add one.</p>}

            {dialog && <GroupDialog key={dialog.group?.id || "new"} group={dialog.group} events={events} onClose={() => setDialog(null)} onSaved={saved} />}
        </section>
    );
}
