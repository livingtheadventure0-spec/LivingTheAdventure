import React, { useEffect, useState } from "react";
import { askLoginToSave } from "../LoginToSave.jsx";
import EventCollection from "../EventCollection/EventCollection";
import fetchEvents, { peekEvents } from "./FetchEvent";
import Spinner from "../../Spinner/Spinner";
import { useAuth } from "../../../context/AuthContext";
import { fetchFavourites, toggleFavourite } from "../../../api/favourites";
import { getApiErrorMessage } from "../../../api/errors.js";
import { loadTabs, peekGroups, peekTabs } from "../../../tabs/tabs.js";

const isReady = (heroType) => Boolean(peekEvents(heroType) && peekTabs());

const Event = ({ heroType, tab }) => {
    // Events already loaded (e.g. in the background) show at once.
    const [events, setEvents] = useState(() => peekEvents(heroType) || []);
    const [loading, setLoading] = useState(() => !isReady(heroType));
    // The Tab manager's order (home page rows) and poster direction (null: the server didn't say).
    const [tabs, setTabs] = useState(() => peekTabs() || null);
    const [groups, setGroups] = useState(peekGroups);
    const [error, setError] = useState(null);
    const [favourites, setFavourites] = useState(new Set());

    const { user } = useAuth();

    useEffect(() => {
        let mounted = true;

        const loadData = async () => {
            try {
                if (isReady(heroType)) {
                    setEvents(peekEvents(heroType));
                    setLoading(false);
                } else {
                    setLoading(true);
                }
                setError(null);

                const [eventsData, tabList] = await Promise.all([
                    fetchEvents(heroType),
                    loadTabs().catch(() => null),
                ]);

                let favIds = [];
                if (user) {
                    const token = await user.getIdToken();
                    favIds = await fetchFavourites(token);
                }

                if (!mounted) return;

                setTabs(tabList);
                setGroups(peekGroups());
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
            askLoginToSave();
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
        <div className="min-h-screen font-sans ml-0 sm:ml-10 sm:mt-4">
            <EventCollection
                heroType={heroType}
                tab={tab}
                tabs={tabs}
                groups={groups}
                data={events}
                favourites={favourites}
                onToggleFavourite={handleToggleFavourite}
            />
        </div>
    );
};

export default Event;
