import { useState } from "react";
import { FaMountain } from "react-icons/fa";

/** A trip's photo with its date on top. A missing or broken photo shows a plain tile. */
export default function TripPhoto({ src, date, muted = false, className = "" }) {
    const [broken, setBroken] = useState(false);
    const day = date ? new Date(date) : null;
    const part = (options) => day.toLocaleDateString("en-IN", options);
    return (
        <div className={`relative shrink-0 overflow-hidden bg-neutral-900 ${className}`}>
            {src && !broken
                ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} className={`absolute inset-0 h-full w-full object-cover ${muted ? "opacity-40 grayscale" : ""}`} />
                : <FaMountain aria-hidden="true" className="absolute inset-0 m-auto text-3xl text-white/15" />}
            {day && !Number.isNaN(day.getTime()) && (
                <div aria-hidden="true" className="absolute left-3 top-3 w-14 rounded-xl bg-black/80 py-1.5 text-center text-white">
                    <span className="block text-[11px] font-medium text-amber-300">{part({ weekday: "short" })}</span>
                    <span className="block text-2xl font-bold leading-none tabular-nums">{day.getDate()}</span>
                    <span className="block text-[11px] font-medium text-gray-300">{part({ month: "short" })}</span>
                </div>
            )}
        </div>
    );
}
