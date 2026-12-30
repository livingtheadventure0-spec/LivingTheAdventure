import { useState, useEffect, useMemo } from "react";
import { FaHeart, FaRegHeart } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import Photo from "../Photo.jsx";
import { useTitleArt } from "../useTitleArt.js";
import { fetchScheduleSummary, peekScheduleSummary } from "../EventCard/eventCardData.js";

// After this long with no mouse, touch, key or scroll, the text fades so the video can be watched.
const IDLE_AFTER_MS = 4000;
const ACTIVITY_EVENTS = ["mousemove", "pointerdown", "keydown", "wheel", "scroll", "touchstart"];
const PHONE_QUERY = "(max-width: 639px)";

const isPhoneScreen = () => typeof window !== "undefined" && Boolean(window.matchMedia?.(PHONE_QUERY).matches);

/** Phones only get video on a decent connection and without Data Saver. */
function phoneVideoAllowed() {
    const connection = typeof navigator !== "undefined" ? navigator.connection : null;
    if (!connection) return true;
    if (connection.saveData) return false;
    return !["slow-2g", "2g", "3g"].includes(connection.effectiveType);
}

/** Resolves once the whole page has loaded (photos, styles, scripts). */
const pageLoaded = new Promise((resolve) => {
    if (typeof window === "undefined" || document.readyState === "complete") resolve();
    else window.addEventListener("load", () => resolve(), { once: true });
});

/** Runs `callback` when the page has loaded and the browser has a quiet moment. */
function afterPageLoad(callback) {
    let cancelled = false;
    let idleId = null;
    pageLoaded.then(() => {
        if (cancelled) return;
        idleId = window.requestIdleCallback
            ? window.requestIdleCallback(callback, { timeout: 2000 })
            : window.setTimeout(callback, 300);
    });
    return () => {
        cancelled = true;
        if (idleId === null) return;
        if (window.cancelIdleCallback) window.cancelIdleCallback(idleId);
        else window.clearTimeout(idleId);
    };
}

