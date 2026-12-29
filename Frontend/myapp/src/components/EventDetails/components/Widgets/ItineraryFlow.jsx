import React, { useEffect, useRef, useState } from "react";
import { FaChevronLeft, FaChevronRight, FaTimes, FaImages, FaExpand, FaRegStickyNote } from "react-icons/fa";
import Photo from "../../../Common/Photo.jsx";

function formatActivity(activity) {
    if (typeof activity === "string" || typeof activity === "number") return String(activity);
    if (!activity || typeof activity !== "object") return "";
    const time = activity.time || activity.start_time || "";
    const description = activity.activity || activity.description || activity.title || activity.name || "";
    return [time, description].filter(Boolean).join(" — ");
}

function normalizeItinerary(value) {
    if (Array.isArray(value)) return value;
    if (typeof value !== "string" || !value.trim()) return [];

    try {
        const parsed = JSON.parse(value);
        if (Array.isArray(parsed)) return parsed;
    } catch {
        // Older events store itinerary as plain text.
    }

    return value
        .split(/[;,]\s*|\n+/)
        .map((item) => item.trim())
        .filter(Boolean)
        .map((title, index) => ({ day: index + 1, title, description: "" }));
}

const hasPlan = (day) => Boolean(day && (typeof day !== "object" || day.title || day.description || day.activities?.length));

/** The days to show. A date's own plan replaces the event's; if it has only notes, they are added to the event's days. */
function daysToShow(itinerary, mainItinerary) {
    const days = normalizeItinerary(itinerary);
    const main = normalizeItinerary(mainItinerary);
    if (!days.length || !main.length || days.some(hasPlan)) return days;
    const noteOf = new Map(days.map((day) => [Number(day.day), day.note]));
    return main.map((day, index) => {
        const note = noteOf.get(index + 1);
        return note ? { ...day, note: [day.note, note].filter(Boolean).join("\n") } : day;
    });
}

/** Locks page scroll while a full-screen dialog is open. */
function useScrollLock() {
    useEffect(() => {
        const previous = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => { document.body.style.overflow = previous; };
    }, []);
}

