import React, { useRef } from "react";
import EventCard from "../../Common/EventCard/EventCard";
import EventGridCard from "../EventCard/EventGridCard.jsx";
import scroll from "./Scroll";
import { FiChevronLeft, FiChevronRight } from "react-icons/fi";

const CategoryRoller = ({ title, items = [], cards = null, cardById, favourites, onToggleFavourite }) => {

    const ROUTE_MAP = {
        "adventure activity": "/adventure",
        "trip": "/trip",
        "trips": "/trip",
        "tours": "/trip",
        "trek": "/trek",
        "peak expedition": "/peak",
        "special event": "/special_event",
        "best of the year": "/best_of_the_year"
    };

    // Dynamic route for state-based categories (e.g., /trip/upcoming)
    let route = ROUTE_MAP[title?.toLowerCase()] || "/events";
    if (items.length > 0 && items[0].event_type && title) {
        const eventType = items[0].event_type?.toLowerCase();
        // The same words as the routes in App.jsx ("Launched Now!" is /trip/launched).
        const stateSlug = title.toLowerCase().replace(/ now!$/, "").replace(/\s+/g, "");
        if (["Upcoming", "Launch", "Launched Now!", "In Progress", "Completed"].includes(title)) {
            route = `/${eventType === "peak" ? "peek" : eventType}/${stateSlug}`;
        }
    }
    // UI copy change: normalize legacy category titles for display only; keep existing route keys.
    const displayTitle = ["trip", "trips"].includes((title || "").trim().toLowerCase()) ? "Tours" : title;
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
                    {displayTitle}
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
                            <div key={card.id} className="w-[62vw] max-w-[260px] flex-shrink-0 sm:w-56 lg:w-60">
                                <EventGridCard
                                    event={card}
                                    isFavourite={Boolean(favourites?.has?.(card.uuid))}
                                    onToggleFavourite={onToggleFavourite}
                                />
                            </div>
                        ))
                        : items.map((item) => (
                            <div key={item.id} className="flex-shrink-0">
                                <EventCard
                                    title={title}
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
