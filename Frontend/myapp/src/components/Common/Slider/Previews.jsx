import { useLayoutEffect, useRef } from "react";
import Photo from "../Photo.jsx";

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

// The banner on screen is first and clear. The next ones stand further back.
const DEPTH = ["border-2 border-white opacity-100", "scale-[0.94] opacity-65", "scale-[0.88] opacity-45"];

/** The small photos: the one playing is always first. On a change the row slides
    left by itself, and the banner that just ended comes back in from the background. */
function Previews({ heroes, activeId, onPick }) {
    const row = useRef(null);
    const placesBefore = useRef(null);

    const start = Math.max(0, heroes.findIndex((hero) => hero.id === activeId));
    const ordered = [...heroes.slice(start), ...heroes.slice(0, start)];
    const orderKey = ordered.map((hero) => hero.id).join("|");

    useLayoutEffect(() => {
        const items = [...row.current.children];
        const places = new Map(orderKey.split("|").map((id, place) => [id, place]));
        const before = placesBefore.current;
        placesBefore.current = places;
        if (!before || items.length < 2) return;

        row.current.scrollLeft = 0;
        if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

        const step = items[1].offsetLeft - items[0].offsetLeft;
        [...places].forEach(([id, place]) => {
            const old = before.get(id);
            if (old === undefined || old === place) return;
            items[place].animate(
                old > place
                    ? [{ translate: `${(old - place) * step}px 0` }, { translate: "0 0" }]
                    : [{ opacity: 0, scale: 0.6 }, {}],
                { duration: old > place ? 700 : 900, easing: EASE, fill: "backwards", delay: old > place ? 0 : 200 },
            );
        });
    }, [orderKey]);

    return (
        <div ref={row} className="flex gap-2 overflow-x-auto sm:overflow-visible">
            {ordered.map((hero, place) => (
                <button
                    key={hero.id}
                    type="button"
                    onClick={() => onPick(hero)}
                    aria-current={place === 0 ? "true" : undefined}
                    className={`h-12 w-20 shrink-0 overflow-hidden rounded-lg transition-[opacity,scale] duration-700 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white sm:h-14 sm:w-[5.25rem] ${DEPTH[Math.min(place, DEPTH.length - 1)]}`}
                >
                    <Photo
                        src={hero.thumbnailSmall || hero.thumbnail}
                        alt={hero.title}
                        width="96"
                        height="64"
                        sizes="(min-width: 640px) 96px, 80px"
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                    />
                </button>
            ))}
        </div>
    );
}

export default Previews;
