import { Image as ImageIcon, Minus, Plus, RotateCcw, Type } from "lucide-react";
import ImageUploadField from "./Imageuploadfield";
import { ADJUST, adjustStyles } from "./titleArt";
import { titlePng } from "./titlePng";

// The same places and sizes as in Frontend/myapp/src/components/Common/TitleArt.jsx
// and Backend/event/title_art.py, so the preview matches the website.
const ROWS = ["top", "middle", "bottom"];
const COLUMNS = ["left", "center", "right"];
const ROW = { top: "items-start", middle: "items-center", bottom: "items-end" };
const COLUMN = { left: "justify-start", center: "justify-center", right: "justify-end" };
const SIZE = {
    vertical: { small: "max-w-[55%] max-h-[22%]", medium: "max-w-[78%] max-h-[32%]", large: "max-w-full max-h-[45%]" },
    horizontal: { small: "max-w-[32%] max-h-[32%]", medium: "max-w-[48%] max-h-[48%]", large: "max-w-[68%] max-h-[65%]" },
};
const SHADE = { top: "bg-gradient-to-b from-black/60 to-transparent to-50%", middle: "bg-black/20", bottom: "bg-gradient-to-t from-black/70 to-transparent to-50%" };

const SHOW = [
    { value: "text", label: "Text", hint: "The event name, written as now.", Icon: Type },
    { value: "image", label: "PNG picture", hint: "Your designed name, placed on the poster.", Icon: ImageIcon },
];

const chosen = "border-[#0F3D91] bg-[#0F3D91] text-white";
const notChosen = "border-[#E3E8F0] bg-white text-[#334155] hover:border-[#1E4FB4]";

const side = (minus, plus) => (n) => (n ? `${Math.abs(n)} ${n < 0 ? minus : plus}` : "0");
const CONTROLS = [
    { key: "scale", label: "Size", min: 50, max: 200, step: 5, show: (n) => `${n}%` },
    { key: "x", label: "Left / right", min: -50, max: 50, step: 1, show: side("left", "right") },
    { key: "y", label: "Up / down", min: -50, max: 50, step: 1, show: side("up", "down") },
    { key: "shadow", label: "Shadow", min: 0, max: 100, step: 5, show: (n) => (n ? `${n}%` : "Off") },
    { key: "shade", label: "Dark behind name", min: 0, max: 100, step: 5, show: (n) => (n ? `${n}%` : "Off") },
];

/** A slider with − and + for small steps. */
function Adjust({ control, poster, value, onChange }) {
    const { key, label, min, max, step, show } = control;
    const id = `${poster}-${key}`;
    const to = (n) => onChange(Math.min(max, Math.max(min, n)));
    const button = "grid h-8 w-8 shrink-0 place-items-center rounded-md border border-[#E3E8F0] bg-white text-[#334155] transition-colors hover:border-[#1E4FB4] disabled:opacity-40";
    return (
        <div>
            <div className="mb-1 flex items-center justify-between text-xs">
                <label htmlFor={id} className="font-medium text-[#0F172A]">{label}</label>
                <span className="tabular-nums text-[#5B6475]">{show(value)}</span>
            </div>
            <div className="flex items-center gap-2">
                <button type="button" aria-label={`${label}: less`} disabled={value <= min} onClick={() => to(value - step)} className={button}><Minus size={14} aria-hidden="true" /></button>
                <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={show(value)} onChange={(event) => to(Number(event.target.value))} className="h-8 w-full min-w-0 cursor-pointer accent-[#0F3D91]" />
                <button type="button" aria-label={`${label}: more`} disabled={value >= max} onClick={() => to(value + step)} className={button}><Plus size={14} aria-hidden="true" /></button>
            </div>
        </div>
    );
}

