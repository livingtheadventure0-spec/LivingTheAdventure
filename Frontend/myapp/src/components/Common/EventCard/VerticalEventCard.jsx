import { useRef } from "react";
import { Link } from "react-router-dom";
import { GoPlus, GoCheck } from "react-icons/go";
import { FaArrowRight, FaMapMarkerAlt, FaMountain, FaRegCalendarAlt, FaRegClock } from "react-icons/fa";
import { STATUS, displayTitle, formatDate, formatPrice } from "./eventCardData.js";
import Photo from "../Photo.jsx";
import TitleArt from "../TitleArt.jsx";
import { GLIDE_ON_HOVER, aimName, placeOf, reachesTopRight, useTitleArt } from "../useTitleArt.js";

/**
 * Tall poster card. On desktop, hovering lifts the card, slowly zooms the
 * poster and slides up the key facts (status, place, price, next date) with a
 * "View details" button. No loading spinner: everything is already on the page.
 */
const WIDTHS = {
    small: { card: "w-32 sm:w-36 lg:w-44", sizes: "(min-width: 1024px) 176px, (min-width: 640px) 144px, 128px" },
    medium: { card: "w-40 sm:w-44 lg:w-52", sizes: "(min-width: 1024px) 208px, (min-width: 640px) 176px, 160px" },
    large: { card: "w-52 sm:w-60 lg:w-72", sizes: "(min-width: 1024px) 288px, (min-width: 640px) 240px, 208px" },
    fill: { card: "w-full", sizes: "(min-width: 1280px) 19vw, (min-width: 1024px) 23vw, (min-width: 640px) 31vw, 46vw" },
};

