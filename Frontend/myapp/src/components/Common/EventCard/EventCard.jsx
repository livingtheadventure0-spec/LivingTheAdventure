import { useRef } from "react";
import { Link } from "react-router-dom";
import { FaArrowRight, FaHeart, FaRegHeart, FaMapMarkerAlt, FaMountain, FaRegCalendarAlt, FaRegClock } from "react-icons/fa";
import { STATUS, displayTitle, formatDate, formatPrice } from "./eventCardData.js";
import Photo from "../Photo.jsx";
import TitleArt from "../TitleArt.jsx";
import { GLIDE_ON_HOVER, aimName, placeOf, reachesTopRight, useTitleArt } from "../useTitleArt.js";

const SHAPES = {
    vertical: {
        aspect: "aspect-[2/3]",
        photo: { width: 208, height: 312 },
        name: "max-h-16 max-w-[85%]",
        widths: {
            small: { card: "w-32 sm:w-36 lg:w-44", sizes: "(min-width: 1024px) 176px, (min-width: 640px) 144px, 128px" },
            medium: { card: "w-40 sm:w-44 lg:w-52", sizes: "(min-width: 1024px) 208px, (min-width: 640px) 176px, 160px" },
            large: { card: "w-52 sm:w-60 lg:w-72", sizes: "(min-width: 1024px) 288px, (min-width: 640px) 240px, 208px" },
            fill: { card: "w-full", sizes: "(min-width: 1280px) 19vw, (min-width: 1024px) 23vw, (min-width: 640px) 31vw, 46vw" },
        },
    },
    horizontal: {
        aspect: "aspect-[5/3]",
        photo: { width: 480, height: 288 },
        name: "max-h-14 max-w-[55%]",
        widths: {
            small: { card: "w-44 sm:w-72", sizes: "(min-width: 640px) 288px, 176px" },
            medium: { card: "w-52 sm:w-96", sizes: "(min-width: 640px) 384px, 208px" },
            large: { card: "w-[80vw] max-w-80 sm:w-[32rem] sm:max-w-none", sizes: "(min-width: 640px) 512px, 80vw" },
            fill: { card: "w-full", sizes: "(min-width: 1024px) 31vw, (min-width: 640px) 46vw, 92vw" },
        },
    },
};

/**
 * An event's poster, the same on every page. On desktop, hovering lifts the card, slowly
 * zooms the photo, and slides up the key facts (status, place, price, next date) with a
 * "View details" button. No loading spinner: everything is already on the page.
 * `shape` and `size` are chosen for its tab in the admin; size "fill" takes the width of its
 * place. `saveOnPhone`: show the save button on phones too.
 */
