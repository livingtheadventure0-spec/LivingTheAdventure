import { useEffect, useState } from "react";
import { ChevronDown, Trash2 } from "lucide-react";
import API from "../api";
import { Dialog } from "../components/AdminDialog";
import { errorText } from "../components/adminUi";
import ImageUploadField from "../CreateEvent/Imageuploadfield";
import { loadEvents, rememberedEvents } from "../utils/sharedData";
import { Part, Switch } from "./tabParts";
import { counted, inputClass } from "./tabOptions";
import { bannerType, isShown } from "./banners";

const EMPTY = { event_id: "", title: "", thumbnail_image_url: "", video_url: "", description: "", facts: "", kind: "" };

/** What a trip fills in on its banner. */
const fromTrip = (trip) => ({
    title: trip.title || "",
    thumbnail_image_url: trip.poster_horizontal_1_url || trip.cover_image_url || "",
    video_url: trip.promo_video_url || "",
    description: trip.short_description || "",
    kind: "",
    facts: [trip.duration_days ? counted(trip.duration_days, "day") : "", trip.location].filter(Boolean).join("\n"),
});

/** Add or edit a banner: choosing the trip is enough, everything else can be changed. */
export default function BannerDialog({ banner, page, pages, nextRank, onClose, onSaved, onDeleted }) {
    const [trips, setTrips] = useState(() => rememberedEvents() || null);
    const [form, setForm] = useState(() => (banner ? {
        event_id: banner.event_id || "", title: banner.title || "", thumbnail_image_url: banner.thumbnail_image_url || "",
        video_url: banner.video_url || "", description: banner.description || "", facts: (banner.details || []).join("\n"),
        kind: (banner.genres || []).join("\n"),
    } : EMPTY));
    const [place, setPlace] = useState(page);
    const [shown, setShown] = useState(banner ? isShown(banner) : true);
    const [more, setMore] = useState(false);
    const [busy, setBusy] = useState("");
    const [error, setError] = useState("");
    const set = (key) => (value) => setForm((now) => ({ ...now, [key]: value }));

    useEffect(() => {
        let active = true;
        loadEvents().then((list) => { if (active) setTrips(list); })
            .catch(() => { if (active) setTrips((now) => now || []); });
        return () => { active = false; };
    }, []);

    const chooseTrip = (id) => {
        setError("");
        const before = trips.find((trip) => trip.event_id === form.event_id);
        const trip = trips.find((item) => item.event_id === id);
        const old = before ? fromTrip(before) : EMPTY;
        const next = trip ? fromTrip(trip) : EMPTY;
        // Only what the team hasn't typed or uploaded itself.
        setForm((now) => Object.fromEntries(Object.keys(now).map((key) => [
            key, key === "event_id" ? id : !now[key] || now[key] === old[key] ? next[key] : now[key],
        ])));
    };

    const save = async (event) => {
        event.preventDefault();
        if (!form.event_id) { setError("Choose the trip this banner opens."); return; }
        if (!form.title.trim()) { setMore(true); setError("Give the banner a name."); return; }
        if (!form.thumbnail_image_url) { setMore(true); setError("Add a photo for this banner."); return; }
        setBusy("save");
        setError("");
        const payload = {
            event_id: form.event_id, title: form.title.trim(), thumbnail_image_url: form.thumbnail_image_url, video_url: form.video_url || null,
            description: form.description.trim() || null, details: form.facts.split("\n").map((line) => line.trim()).filter(Boolean),
            genres: form.kind.split("\n").map((line) => line.trim()).filter(Boolean),
            active: shown, status: shown ? "published" : "draft",
            ...(!banner || place !== page ? { hero_type: bannerType(place), rank: nextRank(place) } : {}),
        };
        try {
            const { data } = banner ? await API.put(`/heroes/${banner.id}`, payload) : await API.post("/heroes/", payload);
            onSaved(data);
        } catch (err) {
            setError(errorText(err, "Couldn't save. Please try again."));
            setBusy("");
        }
    };
    const remove = async () => {
        if (!window.confirm(`Delete the banner "${banner.title}"? The trip stays on the website.`)) return;
        setBusy("delete");
        setError("");
        try {
            await API.delete(`/heroes/${banner.id}`);
            onDeleted(banner);
        } catch (err) {
            setError(errorText(err, "Couldn't delete. Please try again."));
            setBusy("");
        }
    };

    return (
        <Dialog title={banner ? "Edit banner" : "Add a banner"} onClose={onClose} wide>
            <form onSubmit={save} className="space-y-5">
                <Part title="Which trip" hint="Its photo, video and name fill in by themselves.">
                    <select value={form.event_id} onChange={(e) => chooseTrip(e.target.value)} disabled={!trips} aria-label="Which trip" className={inputClass}>
                        <option value="">{trips ? "Choose a trip" : "Loading trips…"}</option>
                        {(trips || []).map((trip) => <option key={trip.event_id} value={trip.event_id}>{trip.title}</option>)}
                        {trips && form.event_id && !trips.some((trip) => trip.event_id === form.event_id) && <option value={form.event_id}>A trip that isn't live now</option>}
                    </select>
                </Part>

                {form.thumbnail_image_url && (
                    <div className="relative aspect-[16/7] overflow-hidden rounded-2xl" style={{ background: "#000" }}>
                        <img src={form.thumbnail_image_url} alt="Banner preview" className="h-full w-full object-cover" />
                        <p className="absolute inset-x-0 bottom-0 px-4 pb-3 pt-10 text-lg font-semibold" style={{ color: "#fff", background: "linear-gradient(transparent,rgba(0,0,0,.85))" }}>{form.title}</p>
                    </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                    <Part title="Page">
                        <select value={place} onChange={(e) => setPlace(e.target.value)} aria-label="Page" className={inputClass}>
                            {pages.map((item) => <option key={item.key} value={item.key}>{item.name}</option>)}
                        </select>
                    </Part>
                    <div className="sm:pt-6"><Switch checked={shown} onChange={setShown} label="Show on the website" hint={shown ? "Visitors can see this banner." : "Hidden from visitors."} /></div>
                </div>

                <div className="rounded-xl border border-[#E3E8F0]">
                    <button type="button" onClick={() => setMore((now) => !now)} aria-expanded={more} className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium text-[#0F172A]">
                        Change the name, photo, video or text
                        <ChevronDown size={17} aria-hidden="true" className={`transition-transform ${more ? "rotate-180" : ""}`} />
                    </button>
                    {more && (
                        <div className="space-y-5 border-t border-[#E3E8F0] p-4">
                            <Part title="Name on the banner"><input value={form.title} onChange={(e) => set("title")(e.target.value)} aria-label="Name on the banner" className={inputClass} /></Part>
                            <div className="grid gap-4 sm:grid-cols-2">
                                <ImageUploadField label="Photo" folder="hero" value={form.thumbnail_image_url} onChange={set("thumbnail_image_url")} kind="image" />
                                <ImageUploadField label="Video (optional)" folder="promo_video" value={form.video_url} onChange={set("video_url")} accept="video/mp4,video/webm" kind="video" />
                            </div>
                            <Part title="Text"><textarea rows={3} value={form.description} onChange={(e) => set("description")(e.target.value)} aria-label="Text" className={inputClass} /></Part>
                            <Part title="Small facts" hint="One on each line, such as 2 days."><textarea rows={3} value={form.facts} onChange={(e) => set("facts")(e.target.value)} aria-label="Small facts" className={inputClass} /></Part>
                            <Part title="Line above the button" hint="Such as High Endurance Trek. One on each line."><textarea rows={2} value={form.kind} onChange={(e) => set("kind")(e.target.value)} aria-label="Line above the button" className={inputClass} /></Part>
                        </div>
                    )}
                </div>

                {error && <p role="alert" className="rounded-xl border border-[#C2362F]/20 bg-[#C2362F]/[0.06] px-4 py-2.5 text-sm text-[#C2362F]">{error}</p>}

                {banner && (
                    <button type="button" onClick={remove} disabled={Boolean(busy)} className="inline-flex items-center gap-2 text-sm font-medium text-[#C2362F] hover:underline">
                        <Trash2 size={15} />{busy === "delete" ? "Deleting…" : "Delete this banner"}
                    </button>
                )}
                <div className="bk-dialog-footer flex justify-end gap-2">
                    <button type="button" onClick={onClose} className="inline-flex items-center rounded-xl border border-[#E3E8F0] px-4 py-2.5 text-sm font-medium text-[#0F172A] hover:bg-[#F3F6FB]">Cancel</button>
                    <button type="submit" disabled={Boolean(busy)} className="inline-flex items-center rounded-xl bg-[#0F3D91] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1E4FB4]">
                        {busy === "save" ? "Saving…" : banner ? "Save" : "Add banner"}
                    </button>
                </div>
            </form>
        </Dialog>
    );
}
