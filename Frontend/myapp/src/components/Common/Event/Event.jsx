import React, { useEffect, useState } from "react";
import EventCollection from "../EventCollection/EventCollection";
import fetchEvents, { peekEvents } from "./FetchEvent";
import Spinner from "../../Spinner/Spinner";
import { useAuth } from "../../../context/AuthContext";
import { fetchFavourites, toggleFavourite } from "../../../api/favourites";
import { getApiErrorMessage } from "../../../api/errors.js";

const Event = ({ heroType }) => {
    // Events already loaded (e.g. in the background) show at once.
    const [events, setEvents] = useState(() => peekEvents(heroType) || []);
    const [loading, setLoading] = useState(() => !peekEvents(heroType));
    const [error, setError] = useState(null);
    const [favourites, setFavourites] = useState(new Set());

    const { user } = useAuth();

    useEffect(() => {
        let mounted = true;

        const loadData = async () => {
            try {
                const ready = peekEvents(heroType);
                if (ready) {
                    setEvents(ready);
                    setLoading(false);
                } else {
                    setLoading(true);
                }
                setError(null);

                const eventsData = await fetchEvents(heroType);

                let favIds = [];
                if (user) {
                    const token = await user.getIdToken();
                    favIds = await fetchFavourites(token);
                }

                if (!mounted) return;

                setEvents(eventsData);
                setFavourites(new Set(favIds));
            } catch (err) {
                if (mounted) {
                    setError(getApiErrorMessage(err, "Failed to load events"));
                }
            } finally {
                if (mounted) {
                    setLoading(false);
                }
            }
        };

        loadData();

        return () => {
            mounted = false;
        };
    }, [heroType, user]);

    const handleToggleFavourite = async (eventId) => {
        if (!user) {
            alert("Please login to save favourites.");
            return;
        }

        // Optimistic UI update for instant feedback
        setFavourites((prev) => {
            const next = new Set(prev);
            if (next.has(eventId)) {
                next.delete(eventId);
            } else {
                next.add(eventId);
            }
            return next;
        });

        try {
            const token = await user.getIdToken();
            const isFavourite = await toggleFavourite(eventId, token);

            // Reconcile with server result
            setFavourites((prev) => {
                const next = new Set(prev);
                if (isFavourite) {
                    next.add(eventId);
                } else {
                    next.delete(eventId);
                }
                return next;
            });
        } catch (err) {
            console.error("Failed to toggle favourite", err);
        }
    };

    // As tall as the finished list, so the footer below does not jump when events arrive.
    if (loading) return <div className="min-h-screen text-white text-center pt-20">
        <Spinner />
    </div>;
    if (error) return <div className="text-red-500 text-center mt-20">{error}</div>;
    if (!events.length) {
        return (
            <div className="text-gray-400 text-center mt-20">
                No events available right now.
            </div>
        );
    }

    return (
        <div className="min-h-screen font-sans ml-0 sm:ml-10 mt-4">
            <EventCollection
                heroType={heroType}
                data={events}
                favourites={favourites}
                onToggleFavourite={handleToggleFavourite}
            />
        </div>
    );
};

export default Event;
