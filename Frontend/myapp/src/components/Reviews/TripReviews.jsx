import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { FaChevronLeft, FaChevronRight, FaStar, FaTimes } from "react-icons/fa";
import { fetchTripReviews } from "./reviewsApi.js";

/**
 * Trip page: approved reviews, the average rating and traveller photos.
 * Shows nothing until a trip has at least one approved review.
 */

const FIRST = 4;

function Stars({ value, size = "text-sm" }) {
    return (
        <span className="inline-flex items-center gap-0.5" aria-label={`${value} out of 5 stars`}>
            {[1, 2, 3, 4, 5].map((n) => (
                <FaStar key={n} aria-hidden="true" className={`${size} ${n <= Math.round(value) ? "text-amber-300" : "text-white/15"}`} />
            ))}
        </span>
    );
}

const travelled = (value) => {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : `Travelled ${d.toLocaleDateString("en-IN", { month: "short", year: "numeric" })}`;
};

function Lightbox({ photos, start, onClose }) {
    const [index, setIndex] = useState(start);
    const photo = photos[index];
    const go = (step) => setIndex((i) => (i + step + photos.length) % photos.length);

    useEffect(() => {
        const onKey = (e) => {
            if (e.key === "Escape") onClose();
            if (e.key === "ArrowRight") setIndex((i) => (i + 1) % photos.length);
            if (e.key === "ArrowLeft") setIndex((i) => (i - 1 + photos.length) % photos.length);
        };
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        window.addEventListener("keydown", onKey);
        return () => { document.body.style.overflow = overflow; window.removeEventListener("keydown", onKey); };
    }, [onClose, photos.length]);

    return createPortal(
        <div role="dialog" aria-modal="true" aria-label="Traveller photos" className="fixed inset-0 z-[100] flex flex-col bg-black" onClick={onClose}>
            <div className="flex items-center justify-between px-4 py-3 text-sm text-gray-300" onClick={(e) => e.stopPropagation()}>
                <span>{index + 1} / {photos.length}{photo.name ? ` · by ${photo.name}` : ""}</span>
                <button type="button" onClick={onClose} aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white"><FaTimes /></button>
            </div>
            <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-6" onClick={(e) => e.stopPropagation()}>
                <img src={photo.url} alt={`Traveller photo ${index + 1}`} className="max-h-full max-w-full rounded-lg object-contain" />
                {photos.length > 1 && (
                    <>
                        <button type="button" onClick={() => go(-1)} aria-label="Previous photo" className="absolute left-2 flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white sm:left-6"><FaChevronLeft /></button>
                        <button type="button" onClick={() => go(1)} aria-label="Next photo" className="absolute right-2 flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white sm:right-6"><FaChevronRight /></button>
                    </>
                )}
            </div>
        </div>,
        document.body,
    );
}

function ReviewCard({ r, onPhoto }) {
    const [more, setMore] = useState(false);
    const long = (r.text || "").length > 280;
    return (
        <article className="flex min-w-0 flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <div className="flex items-center gap-3">
                <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-300/15 font-semibold text-amber-200">{(r.name || "T")[0]}</span>
                <div className="min-w-0">
                    <p className="truncate font-semibold text-white">{r.name}</p>
                    <p className="text-xs text-gray-500">{travelled(r.trip_start || r.created_at)}</p>
                </div>
                <span className="ml-auto shrink-0"><Stars value={r.rating} /></span>
            </div>
            {r.text && (
                <div>
                    <p className={`whitespace-pre-line text-sm leading-relaxed text-gray-300 ${long && !more ? "line-clamp-5" : ""}`}>{r.text}</p>
                    {long && (
                        <button type="button" onClick={() => setMore((v) => !v)} className="mt-1 text-xs font-semibold text-white underline-offset-4 hover:underline">
                            {more ? "Show less" : "Read more"}
                        </button>
                    )}
                </div>
            )}
            {r.photos?.length > 0 && (
                <div className="flex gap-2 overflow-x-auto [scrollbar-width:none]">
                    {r.photos.map((p, i) => (
                        <button key={p.url} type="button" onClick={() => onPhoto(r.photos.map((x) => ({ url: x.url, name: r.name })), i)} className="h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70" aria-label={`Open photo ${i + 1} from ${r.name}`}>
                            <img src={p.webp || p.url} alt="" loading="lazy" className="h-full w-full object-cover" />
                        </button>
                    ))}
                </div>
            )}
            {r.reply && (
                <div className="rounded-xl border-l-2 border-amber-300/60 bg-white/[0.04] px-4 py-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-200">Reply from Living The Adventure</p>
                    <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-gray-300">{r.reply}</p>
                </div>
            )}
        </article>
    );
}

