import fetchEvents from "../Common/Event/FetchEvent";

/** Every event of a type, in the shape the View all page uses. Shares its answer with the menu pages. */
const fetchEventsByType = async (event_type) => {
    const events = await fetchEvents(event_type);
    return events.map(event => ({
        id: event.id,
        // Used for favourites + stable identifiers across lists/details
        event_uuid: event.event_uuid ?? event.event_id ?? event.id,
        title: event.title,
        imageUrl: event.cover_image_url,
        description: event.short_description,
        category: event.adventure_activity_category,
        difficulty: event.adventure_difficulty_level,
        durationDays: event.duration_days,
        durationNights: event.duration_nights,
        location: event.location,
        raw: event // optional: keep original
    }));
};

export default fetchEventsByType;
