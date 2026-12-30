import { useEffect, useRef, useState } from "react";
import Photo from "../../../Common/Photo.jsx";
import { preferWebp } from "../../../Common/webp.js";
import { adjustStyles, placeOf, useTitleArt } from "../../../Common/useTitleArt.js";

// A name picture moves the words of the banner to its chosen place (phones keep them in the middle).
const ROW = { top: "sm:items-start", middle: "", bottom: "sm:items-end" };
const COLUMN = { left: "sm:items-start sm:text-left", center: "", right: "sm:items-end sm:text-right" };
// The largest width and height of the name picture. Posters have their own sizes (Common/TitleArt.jsx).
const ART_REM = { small: 14.4, medium: 24, large: 35.2 };
const ART_PHONE_WIDTH = 80; // % of the words' width
const ART_HEIGHT = 27.2; // % of the screen

function Hero({
    promo_video,
    event_type,
    event_title,
    title_art,
    event_description,
    event_poster,
    event_poster_phone,
}) {
    const videoRef = useRef(null);
    const [art, artFailed] = useTitleArt(title_art);
    const [row, column] = art ? placeOf(art, "horizontal") : ["middle", "center"];
    const artScale = (art?.horizontal?.scale ?? 100) / 100;

    const [minTimePassed, setMinTimePassed] = useState(false);
    const [videoReady, setVideoReady] = useState(false);
    const [showVideo, setShowVideo] = useState(false);
    const [fade, setFade] = useState(false);
    // Phones hide this video (it is `sm:block`), so they keep the poster and
    // never download the video; otherwise the poster faded out to a black hero.
    const [isPhone] = useState(() => Boolean(window.matchMedia?.("(max-width: 639px)").matches));

    // Phones get a copy cropped to their shape; the normal poster if that one cannot be made.
    const poster = (isPhone && preferWebp(event_poster, event_poster_phone)) || event_poster;

    // Keep the poster as the immediate hero visual. Do not request the original
    // video until the initial page content has had time to render.
    useEffect(() => {
        if (isPhone) return undefined;
        const timer = setTimeout(() => setMinTimePassed(true), 3000);
        return () => clearTimeout(timer);
    }, [isPhone]);

    useEffect(() => {
        if (minTimePassed && videoReady) {
            setFade(true);

            const fadeTimer = setTimeout(() => {
                setShowVideo(true);
                setFade(false);
                if (videoRef.current) {
                    videoRef.current.play().catch(() => {});
                }
            }, 1000);

            return () => clearTimeout(fadeTimer);
        }
    }, [minTimePassed, videoReady]);

    return (
        <section className={`relative isolate flex min-h-[min(780px,88svh)] w-full items-center justify-center overflow-hidden bg-black px-4 py-20 sm:px-6 sm:py-24 md:min-h-[80vh] md:px-8 ${ROW[row]}`}>
            {/* Load the poster first; it is the immediate visual fallback. */}
            {poster && (
                <Photo
                    src={poster}
                    alt={event_title || "Event poster"}
                    width="1920"
                    height="1080"
                    fetchPriority="high"
                    decoding="async"
                    className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-1000 ${showVideo ? "opacity-0" : "opacity-100"}`}
                />
            )}

            {/* Defer fetching the original video; do not transcode or replace it. */}
            {promo_video && (
                <video
                    ref={videoRef}
                    src={minTimePassed ? promo_video : undefined}
                    muted
                    playsInline
                    preload="metadata"
                    loop
                    aria-hidden="true"
                    className={`absolute inset-0 hidden h-full w-full object-cover transition-opacity duration-1000 sm:block ${showVideo ? "opacity-100" : "opacity-0"}`}
                    onLoadedData={() => setVideoReady(true)}
                />
            )}

            <div className={`pointer-events-none absolute inset-0 bg-black transition-opacity duration-1000 ${fade ? "opacity-100" : "opacity-0"}`} />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/65 via-black/45 to-black/80" />

            {/* Responsive content stays inside the hero at every screen width. */}
            <div className={`relative z-10 mx-auto flex w-full min-w-0 flex-col items-center text-center ${art ? "max-w-7xl" : "max-w-5xl"} ${COLUMN[column]}`}>
                {event_type && (
                    <p className="mb-3 text-xs font-medium uppercase tracking-[0.22em] text-gray-200 sm:mb-4 sm:text-sm md:text-base">
                        {event_type}
                    </p>
                )}

                {art ? (
                    <h1 className={`flex w-full flex-col items-center ${COLUMN[column]}`}>
                        <img src={art.url} alt={event_title} onError={artFailed} className="object-contain" style={{ maxWidth: `min(${ART_PHONE_WIDTH}%, ${(ART_REM[art.horizontal?.size] || ART_REM.medium) * artScale}rem)`, maxHeight: `${ART_HEIGHT * artScale}svh`, filter: adjustStyles(art.horizontal, row, column).picture.filter }} />
                    </h1>
                ) : (
                <h1 className="w-full max-w-full break-words [overflow-wrap:anywhere] font-bebas text-4xl uppercase leading-[1.05] tracking-[0.08em] text-white drop-shadow-lg sm:text-5xl sm:tracking-[0.12em] md:text-6xl lg:text-7xl">
                    {event_title}
                </h1>
                )}

                {event_description && (
                    <p className="mt-4 w-full max-w-3xl break-words [overflow-wrap:anywhere] text-sm leading-6 tracking-wide text-gray-100/95 drop-shadow-md sm:mt-5 sm:text-base sm:leading-7 md:text-lg md:leading-8 line-clamp-5 sm:line-clamp-6">
                        {event_description}
                    </p>
                )}
            </div>
        </section>
    );
}

export default Hero;
