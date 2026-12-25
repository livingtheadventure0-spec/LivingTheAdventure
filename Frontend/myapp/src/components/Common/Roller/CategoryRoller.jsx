import { useRef } from "react";
import EventCard from "../../Common/EventCard/EventCard";
import EventGridCard from "../EventCard/EventGridCard.jsx";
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

// Width of the cards on an added tab's own page, by the poster size chosen for it.
const WIDE_CARD = { small: "w-[56vw] max-w-[240px] sm:w-64", medium: "w-[74vw] max-w-[320px] sm:w-80", large: "w-[84vw] max-w-[380px] sm:w-[26rem]" };
const TALL_CARD = { small: "w-[46vw] max-w-[200px] sm:w-48", medium: "w-[62vw] max-w-[260px] sm:w-56 lg:w-60", large: "w-[74vw] max-w-[320px] sm:w-72" };

/** One row of events. `tab`: the tab it belongs to; `type`: set on a tab's own page, where rows are by state. */
const CategoryRoller = ({ title, tab, type, items = [], cards = null, cardById, favourites, onToggleFavourite }) => {
    const route = routeFor(title, tab, type);
    const wide = tab?.poster_shape === "horizontal";
    const cardWidth = (wide ? WIDE_CARD : TALL_CARD)[tab?.poster_size] || TALL_CARD.medium;
    const scrollRef = useRef(null);

    if (!items.length) return null;

    return (
        <div className="relative">
            {/* Header */}
            <div
                className="
          flex items-center justify-between
          mb-4
          px-4 sm:px-6 md:px-8
        "
            >
                <h2 className="text-lg sm:text-xl md:text-2xl font-bold text-white capitalize">
                    {title}
                </h2>

                <a href={route}>
                    <button className="text-xs sm:text-sm font-semibold text-gray-400 hover:text-white transition">
                        View All &gt;
                    </button>
                </a>
            </div>

            {/* Slider */}
            <div className="relative group">
                {/* Left Button (hidden on mobile) */}
                <button
                    onClick={() => scroll(scrollRef, "left")}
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
            py-4
          "
                >
                    {cards
                        ? cards.map((card) => (
                            <div key={card.id} className={`flex-shrink-0 ${cardWidth}`}>
                                <EventGridCard
                                    event={card}
                                    wide={wide}
                                    isFavourite={Boolean(favourites?.has?.(card.uuid))}
                                    onToggleFavourite={onToggleFavourite}
                                />
                            </div>
                        ))
                        : items.map((item) => (
                            <div key={item.id} className="flex-shrink-0">
                                <EventCard
                                    shape={tab?.poster_shape}
                                    size={tab?.poster_size}
                                    item={item}
                                    card={cardById?.get(item.id)}
                                    favourites={favourites}
                                    onToggleFavourite={onToggleFavourite}
                                />
                            </div>
                        ))}
                </div>

                {/* Right Button (hidden on mobile) */}
                <button
                    onClick={() => scroll(scrollRef, "right")}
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