function Slider({ heroContent = [], favourites, onToggleFavourite }) {
    const navigate = useNavigate();
    const initialHero = useMemo(() => heroContent[0] || null, [heroContent]);
    const [activeHero, setActiveHero] = useState(initialHero);
    const [art, artFailed] = useTitleArt(activeHero?.titleArt);
    const [audioOn, setAudioOn] = useState(false);
    const [fade, setFade] = useState(false);
    const [videoRequested, setVideoRequested] = useState(false);
    const [videoPlaying, setVideoPlaying] = useState(false);
    const [idle, setIdle] = useState(false);
    const [isPhone, setIsPhone] = useState(isPhoneScreen);
    const [phoneFailed, setPhoneFailed] = useState(false);
    const [dates, setDates] = useState(() => peekScheduleSummary() || null);

    useEffect(() => {
        let mounted = true;
        fetchScheduleSummary().then((summary) => { if (mounted) setDates(summary); }).catch(() => {});
        return () => { mounted = false; };
    }, []);

    useEffect(() => {
        const query = window.matchMedia?.(PHONE_QUERY);
        if (!query) return undefined;
        const update = () => setIsPhone(query.matches);
        query.addEventListener?.("change", update);
        return () => query.removeEventListener?.("change", update);
    }, []);

    // Cinema mode: fade the text while the visitor is idle and the video is playing.
    useEffect(() => {
        // On phones the text stays (the screen is small); cinema mode is for bigger screens.
        if (!videoPlaying || isPhone) {
            setIdle(false);
            return undefined;
        }
        let timer = window.setTimeout(() => setIdle(true), IDLE_AFTER_MS);
        const wake = () => {
            setIdle(false);
            window.clearTimeout(timer);
            timer = window.setTimeout(() => setIdle(true), IDLE_AFTER_MS);
        };
        ACTIVITY_EVENTS.forEach((name) => window.addEventListener(name, wake, { passive: true }));
        return () => {
            window.clearTimeout(timer);
            ACTIVITY_EVENTS.forEach((name) => window.removeEventListener(name, wake));
        };
    }, [videoPlaying, isPhone]);

    // The banner photo shows at once; the video only starts downloading after the
    // whole page has loaded, so it never slows the page down (most on phones).
    useEffect(() => {
        setVideoRequested(false);
        setVideoPlaying(false);
        let cancelWait = () => {};
        // A short pause first, so the photo of a newly picked banner shows before its video.
        const timer = setTimeout(() => {
            cancelWait = afterPageLoad(() => setVideoRequested(true));
        }, 1200);
        return () => {
            clearTimeout(timer);
            cancelWait();
        };
    }, [activeHero?.id]);

    useEffect(() => {
        if (heroContent.length) setActiveHero(heroContent[0]);
    }, [heroContent]);

    if (!activeHero) return null;

    const currentIndex = heroContent.findIndex(
        h => h.id === activeHero.id
    );

    const changeHero = (hero) => {
        if (!hero || hero.id === activeHero.id) return;
        setFade(true);
        setTimeout(() => {
            setActiveHero(hero);
            setFade(false);
        }, 300);
    };

    const handleVideoEnd = () => {
        const next = heroContent[(currentIndex + 1) % heroContent.length];
        changeHero(next);
    };

    // Always the original upload at full quality. The banner photo stays on screen
    // until the video is really playing, however long it takes to load.
    // Phones on a very slow connection or with Data Saver keep the photo only.
    const heroVideo = isPhone
        ? (phoneVideoAllowed() ? activeHero.video : null)
        : activeHero.video;

    // Phones get a copy cropped to their shape; the normal photo if that one cannot be made.
    const bannerPhoto = (isPhone && !phoneFailed && activeHero.photoPhone) || activeHero.thumbnailSmall || activeHero.thumbnail;

    // "Book Now" only when there is a date to book ("View trip" otherwise).
    const noDates = Boolean(dates?.size) && !dates.get(activeHero.eventId)?.next;

    const isFavourite =
        favourites instanceof Set && activeHero?.eventId
            ? favourites.has(activeHero.eventId)
            : false;

    return (
        <div className="bg-black text-white">
            <section className="relative h-[max(70vh,34rem)] sm:h-[80vh] lg:h-screen w-full sm:pl-10 md:pl-0 overflow-hidden">

                {/* Small photo first: it shows almost instantly on every screen. */}
                <Photo
                    src={bannerPhoto}
                    onError={() => setPhoneFailed(true)}
                    alt=""
                    width="1600"
                    height="900"
                    fetchPriority="high"
                    decoding="async"
                    aria-hidden="true"
                    className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${fade ? "opacity-0" : "opacity-100"}`}
                />

                {/* The video fades in over the photo only once it is really playing
                    (so iPhones never show a play button). All screens get the small 720p
                    copy when there is one; phones only on a good connection. */}
                {heroVideo && (
                    <video
                        key={`${activeHero.id}-${heroVideo}`}
                        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${videoPlaying && !fade ? "opacity-100" : "opacity-0"}`}
                        src={videoRequested ? heroVideo : undefined}
                        autoPlay
                        muted={!audioOn}
                        playsInline
                        preload="auto"
                        aria-hidden="true"
                        onEnded={handleVideoEnd}
                        onPlaying={() => setVideoPlaying(true)}
                        onPause={() => setVideoPlaying(false)}
                    />
                )}

                {/* Gradient: the dark layer lifts in cinema mode; the bottom fade into the page stays. */}
                <div className={`absolute inset-0 z-10 bg-gradient-to-b from-black/40 via-black/50 to-black transition-opacity ${idle ? "opacity-0 duration-[1500ms]" : "opacity-100 duration-300"}`} />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-40 bg-gradient-to-b from-transparent to-black" />

                {/* Darker behind the text, so it reads on any photo; lifts in cinema mode too. */}
                <div className={`pointer-events-none absolute inset-0 z-10 bg-gradient-to-r from-black/65 via-black/35 to-transparent transition-opacity sm:to-65% ${idle ? "opacity-0 duration-[1500ms]" : "opacity-100 duration-300"}`} />

                {/* Content: small, at the bottom left (a little higher on laptops), so the photo or video stays free.
                    Everything stays readable in cinema mode: only the dark layer behind lifts. */}
                <div
                    className="relative z-20 flex h-full items-end [text-shadow:0_1px_3px_rgba(0,0,0,0.9),0_0_12px_rgba(0,0,0,0.6)] px-4 pb-5 pt-14 sm:px-6 sm:pb-[10vh] lg:px-10 lg:pb-[18vh]"
                >
                    <div className="container mx-auto px-0 sm:px-4 md:px-20 lg:px-24 lg:ml-16">

                        {/* TITLE */}
                        <h2 className="mb-2 text-xl font-bold uppercase sm:mb-3 sm:text-2xl lg:text-3xl">
                            {art ? (
                                <img
                                    key={art.url}
                                    src={art.url}
                                    alt={activeHero.title}
                                    onError={artFailed}
                                    className="max-h-[11vh] max-w-[min(48vw,10.5rem)] object-contain object-left drop-shadow-[0_4px_14px_rgba(0,0,0,0.6)] sm:max-h-[16vh] sm:max-w-[14.5rem] lg:max-w-[19rem]"
                                />
                            ) : activeHero.title}
                        </h2>

                        {/* META: on phones the genres share this line, to save room */}
                        <p className="mb-1 text-[13px] font-medium capitalize text-white/85 sm:text-sm">
                            {(activeHero.details || []).join(" • ")}
                            {activeHero.genres?.length > 0 && (
                                <span className="sm:hidden">{activeHero.details?.length > 0 && " • "}{activeHero.genres.join(" • ")}</span>
                            )}
                        </p>

                        {/* DESCRIPTION */}
                        <p className="mb-3 max-w-xl text-sm leading-snug text-white sm:mb-2 sm:text-base sm:leading-normal">
                            {activeHero.description}
                        </p>

                        {/* GENRES */}
                        {activeHero.genres?.length > 0 && <p className="mb-2 hidden text-sm text-white/85 sm:block">{activeHero.genres.join(" • ")}</p>}

                        {/* CTA + THUMBNAILS */}
                        <div className="relative flex flex-col sm:flex-row gap-3 sm:mt-4 sm:items-end sm:gap-6">

                            {/* CTA */}
                            <div className="flex gap-3 sm:gap-4">
                                <button
                                    type="button"
                                    onClick={() => {
                                        const eventId = activeHero?.eventId;

                                        if (eventId !== undefined && eventId !== null && String(eventId).trim()) {
                                            navigate(`/eventDetails/${encodeURIComponent(String(eventId).trim())}`);
                                        }
                                    }}
                                    disabled={activeHero?.eventId === undefined || activeHero?.eventId === null || !String(activeHero?.eventId).trim()}
                                    className="bg-white text-black [text-shadow:none] font-bold min-h-11 min-w-28 py-2 px-5 sm:px-6 rounded-lg text-sm sm:text-base transition-colors hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                    {noDates ? "View trip" : "Book Now"}
                                </button>

                                <button
                                    className="
                  bg-white/20 text-white
                  flex min-w-11 items-center justify-center sm:p-3
                  rounded-xl transition-colors hover:bg-white/30
                  focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white
                "
                                    type="button"
                                    aria-pressed={isFavourite}
                                    aria-label={isFavourite ? `Remove ${activeHero.title} from saved trips` : `Save ${activeHero.title}`}
                                    title={isFavourite ? "Saved" : "Save this trip"}
                                    onClick={() =>
                                        onToggleFavourite &&
                                        activeHero?.eventId &&
                                        onToggleFavourite(activeHero.eventId)
                                    }
                                >
                                    {isFavourite ? (
                                        <FaHeart className="h-4 w-4 sm:h-5 sm:w-5" />
                                    ) : (
                                        <FaRegHeart className="h-4 w-4 sm:h-5 sm:w-5" />
                                    )}
                                </button>
                            </div>

                            {/* Thumbnails */}
                            <div className="flex gap-2 overflow-x-auto sm:absolute sm:bottom-0 sm:right-0 sm:overflow-visible">
                                {heroContent.map(hero => (
                                    <button
                                        key={hero.id}
                                        onClick={() => changeHero(hero)}
                                        className={`
                      w-20 h-12 shrink-0
                      sm:w-[5.25rem] sm:h-14
                      overflow-hidden rounded-lg
                      transition-all duration-300
                      ${activeHero.id === hero.id
                                                ? "border-2 border-white opacity-100"
                                                : "opacity-60 hover:opacity-100"}
                    `}
                                    >
                                        <Photo
                                            src={hero.thumbnailSmall || hero.thumbnail}
                                            alt={hero.title}
                                            width="96"
                                            height="64"
                                            sizes="(min-width: 640px) 96px, 80px"
                                            loading="lazy"
                                            decoding="async"
                                            className="w-full h-full object-cover"
                                        />
                                    </button>
                                ))}
                            </div>

                        </div>
                    </div>
                </div>
            </section>
        </div>
    );
}

export default Slider;
