import { useRef } from "react";
import { Link } from "react-router-dom";
import EventCard from "../../Common/EventCard/EventCard";
import scroll from "./Scroll";
import { FiChevronLeft, FiChevronRight } from "react-icons/fi";

const STATES = ["Upcoming", "Launch", "Launched Now!", "In Progress", "Completed"];

/** Where "View all" goes. */
function routeFor(title, tab, type) {
    if (!type) return tab?.viewAll || "/events"; // a home page row
    const state = STATES.includes(title) ? title.toLowerCase().replace(/ now!$/, "").replace(/\s+/g, "") : "";
    if (tab && !tab.builtin) return `${tab.path}/${state || "all"}`;
    // The same words as the routes in App.jsx ("Launched Now!" is /trip/launched).
    const kind = type.toLowerCase();
    return state ? `/${kind === "peak" ? "peek" : kind}/${state}` : "/events";
}

/** One row of events. `tab`: the tab it belongs to; `type`: set on a tab's own page; `to`: where View All goes there, if not to a list by state. */
const CategoryRoller = ({ title, tab, type, to, items = [], cardById, favourites, onToggleFavourite }) => {
    const route = to || routeFor(title, tab, type);
    const scrollRef = useRef(null);

    if (!items.length) return null;

    return (
        <div className="relative">
            {/* Header */}
            <div
                className="
          flex items-center justify-between
          mb-1 sm:mb-2
          px-4 sm:px-6 md:px-8
        "
            >
                <h2 className="text-lg sm:text-xl md:text-2xl font-bold text-white capitalize">
                    {title}
                </h2>

                <Link to={route} aria-label={`View all: ${title}`} className="-mr-2 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-neutral-300 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                    View all <FiChevronRight className="text-base" aria-hidden="true" />
                </Link>
            </div>

            {/* Slider */}
            <div className="relative group">
                {/* Left Button (hidden on mobile) */}
                <button
                    onClick={() => scroll(scrollRef, "left")}
                    type="button"
                    aria-label="Show earlier trips"
                    className="
            hidden md:flex
            absolute left-2 top-1/2 -translate-y-1/2 z-20
            bg-black/50 p-2 rounded-full
            opacity-0 group-hover:opacity-100
            transition hover:bg-black
          "
                >
                    <FiChevronLeft size={24} />
                </button>

                {/* Scroll Container */}
                <div
                    ref={scrollRef}
                    className="
            flex space-x-3 sm:space-x-4
            overflow-x-auto
            scroll-smooth
            scrollbar-hide
            px-4 sm:px-6 md:px-8
            py-2 sm:py-4
          "
                >
                    {items.map((item) => (
                        <div key={item.id} className="flex-shrink-0">
                            <EventCard
                                shape={type ? "vertical" : tab?.poster_shape}
                                size={tab?.poster_size}
                                item={item}
                                card={cardById?.get(item.id)}
                                favourites={favourites}
                                onToggleFavourite={onToggleFavourite}
                                saveOnPhone={Boolean(type)}
                            />
                        </div>
                    ))}
                </div>

                {/* Right Button (hidden on mobile) */}
                <button
                    onClick={() => scroll(scrollRef, "right")}
                    type="button"
                    aria-label="Show more trips"
                    className="
            hidden md:flex
            absolute right-2 top-1/2 -translate-y-1/2 z-20
            bg-black/50 p-2 rounded-full
            opacity-0 group-hover:opacity-100
            transition hover:bg-black
          "
                >
                    <FiChevronRight size={24} />
                </button>
            </div>
        </div>
    );
};

export default CategoryRoller;
