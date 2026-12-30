import { useState, useEffect } from "react";
import { askLoginToSave } from "../Common/LoginToSave.jsx";
import fetchHero, { peekHero } from "./FetchHero";
import Spinner from "../Spinner/Spinner";
import MainPage from "../Common/MainPage/MainPage";
import Slider from "../Common/Slider/Slider";
import { useAuth } from "../../context/AuthContext";
import { fetchFavourites, toggleFavourite } from "../../api/favourites";
import { getApiErrorMessage } from "../../api/errors.js";
import fetchEvents from "../Common/Event/FetchEvent";
import { preferWebp } from "../Common/webp.js";
import { apiUrl } from "../../api/config.js";
import { fetchScheduleSummary, formatDuration } from "../Common/EventCard/eventCardData.js";
import { groupEvents } from "../../tabs/groups.js";

/** A page with no banners of its own shows photos of its trips instead. */
async function bannersFor(heroType, group) {
    const heroes = group ? [] : await fetchHero(heroType);
    if (heroes.length) return heroes;
    let trips = await fetchEvents(heroType).catch(() => []);
    if (group) {
        const dates = await fetchScheduleSummary().catch(() => new Map());
        trips = groupEvents(group, trips, (trip) => dates.get(trip.event_id)?.next);
    }
    return trips
        .filter((trip) => trip.poster_horizontal_1_url || trip.cover_image_url)
        .slice(0, 5)
        .map((trip) => ({
            id: `trip-${trip.id}`,
            eventId: trip.event_id,
            title: trip.title,
            titleArt: trip.title_art || null,
            video: trip.promo_video_url || null,
            thumbnail: preferWebp(trip.poster_horizontal_1_url || trip.cover_image_url, trip.banner_url ? apiUrl(trip.banner_url) : null),
            photoPhone: trip.photo_phone_url ? apiUrl(trip.photo_phone_url) : null,
            description: trip.short_description,
            details: [formatDuration(trip.duration_days, trip.duration_nights), trip.location].filter(Boolean),
            genres: [],
        }));
}

/** `group`: the page of a group of trips, which has no banners of its own. `bannerOnly`: just the banner, for a page with its own list; `fallback` is shown when there is no banner. */
function Hero({ heroType, tab, group, bannerOnly = false, fallback = null }) {
    // A page opened before shows its banners at once (no loading screen).
    const [events, setEvents] = useState(() => (!group && peekHero(heroType)) || []);
    const [isLoading, setIsLoading] = useState(() => Boolean(group) || !peekHero(heroType)?.length);
    const [error, setError] = useState(null);
    const [favourites, setFavourites] = useState(new Set());

    const { user } = useAuth();

    useEffect(() => {
        let isMounted = true;

        const loadData = async () => {
            const ready = group ? null : peekHero(heroType);
            if (ready?.length) {
                setEvents(ready);
                setIsLoading(false);
            } else {
                setIsLoading(true);
            }
            setError(null);

            try {
                const heroes = await bannersFor(heroType, group);

                if (!isMounted) return;

                // Show the heroes now; favourites fill in when they arrive.
                setEvents(heroes);
                setIsLoading(false);

                let favIds = [];
                if (user) {
                    try {
                        const token = await user.getIdToken();
                        favIds = await fetchFavourites(token);
                    } catch (err) {
                        console.error("Failed to load favourites", err);
                    }
                }

                if (isMounted) setFavourites(new Set(favIds));
            } catch (err) {
                if (isMounted) {
                    setError(getApiErrorMessage(err, "Failed to load hero events"));
                }
            } finally {
                if (isMounted) {
                    setIsLoading(false);
                }
            }
        };

        loadData();

        return () => {
            isMounted = false;
        };
    }, [heroType, group, user]);

    const handleToggleFavourite = async (eventId) => {
        if (!user) {
            askLoginToSave();
            return;
        }

        // Optimistic UI update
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

            // Reconcile with server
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
            console.error("Failed to toggle favourite from hero", err);
        }
    };

    if (bannerOnly) {
        // As tall as the banner, so the list below does not jump.
        if (isLoading) return <div className="flex h-[max(70vh,34rem)] items-center justify-center bg-black sm:h-[80vh] lg:h-screen"><Spinner /></div>;
        if (!events.length) return fallback;
        return <Slider heroContent={events} favourites={favourites} onToggleFavourite={handleToggleFavourite} />;
    }

    /* ---------- LOADING STATE ---------- */
    if (isLoading) {
        return (
            <div className="
        bg-black text-white
        min-h-screen
        flex items-center justify-center
      ">
                <Spinner />
            </div>
        );
    }

    /* ---------- ERROR STATE ---------- */
    if (error) {
        return (
            <div className="
        bg-black text-white
        min-h-[60vh] md:min-h-screen
        flex items-center justify-center
        text-center px-4
      ">
                Error: {error}
            </div>
        );
    }

    /* ---------- EMPTY STATE ---------- */
    if (!events.length) {
        return (
            <div className="
        bg-black text-white
        min-h-[60vh] md:min-h-screen
        flex items-center justify-center
        text-center px-4
      ">
                {tab ? (
                    <div>
                        <p className="font-bebas text-4xl uppercase tracking-widest sm:text-5xl">{tab.name}</p>
                        <p className="mt-3 text-gray-400">New dates are coming soon.</p>
                    </div>
                ) : "No events found"}
            </div>
        );
    }

    /* ---------- MAIN HERO ---------- */
    return (
        <section
            className="
        bg-black text-white
        w-full
        min-h-[70vh] md:min-h-screen
        overflow-hidden
        relative
      "
        >
            <MainPage
                heroType={heroType}
                tab={tab}
                heroContent={events}
                favourites={favourites}
                onToggleFavourite={handleToggleFavourite}
            />
        </section>
    );
}

export default Hero;
