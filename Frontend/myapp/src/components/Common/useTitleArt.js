import { useState } from "react";

/** "bottom-left" -> ["bottom", "left"] */
export const placeOf = (art, shape) => (art?.[shape]?.place || (shape === "horizontal" ? "bottom-left" : "bottom-center")).split("-");

/** [the name picture to show (or null: show the written name), what to call if it cannot load] */
export function useTitleArt(art) {
    const [broken, setBroken] = useState(null);
    const shown = art?.show === "image" && art.url && art.url !== broken ? art : null;
    return [shown, () => setBroken(art?.url)];
}
