import { adjustStyles, placeOf } from "./useTitleArt.js";

// The event's name as a picture (a see-through PNG), placed on a poster the way
// the team chose in the admin. The same places and sizes as in
// AdminFrontend/my-project/src/CreateEvent/TitleArtPicker.jsx and Backend/event/title_art.py.
const ROW = { top: "items-start", middle: "items-center", bottom: "items-end" };
const COLUMN = { left: "justify-start", center: "justify-center", right: "justify-end" };
const SIZE = {
    vertical: { small: "max-w-[55%] max-h-[22%]", medium: "max-w-[78%] max-h-[32%]", large: "max-w-full max-h-[45%]" },
    horizontal: { small: "max-w-[32%] max-h-[32%]", medium: "max-w-[48%] max-h-[48%]", large: "max-w-[68%] max-h-[65%]" },
};
const SHADE = { top: "bg-gradient-to-b from-black/60 to-transparent to-50%", middle: "bg-black/20", bottom: "bg-gradient-to-t from-black/70 to-transparent to-50%" };

/**
 * The picture over a poster. `className`: room to keep free for other things on the poster.
 * `pictureRef`, `onLoad`, `pictureClass` and `shadeClass` let a card move the name when it is hovered.
 */
export default function TitleArt({ art, shape, onError, className = "p-3", pictureRef, onLoad, pictureClass = "", shadeClass = "" }) {
    const [row, column] = placeOf(art, shape);
    const styles = adjustStyles(art[shape], row, column);
    return (
        <div className="pointer-events-none absolute inset-0">
            <div className={`absolute inset-0 ${shadeClass}`}>
                <div className={`h-full w-full ${SHADE[row]}`} style={styles.shade} />
            </div>
            <div style={styles.move} className={`relative flex h-full w-full ${ROW[row]} ${COLUMN[column]} ${className}`}>
                <img
                    ref={pictureRef}
                    src={art.url}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    onLoad={onLoad}
                    onError={onError}
                    style={styles.picture}
                    className={`object-contain ${SIZE[shape][art[shape]?.size] || SIZE[shape].medium} ${pictureClass}`}
                />
            </div>
        </div>
    );
}
