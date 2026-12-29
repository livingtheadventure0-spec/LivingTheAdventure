import VerticalEventCard from "./VerticalEventCard";
import HorizontalEventCard from "./HorizontalCard";

/**
 * An event's poster, the same on every page. `shape` and `size` are chosen for its tab in the admin;
 * size "fill" takes the width of its place. `saveOnPhone`: show the save button on phones too.
 */
const EventCard = ({ item, card, shape = "vertical", size = "medium", favourites, onToggleFavourite, saveOnPhone = false }) => {
    const Card = shape === "horizontal" ? HorizontalEventCard : VerticalEventCard;
    return (
        <Card
            item={item}
            card={card}
            size={size}
            isFavourite={favourites instanceof Set && favourites.has(item.event_uuid || item.id)}
            onToggleFavourite={onToggleFavourite}
            saveOnPhone={saveOnPhone}
        />
    );
};

export default EventCard;
