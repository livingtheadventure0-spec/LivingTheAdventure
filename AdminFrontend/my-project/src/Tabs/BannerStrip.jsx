import { useEffect, useRef, useState } from "react";
import { Reorder, useDragControls } from "framer-motion";
import { ArrowLeft, ArrowRight, Eye, EyeOff, GripVertical, Images, Pencil, Play, Plus } from "lucide-react";
import API from "../api";
import { errorText } from "../components/adminUi";
import BannerDialog from "./BannerDialog";
import OtherBannersDialog from "./OtherBannersDialog";
import { bannersOf, isShown } from "./banners";

const toolClass = "flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-white/15 disabled:opacity-30";

function Card({ banner, place, first, last, canEdit, onMove, onToggle, onEdit, onDropped }) {
    const controls = useDragControls();
    // With a mouse the whole card can be grabbed. With a finger only the dots, so the banners still scroll sideways.
    const grab = (event) => {
        if (!canEdit || event.button || event.target.closest("[data-tools]")) return;
        if (event.pointerType !== "mouse" && !event.target.closest("[data-handle]")) return;
        event.preventDefault();
        controls.start(event);
    };
    const on = isShown(banner);
    return (
        <Reorder.Item as="li" value={banner.id} data-banner={banner.title} dragListener={false} dragControls={controls} onPointerDown={grab} onDragEnd={onDropped}
            whileDrag={{ scale: 1.03, boxShadow: "0 18px 40px -12px rgba(0,0,0,0.9)", zIndex: 5 }}
            className={`relative w-60 shrink-0 select-none overflow-hidden rounded-xl border sm:w-64 ${canEdit ? "cursor-grab active:cursor-grabbing" : ""}`}
            style={{ background: "#141414", borderColor: "rgba(255,255,255,0.16)" }}>
            <div className="relative aspect-video" style={{ background: "#262626", opacity: on ? 1 : 0.4 }}>
                {banner.thumbnail_image_url && <img src={banner.thumbnail_small_url || banner.thumbnail_image_url} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" />}
                <p className="absolute inset-x-0 bottom-0 line-clamp-2 px-3 pb-2 pt-8 text-sm font-semibold leading-5" style={{ color: "#fff", background: "linear-gradient(transparent,rgba(0,0,0,.9))" }}>{banner.title || "Banner"}</p>
            </div>
            <span className="absolute left-2 top-2 flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: "rgba(0,0,0,.7)", color: "#fff" }}>
                {on ? place : <><EyeOff size={12} aria-hidden="true" />Hidden</>}{on && banner.video_url && <Play size={11} aria-label="with a video" />}
            </span>
            {canEdit && (
                <div className="flex items-center justify-between px-1 py-1" style={{ color: "#D1D5DB" }}>
                    <span data-handle aria-hidden="true" title="Drag to move" className="touch-none p-2" style={{ color: "#9CA3AF" }}><GripVertical size={18} /></span>
                    <div data-tools className="flex cursor-default">
                        <button type="button" onClick={() => onMove(banner.id, -1)} disabled={first} aria-label={`Move the banner ${banner.title} earlier`} title="Earlier" className={toolClass}><ArrowLeft size={16} /></button>
                        <button type="button" onClick={() => onMove(banner.id, 1)} disabled={last} aria-label={`Move the banner ${banner.title} later`} title="Later" className={toolClass}><ArrowRight size={16} /></button>
                        <button type="button" onClick={() => onToggle(banner)} aria-label={`${on ? "Hide" : "Show"} the banner ${banner.title}`} title={on ? "Hide" : "Show"} className={toolClass}>{on ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                        <button type="button" onClick={() => onEdit(banner)} aria-label={`Edit the banner ${banner.title}`} title="Edit" className={toolClass}><Pencil size={15} /></button>
                    </div>
                </div>
            )}
        </Reorder.Item>
    );
}

/**
 * The banners at the top of a page (the big moving photos), in order: drag, hide, edit and add.
 * `page`: "home" or a tab's key. `adding`: open the form for a new one at once.
 * Backend: /heroes (GET /, POST /, PUT /order, PUT /{id}, DELETE /{id}).
 */
export default function BannerStrip({ page, pages, canEdit, adding, onAdded, onNotice }) {
    const [banners, setBanners] = useState(null); // of every page
    const [dialog, setDialog] = useState(adding ? {} : null); // { banner } to edit, {} to add, { others: true } to use banners of other pages
    const latest = useRef([]);
    const saving = useRef(Promise.resolve());

    const show = (list) => { latest.current = list; setBanners(list); };
    const load = () => API.get("/heroes/", { params: { skip: 0, limit: 200 } }).then(({ data }) => show(data));
    useEffect(() => {
        load().catch((err) => onNotice({ ok: false, text: errorText(err, "Couldn't load the banners. Please refresh the page.") }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const saved = () => onNotice({ ok: true, text: "Saved. The website shows it within about 5 minutes." });
    // One save at a time, so quick clicks can't arrive in the wrong order.
    const queue = (send) => {
        saving.current = saving.current.then(async () => {
            try {
                await send();
                saved();
            } catch (err) {
                onNotice({ ok: false, text: errorText(err, "Couldn't save. Please try again.") });
                await load().catch(() => { /* the message above already says it */ });
            }
        });
    };

    const list = banners ? bannersOf(banners, page) : [];
    const ids = list.map((banner) => banner.id);
    const order = (next) => show(latest.current.map((banner) => (next.includes(banner.id) ? { ...banner, rank: next.indexOf(banner.id) + 1 } : banner)));
    const saveOrder = () => {
        const now = bannersOf(latest.current, page).map((banner) => banner.id);
        queue(() => API.put("/heroes/order", { ids: now }));
    };
    const move = (id, by) => {
        const now = bannersOf(latest.current, page).map((banner) => banner.id);
        const next = now.filter((item) => item !== id);
        next.splice(now.indexOf(id) + by, 0, id);
        order(next);
        saveOrder();
    };
    const toggle = (banner) => {
        const active = !isShown(banner);
        show(latest.current.map((item) => (item.id === banner.id ? { ...item, active: String(active) } : item)));
        queue(() => API.put(`/heroes/${banner.id}`, { active, status: active ? "published" : "draft" }));
    };
    const close = () => { setDialog(null); onAdded?.(); };
    const nextRank = (key) => Math.max(0, ...bannersOf(latest.current, key).map((banner) => banner.rank || 0)) + 1;

    const places = new Map(list.filter(isShown).map((banner, index) => [banner.id, index + 1]));
    return (
        <section aria-label="Banners" className="px-3 pb-4 pt-3" style={{ background: "linear-gradient(#1f2937,#000)" }}>
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                <h3 className="text-sm font-semibold" style={{ color: "#fff" }}>Banners at the top</h3>
                {canEdit && (
                    <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => setDialog({ others: true })} disabled={!banners} className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold" style={{ borderColor: "rgba(255,255,255,0.4)", color: "#fff" }}>
                            <Images size={14} />From other pages
                        </button>
                        <button type="button" onClick={() => setDialog({})} disabled={!banners} className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold" style={{ background: "#fff", color: "#000" }}>
                            <Plus size={14} />Add a banner
                        </button>
                    </div>
                )}
            </div>
            {!banners && <div className="h-44 animate-pulse rounded-xl" style={{ background: "#262626" }} />}
            {banners && !list.length && (
                <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm" style={{ borderColor: "#4B5563", color: "#D1D5DB" }}>
                    {page === "home" ? "No banners yet. Add one, so the home page has a photo at the top." : "No banners here, so visitors see the photos of this page's trips."}
                </p>
            )}
            {list.length > 0 && (
                <Reorder.Group as="ol" axis="x" values={ids} onReorder={order} layoutScroll className="flex gap-3 overflow-x-auto pb-2">
                    {list.map((banner, index) => (
                        <Card key={banner.id} banner={banner} place={places.get(banner.id)} first={index === 0} last={index === list.length - 1} canEdit={canEdit}
                            onMove={move} onToggle={toggle} onEdit={(item) => setDialog({ banner: item })} onDropped={saveOrder} />
                    ))}
                </Reorder.Group>
            )}
            {dialog?.others && canEdit && (
                <OtherBannersDialog page={page} pages={pages} banners={banners} nextRank={nextRank} onClose={close}
                    onAdded={(added, all) => {
                        show([...latest.current, ...added]);
                        if (all) { saved(); close(); }
                    }} />
            )}
            {dialog && !dialog.others && canEdit && (
                <BannerDialog key={dialog.banner?.id || "new"} banner={dialog.banner} page={page} pages={pages} nextRank={nextRank} onClose={close}
                    onSaved={(banner) => {
                        show(dialog.banner ? latest.current.map((item) => (item.id === banner.id ? banner : item)) : [...latest.current, banner]);
                        saved();
                        close();
                    }}
                    onDeleted={(banner) => {
                        show(latest.current.filter((item) => item.id !== banner.id));
                        onNotice({ ok: true, text: `The banner ${banner.title} is deleted.` });
                        close();
                    }} />
            )}
        </section>
    );
}
