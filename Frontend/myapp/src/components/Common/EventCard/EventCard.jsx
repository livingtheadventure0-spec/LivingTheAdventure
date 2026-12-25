import VerticalEventCard from "./VerticalEventCard";
import HorizontalEventCard from "./HorizontalCard";

/** A poster on the home page, in the direction and size chosen for its tab in the admin. */
const EventCard = ({ item, card, shape = "vertical", size = "medium", favourites, onToggleFavourite }) => {
    const Card = shape === "horizontal" ? HorizontalEventCard : VerticalEventCard;
    return (
        <Card
            item={item}
            card={card}
            size={size}
            isFavourite={favourites instanceof Set && favourites.has(item.event_uuid || item.id)}
            onToggleFavourite={onToggleFavourite}
        />
    );
};

export default EventCard;
