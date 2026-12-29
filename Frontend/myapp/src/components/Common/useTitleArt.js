import { useState } from "react";

/** "bottom-left" -> ["bottom", "left"] */
export const placeOf = (art, shape) => (art?.[shape]?.place || (shape === "horizontal" ? "bottom-left" : "bottom-center")).split("-");

/** [the name picture to show (or null: show the written name), what to call if it cannot load] */
export function useTitleArt(art) {
    const [broken, setBroken] = useState([]);
    // The small copy first (`small`, on posters), then the full-size picture.
    const url = art?.show === "image" ? [art.small, art.url].find((link) => link && !broken.includes(link)) : null;
    return [url ? { ...art, url } : null, () => setBroken((links) => [...links, url])];
}

/** Fine changes to the place and size, all optional. Same as in AdminFrontend/my-project/src/CreateEvent/titleArt.js. */
export const ADJUST = { scale: 100, x: 0, y: 0, shadow: 50, shade: 100 };

/** The styles for one poster: `move` for the box, `picture` for the name, `shade` for the dark layer. */
export function adjustStyles(spot, row, column) {
    const { scale, x, y, shadow, shade } = { ...ADJUST, ...spot };
    const s = shadow / 50;
    return {
        move: x || y ? { transform: `translate(${x}%, ${y}%)` } : undefined,
        picture: {
            filter: shadow ? `drop-shadow(0 ${2 * s}px ${3 + 3 * s}px rgba(0,0,0,${Math.min(1, 0.6 * s)}))` : "none",
            ...(scale !== 100 && { transform: `scale(${scale / 100})`, transformOrigin: `${column} ${row === "middle" ? "center" : row}` }),
        },
        shade: { opacity: shade / 100 },
    };
}

/** Would a name at the top of a poster run under the button in its top right corner (from `edge` of the width)? */
export function reachesTopRight(art, shape, edge = 0.8) {
    const [row, column] = placeOf(art, shape);
    const { size, scale, x } = { ...ADJUST, size: "medium", ...art[shape] };
    const widths = shape === "horizontal" ? { small: 0.32, medium: 0.48, large: 0.68 } : { small: 0.55, medium: 0.78, large: 1 };
    const width = (widths[size] * scale) / 100;
    const end = { left: width, center: 0.5 + width / 2, right: 1 }[column] + x / 100;
    return row === "top" && end > edge;
}

/** Where an element sits inside the poster once nothing on it is moving. */
function placeIn(poster, element) {
    let left = 0, top = 0;
    for (let el = element; el && el !== poster; el = el.offsetParent) { left += el.offsetLeft; top += el.offsetTop; }
    return { left, top, width: element.offsetWidth, height: element.offsetHeight };
}

/**
 * Works out how the name picture gets from its place on the poster to `target`, its place
 * above the details, and leaves the answer on the poster for GLIDE_ON_HOVER below.
 */
export function aimName(poster, picture, target, spot) {
    if (!poster || !picture?.offsetWidth || !target?.offsetWidth) return;
    const { scale, x, y } = { ...ADJUST, ...spot };
    const from = placeIn(poster, picture);
    const to = placeIn(poster, target);
    const [originX, originY] = getComputedStyle(picture).transformOrigin.split(" ").map(parseFloat);
    // The picture shrinks around its own origin, so the origin's distance to the corner shrinks too.
    const size = to.width / from.width;
    const right = to.left - from.left - originX + size * originX - (x / 100) * poster.offsetWidth;
    const down = to.top - from.top - originY + size * originY - (y / 100) * poster.offsetHeight;
    poster.style.setProperty("--name-x", `${right}px`);
    poster.style.setProperty("--name-y", `${down}px`);
    poster.style.setProperty("--name-size", size / (scale / 100));
}

/** Classes that move the name picture there while the card (`group/card`) is hovered. */
export const GLIDE_ON_HOVER = "transition-[translate,scale] duration-500 ease-in-out motion-reduce:transition-none lg:group-hover/card:[scale:var(--name-size)] lg:group-hover/card:[translate:var(--name-x)_var(--name-y)]";