function EventCard({ item, card, shape = "vertical", size = "medium", favourites, onToggleFavourite, saveOnPhone = false }) {
    const wide = shape === "horizontal";
    const look = wide ? SHAPES.horizontal : SHAPES.vertical;
    const photo = (!wide && item.posterUrl) || item.imageUrl;
    const isFavourite = favourites instanceof Set && favourites.has(item.event_uuid || item.id);
    const title = card?.title || displayTitle(item.name);
    const [art, artFailed] = useTitleArt(item.titleArt);
    const artAtBottom = art && placeOf(art, shape)[0] === "bottom";
    const posterRef = useRef(null);
    const nameRef = useRef(null);
    const namePlaceRef = useRef(null);
    const aim = () => aimName(posterRef.current, nameRef.current, namePlaceRef.current, art?.[shape]);
    const width = look.widths[size] || look.widths.medium;
    const status = card ? STATUS[card.status] : null;
    const facts = [card?.duration, card?.difficulty].filter(Boolean);
    // Under every poster: the next date you can book, then "1 Day · ₹1,999". Empty until the dates have loaded.
    const nextDate = card?.next ? formatDate(card.next) : card?.datesKnown ? "Dates coming soon" : "";
    const underLine = [card?.duration, card?.price ? formatPrice(card.price) : null].filter(Boolean).join(" · ");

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
                    <div ref={posterRef} className={`relative ${look.aspect} overflow-hidden rounded-2xl bg-neutral-900 shadow-[0_18px_40px_-20px_rgba(0,0,0,0.95)] ring-1 ring-white/10 lg:rounded-xl lg:shadow-none lg:ring-white/0 transition-[box-shadow,ring-color] duration-500 lg:group-hover/card:shadow-[0_24px_50px_-12px_rgba(0,0,0,0.9)] lg:group-hover/card:ring-white/25`}>
                        {photo ? (
                            <Photo
                                src={photo}
                                alt=""
                                {...look.photo}
                                sizes={width.sizes}
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full transform-gpu object-cover transition-[transform,filter] duration-[900ms] ease-out lg:group-hover/card:scale-110 lg:group-hover/card:brightness-[0.85]"
                                onError={(e) => {
                                    // Poster missing or broken: show the cover image instead.
                                    const img = e.currentTarget;
                                    if (item.imageUrl && photo !== item.imageUrl && !img.dataset.cover) { img.dataset.cover = "1"; img.src = item.imageUrl; return; }
                                    img.style.visibility = "hidden";
                                }}
                            />
                        ) : (
                            <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-b from-neutral-800 to-neutral-950 px-3 pb-16 text-center text-white/40 lg:pb-0">
                                <FaMountain className="h-7 w-7" aria-hidden="true" />
                                <span className="text-[11px]">Photo coming soon</span>
                            </div>
                        )}

                        {/* Phones and tablets: clean poster title (desktop uses the hover layer). z-[1]: above the shade of a name picture at the bottom. */}
                        <div className={`pointer-events-none absolute inset-x-0 bottom-0 flex flex-col justify-end px-3 pb-3 pt-16 lg:hidden ${artAtBottom ? "z-[1]" : "bg-gradient-to-t from-black via-black/70 via-40% to-transparent"}`}>
                            <h3 className={art ? "sr-only" : "font-bebas line-clamp-3 text-[20px] leading-[1.02] tracking-[0.03em] text-white sm:text-[22px]"}>{title}</h3>
                        </div>

                        {/* Desktop hover layer */}
                        <div className="pointer-events-none absolute inset-0 hidden bg-gradient-to-t from-black via-black/70 via-45% to-transparent opacity-0 transition-opacity duration-500 lg:block lg:group-hover/card:opacity-100" />

                        {/* The name as a picture. On desktop it glides down to its place above the details. */}
                        {art && (
                            <TitleArt
                                art={art}
                                shape={shape}
                                onError={artFailed}
                                pictureRef={nameRef}
                                onLoad={aim}
                                pictureClass={GLIDE_ON_HOVER}
                                shadeClass="transition-opacity duration-500 lg:group-hover/card:opacity-0"
                                className={`p-3 ${saveOnPhone && reachesTopRight(art, shape, 0.7) ? "max-lg:pt-12" : ""} ${isFavourite && reachesTopRight(art, shape) ? "lg:pt-12" : ""}`}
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
                                    ? <img ref={namePlaceRef} src={art.url} alt="" loading="lazy" onLoad={aim} className={`invisible ${wide && size === "small" ? "max-h-10 max-w-[55%]" : look.name} object-contain object-left`} />
                                    : <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug text-white">{title}</h3>}
                                {card?.location && (
                                    <p className="mt-1 flex items-center gap-1.5 text-[11px] text-gray-300">
                                        <FaMapMarkerAlt className="shrink-0 text-[9px]" aria-hidden="true" />
                                        <span className="truncate">{card.location}</span>
                                    </p>
                                )}
                            </div>

                            <div className={wide ? "mt-2 flex items-center gap-3" : "flex flex-col"}>
                                <div className={`translate-y-4 opacity-0 transition-all delay-75 duration-500 ease-out lg:group-hover/card:translate-y-0 lg:group-hover/card:opacity-100 ${wide ? "min-w-0 flex-1" : "mt-2.5 border-t border-white/15 pt-2.5"}`}>
                                    {(card?.price || card?.next) && (
                                        <div className={`flex items-baseline gap-x-2 ${wide ? "flex-wrap" : "justify-between"}`}>
                                            {card?.price ? (
                                                <span className="text-sm font-semibold text-white">
                                                    {formatPrice(card.price)}
                                                    <span className="ml-0.5 text-[10px] font-normal text-gray-400">/person</span>
                                                </span>
                                            ) : <span />}
                                            {card?.next && (
                                                <span className="inline-flex items-center gap-1 whitespace-nowrap text-[10px] text-gray-300">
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

                                <span className={`inline-flex translate-y-4 items-center justify-center gap-1.5 rounded-full bg-white py-2 text-xs font-semibold text-black opacity-0 transition-all delay-150 duration-500 ease-out lg:group-hover/card:translate-y-0 lg:group-hover/card:opacity-100 ${wide ? "shrink-0 px-4" : "mt-3"}`}>
                                    View details
                                    <FaArrowRight className="text-[10px] transition-transform duration-300 group-hover/card:translate-x-0.5" aria-hidden="true" />
                                </span>
                            </div>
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
                    {isFavourite ? <FaHeart className="text-sm" /> : <FaRegHeart className="text-sm" />}
                </button>}

                {/* Desktop: title under the poster (hidden while the hover shows it) */}
                {!art && (
                    <div className="mt-2 hidden px-1 transition-opacity duration-300 lg:block lg:group-hover/card:opacity-0">
                        <h3 className="truncate text-xs font-semibold text-white sm:text-sm">{title}</h3>
                    </div>
                )}

                {card && (
                    <div className="mt-2 min-h-[2.375rem] px-1 text-[13px] leading-[1.1875rem]">
                        <p className={`truncate ${card.next ? "font-semibold text-white" : "text-neutral-400"}`}>{nextDate}</p>
                        <p className="truncate text-neutral-400">{underLine}</p>
                    </div>
                )}
            </div>
        </div>
    );
}

export default EventCard;
