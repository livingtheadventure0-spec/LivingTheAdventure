import { useState } from "react";
import { Check } from "lucide-react";
import API from "../api";
import { Dialog } from "../components/AdminDialog";
import { errorText } from "../components/adminUi";
import { chosen, counted } from "./tabOptions";
import { bannerType, bannersOf } from "./banners";

/** Tick banners of other pages to show them on this page too. Each becomes a banner of this page, with its own order, and the other page keeps its own. */
export default function OtherBannersDialog({ page, pages, banners, nextRank, onClose, onAdded }) {
    const [ticked, setTicked] = useState([]); // in the order they were ticked
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const here = new Set(bannersOf(banners, page).map((banner) => banner.event_id));
    const others = pages.filter((item) => item.key !== page)
        .map((item) => ({ ...item, banners: bannersOf(banners, item.key) }))
        .filter((item) => item.banners.length);
    const name = pages.find((item) => item.key === page)?.name;
    const toggle = (banner) => setTicked((now) => (now.includes(banner) ? now.filter((item) => item !== banner) : [...now, banner]));

    const save = async () => {
        setSaving(true);
        setError("");
        const added = [];
        try {
            for (const banner of ticked) {
                const { data } = await API.post("/heroes/", {
                    event_id: banner.event_id, title: banner.title, thumbnail_image_url: banner.thumbnail_image_url || null, video_url: banner.video_url || null,
                    description: banner.description, details: banner.details || [], genres: banner.genres || [],
                    hero_type: bannerType(page), rank: nextRank(page) + added.length, active: true, status: "published",
                });
                added.push(data);
            }
            onAdded(added, true);
        } catch (err) {
            // Those already added stay, and are no longer ticked.
            onAdded(added, false);
            setTicked((now) => now.slice(added.length));
            setError(errorText(err, "Couldn't add them all. Please try again."));
            setSaving(false);
        }
    };

    return (
        <Dialog title={`Use banners from other pages on ${name}`} onClose={onClose} wide>
            <p className="text-sm text-[#5B6475]">Tick the ones to show here too. They also stay on their own page.</p>
            {!others.length && <p className="mt-4 rounded-xl border border-dashed border-[#CBD5E1] px-4 py-8 text-center text-sm text-[#5B6475]">Other pages have no banners yet.</p>}
            {others.map((item) => (
                <section key={item.key} aria-label={item.name} className="mt-5">
                    <h3 className="mb-2 text-sm font-semibold text-[#0F172A]">{item.name}</h3>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        {item.banners.map((banner) => {
                            const already = here.has(banner.event_id);
                            // The same trip can have a banner on two pages: one of them is enough.
                            const same = !ticked.includes(banner) && ticked.some((other) => other.event_id === banner.event_id);
                            const on = ticked.includes(banner);
                            return (
                                <button key={banner.id} type="button" role="checkbox" aria-checked={on} disabled={already || same || saving} onClick={() => toggle(banner)}
                                    className={`overflow-hidden rounded-xl border-2 text-left transition-colors disabled:opacity-50 ${chosen(on)}`}>
                                    <span className="relative block aspect-video bg-[#0F172A]/10">
                                        {banner.thumbnail_image_url && <img src={banner.thumbnail_small_url || banner.thumbnail_image_url} alt="" loading="lazy" className="h-full w-full object-cover" />}
                                        {on && <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full" style={{ background: "#1E4FB4", color: "#fff" }}><Check size={15} aria-hidden="true" /></span>}
                                    </span>
                                    <span className="block px-2.5 py-2 text-xs font-medium leading-5">
                                        {banner.title}
                                        {(already || same) && <span className="block font-normal text-[#5B6475]">{already ? "Already on this page" : "Ticked above or below"}</span>}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </section>
            ))}
            {error && <p role="alert" className="mt-4 rounded-xl border border-[#C2362F]/20 bg-[#C2362F]/[0.06] px-4 py-2.5 text-sm text-[#C2362F]">{error}</p>}
            <div className="bk-dialog-footer mt-5 flex justify-end gap-2">
                <button type="button" onClick={onClose} className="inline-flex items-center rounded-xl border border-[#E3E8F0] px-4 py-2.5 text-sm font-medium text-[#0F172A] hover:bg-[#F3F6FB]">Cancel</button>
                <button type="button" onClick={save} disabled={!ticked.length || saving} className="inline-flex items-center rounded-xl bg-[#0F3D91] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1E4FB4]">
                    {saving ? "Adding…" : ticked.length ? `Add ${counted(ticked.length, "banner")}` : "Add"}
                </button>
            </div>
        </Dialog>
    );
}
