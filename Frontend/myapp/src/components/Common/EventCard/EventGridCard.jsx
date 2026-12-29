// The event card used on View All pages and in each category's section rows.
import { Link } from "react-router-dom";
import { FaMapMarkerAlt, FaRegClock, FaMountain, FaRegCalendarAlt } from "react-icons/fa";
import { GoPlus, GoCheck } from "react-icons/go";
import { STATUS, formatDate, formatPrice } from "./eventCardData.js";
import Photo from "../Photo.jsx";
import TitleArt from "../TitleArt.jsx";
import { reachesTopRight, useTitleArt } from "../useTitleArt.js";

function EventGridCard({ event, isFavourite, onToggleFavourite }) {
    const status = STATUS[event.status];
    const [art, artFailed] = useTitleArt(event.titleArt);
    const meta = [event.duration, event.difficulty].filter(Boolean);

    return (
        <article className="group relative min-w-0">
            <Link
                to={`/eventDetails/${event.id}`}
                className="block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-4 focus-visible:ring-offset-neutral-950"
            >
                <div className="relative aspect-[4/5] overflow-hidden rounded-2xl bg-neutral-800">
                    {event.image ? (
                        <Photo
                            src={event.image}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className={`h-full w-full object-cover transition-transform duration-500 group-hover:scale-105 ${event.status === "done" ? "opacity-75" : ""}`}
onError={(e) => {
                                // Vertical poster missing or broken: show the cover image instead.
                                const img = e.currentTarget;
                                if (event.fallbackImage && img.src !== event.fallbackImage) { img.src = event.fallbackImage; return; }
                                img.style.visibility = "hidden";
                            }}
                        />
                    ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-b from-neutral-800 to-neutral-900 text-gray-500">
                            <FaMountain className="text-3xl" aria-hidden="true" />
                            <span className="text-[11px] uppercase tracking-wider">Photo coming soon</span>
                        </div>
                    )}

                    <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/50 to-transparent" />
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/70 to-transparent" />

                    {/* Clear of the heart button (top right) and the status (bottom). */}
                    {art && (
                        <TitleArt art={art} shape="vertical" onError={artFailed} className={`p-3 pb-12 ${reachesTopRight(art) ? "pt-14" : ""}`} />
                    )}

                    <span className="absolute bottom-3 left-3 inline-flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                        <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} aria-hidden="true" />
                        {status.label}
                    </span>
                </div>

                <div className="mt-3 px-0.5">
                    <h3 className={art ? "sr-only" : "line-clamp-2 text-[15px] font-semibold leading-snug text-white transition-colors group-hover:text-gray-200"}>
                        {event.title}
                    </h3>
                    {event.location && (
                        <p className="mt-1.5 flex items-center gap-1.5 text-xs text-gray-400">
                            <FaMapMarkerAlt className="shrink-0 text-[10px]" aria-hidden="true" />
                            <span className="truncate">{event.location}</span>
                        </p>
                    )}
                    {(event.price || event.next) && (
                        <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            {event.price ? (
                                <span className="text-sm font-semibold text-white">
                                    {formatPrice(event.price)}<span className="ml-1 text-[11px] font-normal text-gray-500">/ person</span>
                                </span>
                            ) : null}
                            {event.next && (
                                <span className="inline-flex items-center gap-1 text-[11px] text-gray-400">
                                    <FaRegCalendarAlt className="text-[9px]" aria-hidden="true" />
                                    {formatDate(event.next)}
                                </span>
                            )}
                        </div>
                    )}
                    {meta.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                            {event.duration && (
                                <span className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-0.5 text-[11px] text-gray-300">
                                    <FaRegClock className="text-[9px]" aria-hidden="true" />
                                    {event.duration}
                                </span>
                            )}
                            {event.difficulty && (
                                <span className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-0.5 text-[11px] capitalize text-gray-300">
                                    <FaMountain className="text-[9px]" aria-hidden="true" />
                                    {event.difficulty}
                                </span>
                            )}
                        </div>
                    )}
                </div>
            </Link>

            <button
                type="button"
                onClick={() => onToggleFavourite(event.uuid)}
                aria-pressed={isFavourite}
                aria-label={isFavourite ? `Remove ${event.title} from favourites` : `Save ${event.title} to favourites`}
                title={isFavourite ? "Saved" : "Save"}
                className={`absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full backdrop-blur-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${isFavourite ? "bg-white text-black" : "bg-black/60 text-white hover:bg-black/80"}`}
            >
                {isFavourite ? <GoCheck className="text-base" /> : <GoPlus className="text-base" />}
            </button>
        </article>
    );
}

export default EventGridCard;
