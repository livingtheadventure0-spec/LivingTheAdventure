import { useState } from "react";

/** "bottom-left" -> ["bottom", "left"] */
export const placeOf = (art, shape) => (art?.[shape]?.place || (shape === "horizontal" ? "bottom-left" : "bottom-center")).split("-");

/** [the name picture to show (or null: show the written name), what to call if it cannot load] */
export function useTitleArt(art) {
    const [broken, setBroken] = useState(null);
    const shown = art?.show === "image" && art.url && art.url !== broken ? art : null;
    return [shown, () => setBroken(art?.url)];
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

/** Would a name at the top of a vertical poster run under the button in its top right corner? */
export function reachesTopRight(art) {
    const [row, column] = placeOf(art, "vertical");
    const { size, scale, x } = { ...ADJUST, size: "medium", ...art.vertical };
    const width = ({ small: 0.55, medium: 0.78, large: 1 }[size] * scale) / 100;
    const end = { left: width, center: 0.5 + width / 2, right: 1 }[column] + x / 100;
    return row === "top" && end > 0.8;
}
