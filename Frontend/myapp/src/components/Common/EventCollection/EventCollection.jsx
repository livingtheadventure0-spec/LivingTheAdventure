import React, { useEffect, useMemo, useState } from "react";
import CategoryRoller from "../../Common/Roller/CategoryRoller";
import { fetchScheduleSummary, peekScheduleSummary, toCardEvent } from "../EventCard/eventCardData.js";
import { preferWebp } from "../webp.js";

// Row names typed in admin that mean the same thing share one row on the home page.
const SAME_ROW = { trip: "Tours", trips: "Tours", tour: "Tours", tours: "Tours" };
const rowName = (label) => SAME_ROW[(label || "").trim().toLowerCase()] || label;

const EventCollection = ({ heroType, data = [], favourites, onToggleFavourite }) => {
    // Category pages (Adventure, Trek, ...) use the same cards as View All,
    // with price and next date from the schedules. The home page keeps its posters.
    const useGridCards = heroType !== "home";
    const [scheduleSummary, setScheduleSummary] = useState(() => peekScheduleSummary() || null);

    useEffect(() => {
        let mounted = true;
        fetchScheduleSummary()
            .then((summary) => { if (mounted) setScheduleSummary(summary); })
            .catch(() => { if (mounted) setScheduleSummary(new Map()); });
        return () => { mounted = false; };
    }, []);

    // Card details (status, place, price, next date) for the home page hover.
    const cardById = useMemo(
        () => new Map(data.map((item) => [item.id, toCardEvent(item, scheduleSummary)])),
        [data, scheduleSummary],
    );

    const groupedCards = useMemo(() => {
        if (!useGridCards) return {};
        return data.reduce((acc, item) => {
            const type = item.state;
            if (!acc[type]) acc[type] = [];
            acc[type].push(toCardEvent(item, scheduleSummary));
            return acc;
        }, {});
    }, [data, scheduleSummary, useGridCards]);

    const groupedData = useMemo(() => {
        return data.reduce((acc, item) => {
            let type;
            if (heroType == "home") {
                type = rowName(item.label);
            } else {
                type = item.state;
            }
            if (!acc[type]) acc[type] = [];

            acc[type].push({
                id: item.id,
                event_uuid: item.event_id,
                event_type: item.event_type,
                name: item.title,
                imageUrl: preferWebp(item.cover_image_url, item.webp_urls?.cover_image_url),
                // Tall cards show the vertical poster; the cover is the fallback.
                posterUrl: preferWebp(item.poster_vertical_3_url, item.webp_urls?.poster_vertical_3_url),
                description: item.short_description,
                videoUrl: item.promo_video_url || "",
                label: item.label || "",
            });

            return acc;
        }, {});
    }, [data]);

    if (!data.length) return null;

    return (
        <main className="max-w-screen-2xl mx-auto py-8">
            <div className="space-y-12">
                {Object.entries(groupedData).map(([category, items]) => (
                    <CategoryRoller
                        key={category}
                        title={category}
                        items={items}
                        cards={useGridCards ? (groupedCards[category] || [])
                            .slice()
                            .sort((a, b) => (a.next?.getTime() ?? Infinity) - (b.next?.getTime() ?? Infinity)) : null}
                        cardById={cardById}
                        favourites={favourites}
                        onToggleFavourite={onToggleFavourite}
                    />
                ))}
            </div>
        </main>
    );
};

export default EventCollection;
