import { useCallback, useLayoutEffect, useRef } from "react";
import Spinner from "../../Spinner/Spinner";
import useHoverDetails from "./useHoverDetails";
import { GoPlus, GoCheck } from "react-icons/go";
import Photo from "../Photo.jsx";
import TitleArt from "../TitleArt.jsx";
import { GLIDE, GLIDED, aimName, useTitleArt } from "../useTitleArt.js";

const WIDTHS = { small: "w-44 sm:w-72", medium: "w-52 sm:w-96", large: "w-[80vw] max-w-80 sm:w-[32rem] sm:max-w-none", fill: "w-full" };

const HorizontalEventCard = ({ item, card, size = "medium", isFavourite, onToggleFavourite, saveOnPhone }) => {
    const cardRef = useRef(null);
    const title = card?.title || item.name;
    const [art, artFailed] = useTitleArt(item.titleArt);

    const {
        isHovered,
        details,
        isLoading,
        handleMouseEnter,
        handleMouseLeave,
    } = useHoverDetails(item);

    // The name glides down to its place above the details once they are there.
    const posterRef = useRef(null);
    const nameRef = useRef(null);
    const namePlaceRef = useRef(null);
    const showDetails = isHovered && !isLoading;
    const spot = art?.horizontal;
    const aim = useCallback(() => aimName(posterRef.current, nameRef.current, namePlaceRef.current, spot), [spot]);
    useLayoutEffect(() => {
        if (showDetails) aim();
    }, [showDetails, details, aim]);

    const handleFavouriteClick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (onToggleFavourite) {
            onToggleFavourite(item.event_uuid || item.id);
        }
    };

    return (
        <div
            ref={cardRef}
            className={`group shrink-0 ${WIDTHS[size] || WIDTHS.medium}`}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
        >
            <a href={`/eventDetails/${item.id}`} className="block">
                <div
                    ref={posterRef}
                    className={`
            relative aspect-[5/3]
            rounded-lg overflow-hidden bg-gray-800
            transition-all duration-300
            ${isHovered
                            ? "shadow-xl ring-1 ring-white/20"
                            : "group-hover:shadow-lg"}
          `}
                >
                    {/* Image */}
                    <Photo
                        src={item.imageUrl}
                        alt={title}
                        loading="lazy"
                        decoding="async"
                        width="480"
                        height="288"
                        className="
                w-full h-full object-cover
                transition-transform duration-300
                transform-gpu will-change-transform backface-hidden
                group-hover:scale-102
                lg:hover:scale-105
                "
                    />

                    {/* Gradient */}
                    <div
                        className="
              absolute inset-0
              bg-gradient-to-r from-black/70 via-black/30 to-transparent
              pointer-events-none
            "
                    />

                    {/* Name on the photo (desktop; phones show it below) */}
                    {art && (
                        <TitleArt
                            art={art}
                            shape="horizontal"
                            onError={artFailed}
                            className="p-3 lg:p-4"
                            pictureRef={nameRef}
                            onLoad={aim}
                            pictureClass={showDetails ? GLIDED : GLIDE}
                            shadeClass={`transition-opacity duration-500 ${showDetails ? "lg:opacity-0" : ""}`}
                        />
                    )}
                    {!art && !isHovered && (
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 hidden bg-gradient-to-t from-black/85 to-transparent px-4 pb-3 pt-12 lg:block">
                            <h3 className="truncate text-base font-semibold text-white">{title}</h3>
                        </div>
                    )}

                    {/* Save (phones and tablets; on desktop it is with the details) */}
                    {saveOnPhone && (
                        <button
                            type="button"
                            onClick={handleFavouriteClick}
                            aria-pressed={isFavourite}
                            aria-label={isFavourite ? `Remove ${title} from favourites` : `Save ${title} to favourites`}
                            className={`absolute right-2.5 top-2.5 z-10 flex h-8 w-8 items-center justify-center rounded-full backdrop-blur-sm lg:hidden ${isFavourite ? "bg-white text-black" : "bg-black/60 text-white"}`}
                        >
                            {isFavourite ? <GoCheck className="text-base" /> : <GoPlus className="text-base" />}
                        </button>
                    )}

                    {/* Loader (desktop hover only) */}
                    {isHovered && isLoading && (
                        <div className="absolute inset-0 hidden lg:flex items-center justify-center z-30">
                            <Spinner />
                        </div>
                    )}

                    {/* Hover Content (desktop only) */}
                    {showDetails && (
                        <div className="absolute inset-0 hidden lg:flex flex-col justify-end p-3 z-20">
                            {art ? (
                                <img ref={namePlaceRef} src={art.url} alt="" onLoad={aim} className="invisible mb-1.5 max-h-14 max-w-[60%] self-start object-contain object-left" />
                            ) : (
                                <h3 className="text-sm font-semibold text-white truncate mb-0.5">
                                    {title}
                                </h3>
                            )}

                            <p className="text-xs text-gray-300 line-clamp-2 mb-2">
                                {details?.short_description || item.description}
                            </p>

                            <div className="flex gap-2">
                                <button className="bg-white text-black text-xs font-semibold px-3 py-1.5 rounded-md">
                                    Book
                                </button>
                                <button
                                    type="button"
                                    onClick={handleFavouriteClick}
                                    className={`
                                        border rounded-md w-7 h-7 flex items-center justify-center
                                        ${isFavourite ? "bg-green-600 border-green-400" : "border-gray-500"}
                                    `}
                                >
                                    {isFavourite ? (
                                        <GoCheck className="text-white text-sm" />
                                    ) : (
                                        <GoPlus className="text-white text-sm" />
                                    )}
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </a>

            {/* Mobile / Tablet content (always visible) */}
            <div className="mt-2 px-1 lg:hidden">
                <h3 className={art ? "sr-only" : "text-sm font-semibold text-white truncate"}>
                    {title}
                </h3>
                <p className="text-xs text-gray-400 line-clamp-2">
                    {item.description}
                </p>
            </div>
        </div>
    );
};

export default HorizontalEventCard;