/** One poster: a preview, and where and how big the name is on it. */
function PosterSpot({ shape, title, hint, photo, url, spot, onChange }) {
    const [row, column] = spot.place.split("-");
    const adjust = { ...ADJUST, ...spot };
    const styles = adjustStyles(spot, row, column);
    const adjusted = Object.keys(ADJUST).some((key) => adjust[key] !== ADJUST[key]);
    return (
        <div className="min-w-0 rounded-2xl border border-[#E3E8F0] p-4">
            <p className="text-sm font-semibold text-[#0F172A]">{title}</p>
            <p className="mt-0.5 text-xs leading-5 text-[#5B6475]">{hint}</p>

            {/* On phones it stays in view while the sliders below are moved. */}
            <div className="mt-3 flex h-60 items-center justify-center bg-white max-md:sticky max-md:top-16 max-md:z-10 max-md:py-2">
                <div className={`relative overflow-hidden rounded-xl bg-[#334155] ${shape === "vertical" ? "aspect-[2/3] h-full" : "aspect-[5/3] w-full max-w-sm"}`}>
                    {photo && <img src={photo} alt="" className="h-full w-full object-cover" />}
                    <div className="absolute inset-0">
                        <div className={`absolute inset-0 ${SHADE[row]}`} style={styles.shade} />
                        <div style={styles.move} className={`relative flex h-full w-full p-3 ${ROW[row]} ${COLUMN[column]}`}>
                            {url && <img src={url} alt="Preview of the name" style={styles.picture} className={`object-contain ${SIZE[shape][spot.size]}`} />}
                        </div>
                    </div>
                </div>
            </div>

            <div className="mt-4 flex flex-wrap items-start gap-6">
                <div>
                    <p className="mb-1.5 text-xs font-medium text-[#0F172A]">Position</p>
                    <div className="grid w-fit grid-cols-3 gap-1" role="radiogroup" aria-label={`Position on the ${title.toLowerCase()}`}>
                        {ROWS.flatMap((r) => COLUMNS.map((c) => {
                            const place = `${r}-${c}`;
                            const active = place === spot.place;
                            return (
                                <button
                                    key={place}
                                    type="button"
                                    role="radio"
                                    aria-checked={active}
                                    aria-label={`${r} ${c}`}
                                    title={`${r} ${c}`}
                                    onClick={() => onChange({ ...spot, place, x: 0, y: 0 })}
                                    className={`flex h-9 w-11 rounded-md border p-1.5 transition-colors ${ROW[r]} ${COLUMN[c]} ${active ? chosen : notChosen}`}
                                >
                                    <span className={`h-1.5 w-4 rounded-full ${active ? "bg-white" : "bg-[#94A3B8]"}`} />
                                </button>
                            );
                        }))}
                    </div>
                </div>
                <div>
                    <p className="mb-1.5 text-xs font-medium text-[#0F172A]">Size</p>
                    <div className="flex gap-1" role="radiogroup" aria-label={`Size on the ${title.toLowerCase()}`}>
                        {["small", "medium", "large"].map((size) => (
                            <button
                                key={size}
                                type="button"
                                role="radio"
                                aria-checked={size === spot.size}
                                onClick={() => onChange({ ...spot, size, scale: 100 })}
                                className={`h-9 rounded-md border px-3 text-xs font-medium capitalize transition-colors ${size === spot.size ? chosen : notChosen}`}
                            >
                                {size}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            <div className="mt-5 space-y-3 border-t border-[#E3E8F0] pt-4" role="group" aria-label={`Fine changes on the ${title.toLowerCase()}`}>
                <div className="flex min-h-7 items-center justify-between">
                    <p className="text-xs font-semibold text-[#0F172A]">Fine changes</p>
                    {adjusted && (
                        <button type="button" onClick={() => onChange({ ...spot, ...ADJUST })} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[#0F3D91] hover:bg-[#EAF0FB]">
                            <RotateCcw size={13} aria-hidden="true" /> Reset
                        </button>
                    )}
                </div>
                {CONTROLS.map((control) => (
                    <Adjust key={control.key} control={control} poster={shape} value={adjust[control.key]} onChange={(n) => onChange({ ...spot, [control.key]: n })} />
                ))}
                {shape === "horizontal" && <p className="text-xs leading-5 text-[#5B6475]">The top of the event page uses the size and shadow, not the left / right and up / down moves.</p>}
            </div>
        </div>
    );
}

/** Show the event's name as text, or as a designed PNG placed on the posters. */
export default function TitleArtPicker({ value, onChange, name, verticalPhoto, horizontalPhoto }) {
    const set = (part) => onChange((current) => ({ ...current, ...part }));
    return (
        <div className="space-y-4">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Show the event name as">
                {SHOW.map((choice) => {
                    const active = value.show === choice.value;
                    return (
                        <button
                            key={choice.value}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => set({ show: choice.value })}
                            className={`flex items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-colors ${active ? "border-[#0F3D91] bg-[#EAF0FB]" : "border-[#E3E8F0] bg-white hover:border-[#1E4FB4]"}`}
                        >
                            <choice.Icon size={20} className="shrink-0 text-[#0F3D91]" aria-hidden="true" />
                            <span>
                                <span className="block text-sm font-semibold text-[#0F172A]">{choice.label}</span>
                                <span className="block text-xs text-[#5B6475]">{choice.hint}</span>
                            </span>
                        </button>
                    );
                })}
            </div>

            {value.show === "image" && (
                <>
                    <ImageUploadField
                        label="Name picture (PNG)"
                        folder="poster"
                        accept="image/png,image/webp"
                        prepare={titlePng}
                        dark
                        value={value.url}
                        onChange={(url) => set({ url })}
                        helperText={`Use a PNG with a transparent background, about 1500 pixels wide. Empty edges are cut off for you. If the poster photo already has the name on it, use a clean photo, or the name shows twice. “${name || "The event name"}” stays saved for Google, tickets, emails and search.`}
                    />
                    {value.url && (
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                            <PosterSpot
                                shape="vertical"
                                title="Vertical poster"
                                hint="Home page rows with vertical posters, and the list pages."
                                photo={verticalPhoto}
                                url={value.url}
                                spot={value.vertical}
                                onChange={(vertical) => set({ vertical })}
                            />
                            <PosterSpot
                                shape="horizontal"
                                title="Horizontal poster"
                                hint="Home page rows with horizontal posters, and the top of the event page."
                                photo={horizontalPhoto}
                                url={value.url}
                                spot={value.horizontal}
                                onChange={(horizontal) => set({ horizontal })}
                            />
                        </div>
                    )}
                    <p className="text-xs leading-5 text-[#5B6475]">If this event has a home page banner, the picture shows there too, on the left where the name is now.</p>
                </>
            )}
        </div>
    );
}
