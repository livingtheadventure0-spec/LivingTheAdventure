import { createElement, useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Reorder, useDragControls } from "framer-motion";
import { ArrowDown, ArrowUp, ArrowUpToLine, CheckCircle2, EyeOff, GripVertical, Pencil, Plus, Trash2 } from "lucide-react";
import API from "../api";
import { useAccess } from "../access";
import Navbar from "../components/Navbar/NavBar";
import { errorText } from "../components/adminUi";
import TabDialog from "./TabDialog";
import { SHAPES, SITE, iconOf, loadTabs } from "./tabOptions";

/**
 * Tab manager: every tab of the website (Tours, Treks… and added ones such as Camping).
 * The order here is the order of the website's menu and of the rows on its home page.
 * Backend: /tabs (GET /all, POST, PUT /{id}, PUT /order, DELETE /{id}).
 */

const toolClass = "flex h-9 w-9 items-center justify-center rounded-lg text-[#5B6475] hover:bg-[#F3F6FB] hover:text-[#0F3D91] disabled:opacity-30 disabled:hover:bg-transparent";
const counted = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

function Chip({ children }) {
    return <span className="rounded-full bg-[#F3F6FB] px-2.5 py-1 text-xs text-[#334155]">{children}</span>;
}

function TabRow({ tab, index, count, onMove, onEdit, onDelete, onDropped }) {
    const controls = useDragControls();
    const size = tab.poster_size[0].toUpperCase() + tab.poster_size.slice(1);
    return (
        <Reorder.Item value={tab} dragListener={false} dragControls={controls} onDragEnd={onDropped}
            className={`relative flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-[#E3E8F0] bg-white p-3 shadow-sm sm:flex-nowrap sm:p-4 ${tab.visible ? "" : "opacity-70"}`}>
            <button type="button" onPointerDown={(event) => controls.start(event)} tabIndex={-1} aria-hidden="true" title="Drag to move"
                className="hidden cursor-grab touch-none p-1 text-[#94A3B8] hover:text-[#0F3D91] active:cursor-grabbing sm:block"><GripVertical size={18} /></button>
            <span className="w-6 text-center text-sm font-semibold tabular-nums text-[#5B6475]">{index + 1}</span>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF0FB] text-[#1E4FB4]">{createElement(iconOf(tab), { size: 19, "aria-hidden": true })}</span>
            <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-semibold text-[#0F172A]">
                    {tab.name}
                    {!tab.visible && <span className="inline-flex items-center gap-1 rounded-full bg-[#B45309]/10 px-2 py-0.5 text-xs font-medium text-[#B45309]"><EyeOff size={12} />Hidden</span>}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {!tab.menu_only && <Chip>{SHAPES[tab.poster_shape]} · {size}</Chip>}
                    {tab.visible && !tab.menu_only && <Chip>{tab.show_on_home ? "On home page" : "Not on home page"}</Chip>}
                    {tab.visible && <Chip>{tab.show_in_menu ? "In menu" : "Not in menu"}</Chip>}
                    {!tab.menu_only && <Chip>{counted(tab.live_events, "live event")}</Chip>}
                </div>
            </div>
            <div className="ml-auto flex items-center">
                <button type="button" onClick={() => onMove(index, 0)} disabled={index === 0} aria-label={`Move ${tab.name} to the top`} title="Move to the top" className={toolClass}><ArrowUpToLine size={17} /></button>
                <button type="button" onClick={() => onMove(index, index - 1)} disabled={index === 0} aria-label={`Move ${tab.name} up`} title="Move up" className={toolClass}><ArrowUp size={17} /></button>
                <button type="button" onClick={() => onMove(index, index + 1)} disabled={index === count - 1} aria-label={`Move ${tab.name} down`} title="Move down" className={toolClass}><ArrowDown size={17} /></button>
                <button type="button" onClick={() => onEdit(tab)} aria-label={`Edit ${tab.name}`} title="Edit" className={toolClass}><Pencil size={16} /></button>
                {!tab.builtin && <button type="button" onClick={() => onDelete(tab)} aria-label={`Delete ${tab.name}`} title="Delete" className={`${toolClass} hover:text-[#C2362F]`}><Trash2 size={16} /></button>}
            </div>
        </Reorder.Item>
    );
}

export default function TabManagerPage() {
    const [tabs, setTabs] = useState(null);
    const [dialog, setDialog] = useState(null); // { tab } to edit, {} to add
    const [created, setCreated] = useState(null);
    const [notice, setNotice] = useState(null);
    const { can } = useAccess();
    const latest = useRef([]); // the order on screen, for when a drag ends
    const saving = useRef(Promise.resolve());

    const show = useCallback((list) => { latest.current = list; setTabs(list); }, []);
    const load = useCallback(() => loadTabs()
        .then(show)
        .catch((err) => setNotice({ ok: false, text: errorText(err, "Couldn't load the tabs. Please refresh the page.") })), [show]);
    useEffect(() => { load(); }, [load]);

    // One save at a time, so quick clicks can't arrive in the wrong order.
    const saveOrder = () => {
        saving.current = saving.current.then(async () => {
            const ids = latest.current.map((tab) => tab.id);
            try {
                await API.put("/tabs/order", { ids });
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
    const saved = (tab) => {
        const isNew = !dialog.tab;
        show(isNew ? [...latest.current, tab] : latest.current.map((item) => (item.id === tab.id ? tab : item)));
        setCreated(isNew ? tab : null);
        setNotice(isNew ? null : { ok: true, text: `${tab.name} saved. The website shows it within about 5 minutes.` });
        setDialog(null);
    };
    const remove = async (tab) => {
        if (!window.confirm(`Delete the tab "${tab.name}"? Its page will no longer open.`)) return;
        try {
            await API.delete(`/tabs/${tab.id}`);
            show(latest.current.filter((item) => item.id !== tab.id));
            setCreated((now) => (now?.id === tab.id ? null : now));
            setNotice({ ok: true, text: `${tab.name} deleted.` });
        } catch (err) {
            setNotice({ ok: false, text: errorText(err, "Couldn't delete. Please try again.") });
        }
    };

    return (
        <div className="min-h-screen bg-[#F3F6FB]">
            <Navbar />
            <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-[#1E4FB4]">Website</p>
                        <h1 className="mt-1 font-serif text-3xl text-[#0F172A]">Tab manager</h1>
                        <p className="mt-1 max-w-xl text-sm text-[#5B6475]">
                            The tab at the top comes first on the home page and in the menu. Move tabs with the arrows, or drag them.
                        </p>
                    </div>
                    <button type="button" onClick={() => setDialog({})} disabled={!tabs} className="inline-flex items-center gap-2 rounded-xl bg-[#0F3D91] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1E4FB4] disabled:opacity-50">
                        <Plus size={16} />Add a new tab
                    </button>
                </div>

                {notice && (
                    <p role={notice.ok ? "status" : "alert"} className={`mt-5 rounded-xl border px-4 py-3 text-sm ${notice.ok ? "border-[#15803D]/20 bg-[#15803D]/[0.06] text-[#15803D]" : "border-[#C2362F]/20 bg-[#C2362F]/[0.06] text-[#C2362F]"}`}>{notice.text}</p>
                )}

                {created && (
                    <section role="status" className="mt-5 rounded-2xl border border-[#15803D]/25 bg-white p-5">
                        <p className="flex items-center gap-2 font-semibold text-[#0F172A]"><CheckCircle2 size={18} className="text-[#15803D]" />{created.name} is created</p>
                        <p className="mt-1 text-sm text-[#5B6475]">
                            Now add its events. Its row appears on the home page with the first published event.
                            {created.visible && <> Its page: <span className="break-all">{SITE}/explore/{created.key}</span></>}
                        </p>
                        <div className="mt-4 flex flex-wrap gap-2">
                            <Link to={`/admin/events/new?type=${created.key}`} className="rounded-xl bg-[#0F3D91] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1E4FB4]">Add an event</Link>
                            {can.path("/admin/heroes") && <Link to={`/admin/heroes?new=${created.key}`} className="rounded-xl border border-[#E3E8F0] px-4 py-2.5 text-sm font-medium text-[#0F172A] hover:bg-[#F3F6FB]">Add a top banner</Link>}
                            <Link to={`/admin/filters?page=${created.key}`} className="rounded-xl border border-[#E3E8F0] px-4 py-2.5 text-sm font-medium text-[#0F172A] hover:bg-[#F3F6FB]">Add filters</Link>
                        </div>
                        <p className="mt-3 text-xs text-[#5B6475]">Without a banner, the top of the page shows the photos of the tab's events.</p>
                    </section>
                )}

                {tabs ? (
                    <Reorder.Group as="ol" axis="y" values={tabs} onReorder={show} className="mt-6 space-y-2.5">
                        {tabs.map((tab, index) => (
                            <TabRow key={tab.id} tab={tab} index={index} count={tabs.length} onMove={move} onDropped={saveOrder}
                                onEdit={(item) => setDialog({ tab: item })} onDelete={remove} />
                        ))}
                    </Reorder.Group>
                ) : !notice && <div className="mt-6 h-96 animate-pulse rounded-3xl bg-white" />}

                <p className="mt-5 text-xs leading-5 text-[#5B6475]">
                    On phones the bottom bar shows Home and the first three menu tabs; the others are under More.
                </p>
            </main>
            {dialog && <TabDialog key={dialog.tab?.id || "new"} tab={dialog.tab} onClose={() => setDialog(null)} onSaved={saved} />}
        </div>
    );
}
