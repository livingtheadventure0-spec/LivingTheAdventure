/** The name picture of an event; `show` decides what the website uses. The picture is kept when "text" is chosen. */
export const EMPTY_TITLE_ART = {
    show: "text",
    url: "",
    vertical: { place: "bottom-center", size: "medium" },
    horizontal: { place: "bottom-left", size: "medium" },
};

/** What to save: nothing at all for an event that never had a picture. */
export const titleArtToSave = (art) => (art.url ? art : null);

/** Fine changes to the place and size, all optional. Same as in Frontend/myapp/src/components/Common/useTitleArt.js. */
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
