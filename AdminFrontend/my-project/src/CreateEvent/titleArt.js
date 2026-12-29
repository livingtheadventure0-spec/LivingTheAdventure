/** The name picture of an event; `show` decides what the website uses. The picture is kept when "text" is chosen. */
export const EMPTY_TITLE_ART = {
    show: "text",
    url: "",
    vertical: { place: "bottom-center", size: "medium" },
    horizontal: { place: "bottom-left", size: "medium" },
};

/** What to save: nothing at all for an event that never had a picture. */
export const titleArtToSave = (art) => (art.url ? art : null);