export default function TripReviews({ eventId }) {
    const [data, setData] = useState(null);
    const [all, setAll] = useState(false);
    const [box, setBox] = useState(null); // { photos, start }

    useEffect(() => {
        if (!eventId) return undefined;
        let active = true;
        fetchTripReviews(eventId).then((d) => { if (active) setData(d); }).catch(() => {});
        return () => { active = false; };
    }, [eventId]);

    if (!data || !data.count) return null;
    const reviews = all ? data.reviews : data.reviews.slice(0, FIRST);

    return (
        <section id="reviews" aria-labelledby="reviews-title" className="scroll-mt-24 bg-neutral-950 py-12 sm:py-16">
            <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
                <h2 id="reviews-title" className="text-2xl font-semibold text-white md:text-3xl">What travellers say</h2>

                <div className="mt-6 grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-10">
                    {/* Summary */}
                    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 lg:self-start">
                        <div className="flex items-center gap-4">
                            <p className="text-5xl font-semibold tabular-nums text-white">{data.average.toFixed(1)}</p>
                            <div>
                                <Stars value={data.average} size="text-base" />
                                <p className="mt-1 text-sm text-gray-400">{data.count} {data.count === 1 ? "review" : "reviews"}</p>
                            </div>
                        </div>
                        <ul className="mt-5 space-y-1.5">
                            {["5", "4", "3", "2", "1"].map((n) => {
                                const c = data.breakdown?.[n] || 0;
                                return (
                                    <li key={n} className="flex items-center gap-3 text-xs text-gray-400">
                                        <span className="w-3 tabular-nums">{n}</span>
                                        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                                            <span className="block h-full rounded-full bg-amber-300" style={{ width: `${(c / data.count) * 100}%` }} />
                                        </span>
                                        <span className="w-5 text-right tabular-nums">{c}</span>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>

                    <div className="min-w-0 space-y-6">
                        {data.photos?.length > 0 && (
                            <div>
                                <p className="mb-2 text-sm font-medium text-gray-300">Photos from travellers</p>
                                <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0">
                                    {data.photos.map((p, i) => (
                                        <button key={p.url} type="button" onClick={() => setBox({ photos: data.photos, start: i })} className="h-28 w-28 shrink-0 overflow-hidden rounded-xl bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 sm:h-36 sm:w-36" aria-label={`Open traveller photo ${i + 1}`}>
                                            <img src={p.webp || p.url} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-300 hover:scale-105" />
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        <div className="grid gap-4 md:grid-cols-2">
                            {reviews.map((r) => <ReviewCard key={r.id} r={r} onPhoto={(photos, start) => setBox({ photos, start })} />)}
                        </div>
                        {data.reviews.length > FIRST && (
                            <button type="button" onClick={() => setAll((v) => !v)} className="rounded-full border border-white/20 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/10">
                                {all ? "Show fewer" : `Show all ${data.reviews.length} reviews`}
                            </button>
                        )}
                    </div>
                </div>
            </div>
            {box && <Lightbox photos={box.photos} start={box.start} onClose={() => setBox(null)} />}
        </section>
    );
}
