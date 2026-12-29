import { Link } from "react-router-dom";
import { ChevronRight, ImageOff } from "lucide-react";
import API from "../api";

/** A white box with a title and, on the right, a link to the full page. */
export function Card({ title, link, className = "", children }) {
    return (
        <section aria-label={title} className={`flex min-w-0 flex-col rounded-2xl border border-[#E3E8F0] bg-white p-5 ${className}`}>
            <div className="mb-3 flex items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-[#0F172A]">{title}</h2>
                {link && <Link to={link.to} className="-my-2 inline-flex shrink-0 items-center gap-0.5 py-2 text-sm font-medium text-[#1E4FB4] hover:underline">{link.label}<ChevronRight size={15} aria-hidden="true" /></Link>}
            </div>
            <div className="flex-1">{children}</div>
        </section>
    );
}

export function Photo({ src, className }) {
    const url = src && !/^https?:/.test(src) ? `${API.defaults.baseURL}/${src}` : src;
    return (
        <span className={`flex shrink-0 items-center justify-center overflow-hidden bg-[var(--bk-track)] text-[#5B6475] ${className}`}>
            {url ? <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" /> : <ImageOff size={16} aria-hidden="true" />}
        </span>
    );
}

/** A thin bar: how much of the whole. */
export function Meter({ part, className = "bg-[#1E4FB4]" }) {
    return <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-[var(--bk-track)]"><span className={`block h-full rounded-full ${className}`} style={{ width: `${Math.min(1, part) * 100}%` }} /></span>;
}

export function Empty({ children }) {
    return <p className="flex h-full min-h-32 items-center justify-center rounded-xl bg-[#F8FAFD] px-4 text-center text-sm text-[#5B6475]">{children}</p>;
}
