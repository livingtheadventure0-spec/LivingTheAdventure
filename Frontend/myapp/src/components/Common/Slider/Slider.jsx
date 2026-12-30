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

                {/* Content */}
                <div
                    className={`relative z-20 h-full flex items-center pt-14 sm:pt-0 px-4 sm:px-6 lg:px-10 origin-left transition-all ease-out ${idle
                        ? "translate-y-[27vh] scale-[0.88] opacity-40 duration-[1200ms]"
                        : "translate-y-0 scale-100 opacity-100 duration-300"
                        }`}
                >
                    <div className="container mx-auto px-0 sm:px-4 md:px-20 lg:px-24 lg:ml-16">

                        {/* TITLE */}
                        <h2 className="
              text-xl
              sm:text-2xl
              md:text-3xl
              lg:text-4xl
              font-bold
              mb-3 lg:mb-4
              uppercase
            ">
                            {art ? (
                                <img
                                    key={art.url}
                                    src={art.url}
                                    alt={activeHero.title}
                                    onError={artFailed}
                                    className="max-h-[12vh] max-w-[min(51vw,11.6rem)] object-contain object-left drop-shadow-[0_4px_14px_rgba(0,0,0,0.6)] sm:max-h-[17.6vh] sm:max-w-[16rem] lg:max-w-[22.4rem]"
                                />
                            ) : activeHero.title}
                        </h2>

                        {/* META */}
                        <div className="flex flex-wrap gap-2 sm:gap-3 mb-2 text-white/85 text-sm sm:text-base font-medium capitalize">
                            {(activeHero.details || []).map(d => (
                                <span key={d}>{d}</span>
                            ))}
                        </div>

                        {/* DESCRIPTION */}
                        <p className="
              max-w-xl
              text-[15px] leading-relaxed sm:text-base md:text-lg
              mb-4 sm:mb-6
            ">
                            {activeHero.description}
                        </p>

                        {/* GENRES */}
                        <div className="flex flex-wrap gap-2 mb-4 sm:mb-6 md:pr-0 text-white/85 text-sm">
                            {(activeHero.genres || []).map((g, i) => (
                                <span key={g}>
                                    {g}{i < activeHero.genres.length - 1 && " •"}
                                </span>
                            ))}
                        </div>

                        {/* CTA + THUMBNAILS */}
                        <div className="relative flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6 mb-6 lg:mb-10">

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
                                    className="bg-white text-black font-bold min-h-11 min-w-32 py-2 sm:py-2.5 lg:py-3 px-5 sm:px-6 lg:px-8 rounded-lg text-sm sm:text-base transition-colors hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black disabled:cursor-not-allowed disabled:opacity-60"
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
                            <div className="
                flex gap-2
                overflow-x-auto
                sm:overflow-visible
                sm:absolute sm:right-0 sm:top-1
                md:pt-0
                pt-5
                pb-2 sm:pb-0
              ">
                                {heroContent.map(hero => (
                                    <button
                                        key={hero.id}
                                        onClick={() => changeHero(hero)}
                                        className={`
                      w-20 h-12 shrink-0
                      sm:w-24 sm:h-16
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
