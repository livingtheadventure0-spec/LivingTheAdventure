import { useRef } from "react";
import { FaChevronLeft, FaChevronRight } from "react-icons/fa";
import Photo from "../Common/Photo.jsx";
import { headingClass, libraryPhotos, photoSrc } from "./development.js";

export const Pic = ({ src, ...props }) => <Photo src={photoSrc(src)} {...props} />;

export const PRIMARY = "inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-amber-300 px-7 text-base font-bold text-black transition-colors hover:bg-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black";
export const SECONDARY = "inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-white/40 bg-black/30 px-7 text-base font-semibold text-white transition-colors hover:border-white hover:bg-white hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300";

export function Heading({ children, lang = "en", className = "", ...props }) {
    return <h2 className={`text-balance ${lang === "mr" ? "text-3xl sm:text-5xl" : "text-5xl sm:text-6xl lg:text-7xl"} ${headingClass(lang)} ${className}`} {...props}>{children}</h2>;
}

/** A row of cards to swipe. On computers the arrows move it. */
export function Rail({ label, children }) {
    const list = useRef(null);
    const move = (direction) => {
        const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        list.current.scrollBy({ left: direction * list.current.clientWidth * 0.8, behavior: calm ? "auto" : "smooth" });
    };
    const arrow = "hidden h-11 w-11 items-center justify-center rounded-full border border-white/25 text-sm text-white transition-colors hover:border-white hover:bg-white hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 sm:flex";
    return (
        <div>
            <div className="mb-4 flex items-center justify-between gap-4">
                <h3 className="text-lg font-semibold text-white">{label}</h3>
                <div className="flex gap-2">
                    <button type="button" onClick={() => move(-1)} aria-label={`${label}: back`} className={arrow}><FaChevronLeft aria-hidden="true" /></button>
                    <button type="button" onClick={() => move(1)} aria-label={`${label}: next`} className={arrow}><FaChevronRight aria-hidden="true" /></button>
                </div>
            </div>
            <ul ref={list} className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:scroll-px-0 sm:gap-4 sm:px-0 [&::-webkit-scrollbar]:hidden">{children}</ul>
        </div>
    );
}

/** Says when photos come from a library, and names the people who must be named. */
export function PhotoNote({ urls }) {
    const { any, credits } = libraryPhotos(urls);
    if (!any) return null;
    return (
        <p className="mt-16 max-w-3xl text-sm leading-relaxed text-neutral-500">
            Some photos show the kind of activity and were not taken at our camps or parks.
            {credits.length > 0 && <> Photos by {credits.map((c, i) => <span key={c.url}>{i > 0 && " and "}<a href={c.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-white">{c.by}</a></span>)}, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-white">CC BY-SA 4.0</a>, resized.</>}
        </p>
    );
}