function VerticalEventCard({ item, card, size = "medium", isFavourite, onToggleFavourite, saveOnPhone }) {
    const title = card?.title || displayTitle(item.name);
    const [art, artFailed] = useTitleArt(item.titleArt);
    const artAtBottom = art && placeOf(art, "vertical")[0] === "bottom";
    const posterRef = useRef(null);
    const nameRef = useRef(null);
    const namePlaceRef = useRef(null);
    const aim = () => aimName(posterRef.current, nameRef.current, namePlaceRef.current, art?.vertical);
    const width = WIDTHS[size] || WIDTHS.medium;
    const status = card ? STATUS[card.status] : null;
    const facts = [card?.duration, card?.difficulty].filter(Boolean);
    // One quiet line under the poster title on phones, e.g. "1 Day · ₹1,999".
    const posterMeta = [card?.duration, card?.price ? formatPrice(card.price) : null].filter(Boolean).join(" · ");

    const handleFavouriteClick = (e) => {
        // Keep the click on the button, not on the card link.
        e.preventDefault();
        e.stopPropagation();
        onToggleFavourite?.(item.event_uuid || item.id);
    };

    return (
        <div
            className={`group/card shrink-0 ${width.card}`}
            onMouseEnter={art ? aim : undefined}
        >
            <div className="relative">
                <Link
                    to={`/eventDetails/${item.id}`}
                    aria-label={title}
                    className="block rounded-2xl transition-transform duration-500 ease-out active:scale-[0.97] lg:rounded-xl lg:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white lg:group-hover/card:-translate-y-1.5"
                >
                    <div ref={posterRef} className="relative aspect-[2/3] overflow-hidden rounded-2xl bg-neutral-900 shadow-[0_18px_40px_-20px_rgba(0,0,0,0.95)] ring-1 ring-white/10 lg:rounded-xl lg:shadow-none lg:ring-white/0 transition-[box-shadow,ring-color] duration-500 lg:group-hover/card:shadow-[0_24px_50px_-12px_rgba(0,0,0,0.9)] lg:group-hover/card:ring-white/25">
                        {item.posterUrl || item.imageUrl ? (
                            <Photo
                                src={item.posterUrl || item.imageUrl}
                                alt=""
                                width="208"
                                height="312"
                                sizes={width.sizes}
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full transform-gpu object-cover transition-[transform,filter] duration-[900ms] ease-out lg:group-hover/card:scale-110 lg:group-hover/card:brightness-[0.85]"
                                onError={(e) => {
                                    // Vertical poster missing or broken: show the cover image instead.
                                    const img = e.currentTarget;
                                    if (item.imageUrl && img.src !== item.imageUrl) { img.src = item.imageUrl; return; }
                                    img.style.visibility = "hidden";
                                }}
                            />
                        ) : (
                            <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-b from-neutral-800 to-neutral-950 px-3 pb-16 text-center text-white/40 lg:pb-0">
                                <FaMountain className="h-7 w-7" aria-hidden="true" />
                                <span className="text-[11px]">Photo coming soon</span>
                            </div>
                        )}

                        {/* Phones and tablets: clean poster title (desktop uses the hover layer). */}
                        <div className={`pointer-events-none absolute inset-x-0 bottom-0 flex flex-col justify-end px-3 pb-3 pt-16 lg:hidden ${artAtBottom ? "" : "bg-gradient-to-t from-black via-black/70 via-40% to-transparent"}`}>
                            <h3 className={art ? "sr-only" : "font-bebas line-clamp-3 text-[20px] leading-[1.02] tracking-[0.03em] text-white sm:text-[22px]"}>{title}</h3>
                            {posterMeta && <p className="mt-1 truncate text-[10px] font-medium text-white/70">{posterMeta}</p>}
                        </div>

                        {/* Desktop hover layer */}
                        <div className="pointer-events-none absolute inset-0 hidden bg-gradient-to-t from-black via-black/70 via-45% to-transparent opacity-0 transition-opacity duration-500 lg:block lg:group-hover/card:opacity-100" />

                        {/* The name as a picture. On desktop it glides down to its place above the details. */}
                        {art && (
                            <TitleArt
                                art={art}
                                shape="vertical"
                                onError={artFailed}
                                pictureRef={nameRef}
                                onLoad={aim}
                                pictureClass={GLIDE_ON_HOVER}
                                shadeClass="transition-opacity duration-500 lg:group-hover/card:opacity-0"
                                className={`p-3 ${posterMeta && artAtBottom ? "pb-8 lg:pb-3" : ""} ${saveOnPhone && reachesTopRight(art, 0.7) ? "max-lg:pt-12" : ""} ${isFavourite && reachesTopRight(art) ? "lg:pt-12" : ""}`}
                            />
                        )}

                        {status && (
                            <span className="absolute left-2.5 top-2.5 hidden translate-y-[-6px] items-center gap-1.5 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white opacity-0 backdrop-blur-sm transition-all duration-500 lg:inline-flex lg:group-hover/card:translate-y-0 lg:group-hover/card:delay-200 lg:group-hover/card:opacity-100">
                                <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} aria-hidden="true" />
                                {status.label}
                            </span>
                        )}

                        <div className="absolute inset-x-0 bottom-0 hidden flex-col p-3 lg:flex">
                            <div className="translate-y-4 opacity-0 transition-all duration-500 ease-out lg:group-hover/card:translate-y-0 lg:group-hover/card:opacity-100">
                                {art
                                    ? <img ref={namePlaceRef} src={art.url} alt="" loading="lazy" onLoad={aim} className="invisible max-h-16 max-w-[85%] object-contain object-left" />
                                    : <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug text-white">{title}</h3>}
                                {card?.location && (
                                    <p className="mt-1 flex items-center gap-1.5 text-[11px] text-gray-300">
                                        <FaMapMarkerAlt className="shrink-0 text-[9px]" aria-hidden="true" />
                                        <span className="truncate">{card.location}</span>
                                    </p>
                                )}
                            </div>

                            <div className="mt-2.5 translate-y-4 border-t border-white/15 pt-2.5 opacity-0 transition-all delay-75 duration-500 ease-out lg:group-hover/card:translate-y-0 lg:group-hover/card:opacity-100">
                                {(card?.price || card?.next) && (
                                    <div className="flex items-baseline justify-between gap-2">
                                        {card?.price ? (
                                            <span className="text-sm font-semibold text-white">
                                                {formatPrice(card.price)}
                                                <span className="ml-0.5 text-[10px] font-normal text-gray-400">/person</span>
                                            </span>
                                        ) : <span />}
                                        {card?.next && (
                                            <span className="inline-flex items-center gap-1 text-[10px] text-gray-300">
                                                <FaRegCalendarAlt className="text-[9px]" aria-hidden="true" />
                                                {formatDate(card.next)}
                                            </span>
                                        )}
                                    </div>
                                )}
                                {facts.length > 0 && (
                                    <p className="mt-1.5 flex items-center gap-2 text-[10px] capitalize text-gray-400">
                                        {card?.duration && (
                                            <span className="inline-flex items-center gap-1">
                                                <FaRegClock className="text-[9px]" aria-hidden="true" /> {card.duration}
                                            </span>
                                        )}
                                        {card?.difficulty && (
                                            <span className="inline-flex items-center gap-1">
                                                <FaMountain className="text-[9px]" aria-hidden="true" /> {card.difficulty}
                                            </span>
                                        )}
                                    </p>
                                )}
                            </div>

                            <span className="mt-3 inline-flex translate-y-4 items-center justify-center gap-1.5 rounded-full bg-white py-2 text-xs font-semibold text-black opacity-0 transition-all delay-150 duration-500 ease-out lg:group-hover/card:translate-y-0 lg:group-hover/card:opacity-100">
                                View details
                                <FaArrowRight className="text-[10px] transition-transform duration-300 group-hover/card:translate-x-0.5" aria-hidden="true" />
                            </span>
                        </div>
                    </div>
                </Link>

                {onToggleFavourite && <button
                    type="button"
                    onClick={handleFavouriteClick}
                    aria-pressed={isFavourite}
                    aria-label={isFavourite ? `Remove ${title} from favourites` : `Save ${title} to favourites`}
                    title={isFavourite ? "Saved" : "Save"}
                    className={`absolute right-2.5 top-2.5 z-10 ${saveOnPhone ? "flex" : "hidden"} h-8 w-8 items-center justify-center rounded-full backdrop-blur-sm transition-all duration-500 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white lg:flex lg:group-hover/card:-translate-y-1.5 ${isFavourite
                        ? "bg-white text-black opacity-100"
                        : "bg-black/60 text-white hover:bg-black/80 lg:opacity-0 lg:group-hover/card:opacity-100"
                        }`}
                >
                    {isFavourite ? <GoCheck className="text-base" /> : <GoPlus className="text-base" />}
                </button>}

                {/* Desktop: title under the poster (hidden while the hover shows it) */}
                {!art && (
                    <div className="mt-2 hidden px-1 transition-opacity duration-300 lg:block lg:group-hover/card:opacity-0">
                        <h3 className="truncate text-xs font-semibold text-white sm:text-sm">{title}</h3>
                    </div>
                )}
            </div>
        </div>
    );
}

export default VerticalEventCard;