/** One big feature photo plus smaller tiles; the last tile shows how many more there are. */
function PhotoMosaic({ images, tall, onOpen, onShowAll }) {
    const shown = images.slice(0, 5);
    const extra = images.length - shown.length;
    // Grid is 2 cols x 4 rows on phones (and in the narrow column next to the itinerary),
    // 4 cols x 2 rows on tablets / wide layouts. The first photo is always the big one.
    const tileClass = (index) => {
        const n = shown.length;
        if (n === 1) return "col-span-2 row-span-4 sm:col-span-4 sm:row-span-2";
        if (index === 0 || n === 2) return "col-span-2 row-span-2";
        if (n === 3) return "row-span-2";
        if (n === 4 && index === 3) return "col-span-2";
        return "";
    };
    const grid = tall
        ? "grid-cols-2 grid-rows-4 sm:grid-cols-4 sm:grid-rows-2 lg:grid-cols-2 lg:grid-rows-4 h-[30rem] sm:h-[26rem] lg:h-[38.5rem]"
        : "grid-cols-2 grid-rows-4 sm:grid-cols-4 sm:grid-rows-2 h-[30rem] sm:h-[28rem]";
    const narrowFix = tall ? (index) => (shown.length === 3 && index > 0 ? "lg:row-span-2" : "") : () => "";

    return (
        <div className="min-w-0">
            <div className="mb-4 flex items-end justify-between gap-3">
                <div>
                    <h3 className="text-base font-semibold text-white sm:text-lg">Moments from past batches</h3>
                    <p className="mt-0.5 text-xs text-neutral-400 sm:text-sm">Real photos from our trips</p>
                </div>
                <button
                    type="button"
                    onClick={onShowAll}
                    className="inline-flex shrink-0 items-center gap-2 rounded-full border border-white/15 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:border-white hover:bg-white hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:text-sm"
                >
                    <FaImages aria-hidden="true" />
                    All {images.length} photos
                </button>
            </div>

            <div className={`grid gap-2 sm:gap-3 ${grid}`}>
                {shown.map((url, index) => {
                    const isLast = index === shown.length - 1 && extra > 0;
                    return (
                        <button
                            key={url}
                            type="button"
                            onClick={() => (isLast ? onShowAll() : onOpen(index))}
                            aria-label={isLast ? `See all ${images.length} photos` : `Open photo ${index + 1} of ${images.length}`}
                            className={`group relative min-h-0 min-w-0 overflow-hidden rounded-2xl bg-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${tileClass(index)} ${narrowFix(index)}`}
                        >
                            <Photo
                                src={url}
                                alt={`Event photo ${index + 1}`}
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                            />
                            <span className="pointer-events-none absolute inset-0 bg-black/0 transition-colors duration-300 group-hover:bg-black/15" />
                            {!isLast && (
                                <span className="pointer-events-none absolute bottom-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-xs text-white opacity-0 backdrop-blur-sm transition-opacity duration-300 group-hover:opacity-100">
                                    <FaExpand aria-hidden="true" />
                                </span>
                            )}
                            {isLast && (
                                <span className="absolute inset-0 flex flex-col items-center justify-center bg-black/55 text-white backdrop-blur-[2px] transition-colors group-hover:bg-black/45">
                                    <span className="text-2xl font-semibold leading-none">+{extra}</span>
                                    <span className="mt-1 text-xs font-medium">more photos</span>
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

/** "All photos" sheet: every photo in its natural shape, in columns. */
function AllPhotos({ images, onClose, onOpen }) {
    useScrollLock();
    useEffect(() => {
        const onKey = (event) => { if (event.key === "Escape") onClose(); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);

    return (
        <div className="ui-fade fixed inset-0 z-[100] overflow-y-auto bg-neutral-950" role="dialog" aria-modal="true" aria-labelledby="event-gallery-title">
            <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-white/10 bg-neutral-950/90 px-4 py-3 backdrop-blur sm:px-8">
                <div>
                    <h3 id="event-gallery-title" className="text-base font-semibold text-white sm:text-lg">Photo gallery</h3>
                    <p className="text-xs text-neutral-400 sm:text-sm">{images.length} photos · tap any photo to view it full screen</p>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close gallery"
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                    <FaTimes aria-hidden="true" />
                </button>
            </header>
            <div className="mx-auto max-w-6xl columns-2 gap-3 px-4 py-6 sm:columns-3 sm:gap-4 sm:px-8">
                {images.map((url, index) => (
                    <button
                        key={url}
                        type="button"
                        onClick={() => onOpen(index)}
                        aria-label={`Open photo ${index + 1}`}
                        className="group relative mb-3 block w-full overflow-hidden rounded-xl bg-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:mb-4"
                    >
                        <Photo
                            src={url}
                            alt={`Event photo ${index + 1}`}
                            loading="lazy"
                            decoding="async"
                            className="w-full transition-transform duration-500 group-hover:scale-[1.03]"
                        />
                    </button>
                ))}
            </div>
        </div>
    );
}

/** Full-screen photo viewer: arrows, keyboard, swipe and a thumbnail strip. */
function PhotoViewer({ images, index, onChange, onClose }) {
    useScrollLock();
    const touchStart = useRef(null);
    const thumbsRef = useRef(null);
    const count = images.length;
    const go = (step) => onChange((index + step + count) % count);

    useEffect(() => {
        const onKey = (event) => {
            if (event.key === "Escape") onClose();
            if (event.key === "ArrowRight") onChange((index + 1) % count);
            if (event.key === "ArrowLeft") onChange((index - 1 + count) % count);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [index, count, onChange, onClose]);

    useEffect(() => {
        thumbsRef.current?.children[index]?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
    }, [index]);

    const arrowClass = "absolute top-1/2 z-10 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition-colors hover:bg-white hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:flex";

    return (
        <div
            className="ui-fade fixed inset-0 z-[110] flex flex-col bg-black/95 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label={`Photo ${index + 1} of ${count}`}
        >
            <div className="flex items-center justify-between px-4 py-3 sm:px-6">
                <span className="rounded-full bg-white/10 px-3 py-1 text-sm font-medium text-white tabular-nums">{index + 1} / {count}</span>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close photo"
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                    <FaTimes aria-hidden="true" />
                </button>
            </div>

            <div
                className="relative flex min-h-0 flex-1 items-center justify-center px-2 sm:px-20"
                onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
                onTouchStart={(event) => { touchStart.current = event.touches[0].clientX; }}
                onTouchEnd={(event) => {
                    if (touchStart.current === null) return;
                    const distance = event.changedTouches[0].clientX - touchStart.current;
                    touchStart.current = null;
                    if (Math.abs(distance) > 50) go(distance < 0 ? 1 : -1);
                }}
            >
                {count > 1 && (
                    <button type="button" onClick={() => go(-1)} aria-label="Previous photo" className={`${arrowClass} left-4 sm:left-6`}>
                        <FaChevronLeft aria-hidden="true" />
                    </button>
                )}
                <Photo
                    key={images[index]}
                    src={images[index]}
                    alt={`Event photo ${index + 1} of ${count}`}
                    className="ui-fade max-h-full max-w-full select-none rounded-lg object-contain"
                    draggable={false}
                />
                {count > 1 && (
                    <button type="button" onClick={() => go(1)} aria-label="Next photo" className={`${arrowClass} right-4 sm:right-6`}>
                        <FaChevronRight aria-hidden="true" />
                    </button>
                )}
            </div>

            {count > 1 && (
                <div ref={thumbsRef} className="flex gap-2 overflow-x-auto px-4 py-4 [scrollbar-width:none] sm:justify-center">
                    {images.map((url, thumbIndex) => (
                        <button
                            key={url}
                            type="button"
                            onClick={() => onChange(thumbIndex)}
                            aria-label={`Show photo ${thumbIndex + 1}`}
                            aria-current={thumbIndex === index}
                            className={`h-14 w-20 shrink-0 overflow-hidden rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${thumbIndex === index ? "opacity-100 ring-2 ring-white" : "opacity-45 hover:opacity-80"}`}
                        >
                            <Photo src={url} alt="" loading="lazy" className="h-full w-full object-cover" />
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

const Itinerary = ({ itinerary, mainItinerary, note, gallery_image_urls }) => {
    const days = daysToShow(itinerary, mainItinerary);
    const galleryImages = [...new Set(
        (Array.isArray(gallery_image_urls) ? gallery_image_urls : [])
            .filter((url) => typeof url === "string" && url.trim())
            .map((url) => url.trim())
    )];
    const [galleryOpen, setGalleryOpen] = useState(false);
    const [selectedImage, setSelectedImage] = useState(null);

    const hasItineraryAndGallery = days.length > 0 && galleryImages.length > 0;

    if (days.length === 0 && galleryImages.length === 0 && !note) return null;

    return (
        <section className="bg-neutral-950 py-12 sm:py-16 lg:py-20">
            <style>{`.itinerary-scrollbar-hidden { scrollbar-width: none; -ms-overflow-style: none; } .itinerary-scrollbar-hidden::-webkit-scrollbar { display: none; }`}</style>
            <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
                <header className="mb-8 text-center sm:mb-12">
                    {/* UI copy change: "Tour itinerary"; itinerary data shape and behavior remain unchanged. */}
                    <h2 className="text-2xl font-semibold text-white sm:text-3xl lg:text-4xl">Tour Itinerary</h2>
                    <p className="mx-auto mt-3 max-w-2xl text-sm leading-6 text-neutral-400 sm:text-base">
                        A day-by-day plan for your adventure
                    </p>
                </header>

                {note && (
                    <div className="mb-8 flex gap-3 rounded-xl border border-amber-400/25 bg-amber-400/[0.08] p-4 sm:p-5">
                        <FaRegStickyNote aria-hidden="true" className="mt-1 shrink-0 text-amber-300" />
                        <div className="min-w-0">
                            <h3 className="font-semibold text-amber-300">Please note</h3>
                            <p className="mt-1 whitespace-pre-line break-words text-sm leading-6 text-neutral-200">{note}</p>
                        </div>
                    </div>
                )}

                <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-2 lg:gap-12">
                    {days.length > 0 && (
                        <div
                            className={`min-w-0 space-y-4 ${hasItineraryAndGallery ? "lg:h-[42rem] lg:overflow-y-auto lg:overscroll-contain lg:pr-3 itinerary-scrollbar-hidden" : ""}`}
                            aria-label={hasItineraryAndGallery ? "Scrollable tour itinerary" : undefined}
                            tabIndex={hasItineraryAndGallery ? 0 : undefined}
                        >
                            {days.map((day, index) => {
                                const activities = Array.isArray(day.activities) ? day.activities.map(formatActivity).filter(Boolean) : [];
                                const title = day.title || `Day ${index + 1}`;
                                return (
                                    <article key={`${day.day || index + 1}-${index}`} className="flex min-w-0 gap-4 rounded-xl border border-white/10 bg-white/[0.04] p-4 transition-colors hover:bg-white/[0.06] sm:gap-5 sm:p-5">
                                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/25 bg-neutral-900 text-sm font-semibold text-white sm:h-12 sm:w-12">
                                            {day.day || index + 1}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <h3 className="break-words text-base font-semibold leading-snug text-white sm:text-lg">{title}</h3>
                                            {day.description && <p className="mt-2 whitespace-pre-line break-words text-sm leading-6 text-neutral-300">{day.description}</p>}
                                            {activities.length > 0 && (
                                                <ul className="mt-3 space-y-2">
                                                    {activities.map((activity, activityIndex) => (
                                                        <li key={activityIndex} className="flex gap-2 text-sm leading-5 text-neutral-300">
                                                            <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-neutral-400" />
                                                            <span className="break-words">{activity}</span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            )}
                                            {Array.isArray(day.meals) && day.meals.length > 0 && (
                                                <p className="mt-3 text-xs leading-5 text-neutral-400">Meals: {day.meals.join(", ")}</p>
                                            )}
                                            {day.note && (
                                                <div className="mt-4 flex gap-2.5 rounded-lg border border-amber-400/25 bg-amber-400/[0.08] px-3 py-2.5 text-sm leading-6">
                                                    <FaRegStickyNote aria-hidden="true" className="mt-1.5 shrink-0 text-xs text-amber-300" />
                                                    <p className="min-w-0 whitespace-pre-line break-words text-neutral-200"><span className="font-semibold text-amber-300">Note: </span>{day.note}</p>
                                                </div>
                                            )}
                                        </div>
                                    </article>
                                );
                            })}
                        </div>
                    )}

                    {galleryImages.length > 0 && (
                        <PhotoMosaic
                            images={galleryImages}
                            tall={hasItineraryAndGallery}
                            onOpen={(index) => setSelectedImage({ url: galleryImages[index], index })}
                            onShowAll={() => setGalleryOpen(true)}
                        />
                    )}
                </div>
            </div>
            {galleryOpen && (
                <AllPhotos
                    images={galleryImages}
                    onClose={() => setGalleryOpen(false)}
                    onOpen={(index) => setSelectedImage({ url: galleryImages[index], index })}
                />
            )}
            {selectedImage && (
                <PhotoViewer
                    images={galleryImages}
                    index={selectedImage.index}
                    onChange={(index) => setSelectedImage({ url: galleryImages[index], index })}
                    onClose={() => setSelectedImage(null)}
                />
            )}
        </section>
    );
}

export default Itinerary;
