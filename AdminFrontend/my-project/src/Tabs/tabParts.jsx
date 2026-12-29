import { createElement } from "react";

// Small pieces shared by the pages and forms of Tabs & banners.

/** The buttons to choose a website page: [{ key, name, Icon, count }]. */
export function PageButtons({ pages, here, onOpen }) {
    return (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Page to arrange">
            {pages.map((item) => {
                const on = item.key === here;
                return (
                    <button key={item.key} type="button" aria-pressed={on} onClick={() => onOpen(item.key)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm transition-colors ${on ? "border-[#1E4FB4] bg-[#EAF0FB] font-medium text-[#0F3D91]" : "border-[#E3E8F0] bg-white text-[#334155] hover:border-[#1E4FB4]"}`}>
                        {createElement(item.Icon, { size: 15, "aria-hidden": true })}{item.name}
                        {item.count > 0 && <span className="text-xs font-normal text-[#5B6475]">{item.count}</span>}
                    </button>
                );
            })}
        </div>
    );
}

/** The top of the drawing of a website page. */
export function BrowserBar({ name }) {
    return (
        <div className="flex items-center gap-1.5 px-3 py-2.5 text-xs" style={{ background: "#1f1f1f", color: "#9CA3AF" }}>
            {[1, 2, 3].map((dot) => <span key={dot} className="h-2 w-2 rounded-full" style={{ background: "#4B5563" }} />)}
            <span className="ml-2 truncate">livingtheadventure.in, {name}</span>
        </div>
    );
}

export function Chip({ children }) {
    return <span className="rounded-full bg-[#F3F6FB] px-2.5 py-1 text-xs text-[#334155]">{children}</span>;
}

export function Part({ title, hint, children }) {
    return (
        <div>
            <p className="mb-1.5 text-sm font-medium text-[#0F172A]">{title}</p>
            {children}
            {hint && <p className="mt-1.5 text-xs leading-5 text-[#5B6475]">{hint}</p>}
        </div>
    );
}

/** A small drawing of a row of posters. */
export function PosterDrawing({ shape }) {
    return (
        <span aria-hidden="true" className="flex h-20 items-center justify-center gap-1.5 rounded-xl bg-[#0B1220] p-2">
            {(shape === "horizontal" ? [1, 2] : [1, 2, 3, 4]).map((n) => (
                <span key={n} className={`rounded bg-gradient-to-t from-[#3B5B92] to-[#93B4FA] ${shape === "horizontal" ? "h-10 w-[4.2rem]" : "h-16 w-[2.6rem]"}`} />
            ))}
        </span>
    );
}

export function Switch({ checked, onChange, label, hint }) {
    return (
        <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
            className="flex w-full items-start gap-3 rounded-xl border border-[#E3E8F0] px-3 py-2.5 text-left hover:bg-[#F8FAFD]">
            <span className={`mt-0.5 flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${checked ? "bg-[#1E4FB4]" : "bg-[#CBD5E1]"}`}>
                <span className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-4" : ""}`} />
            </span>
            <span className="min-w-0">
                <span className="block text-sm font-medium text-[#0F172A]">{label}</span>
                <span className="block text-xs text-[#5B6475]">{hint}</span>
            </span>
        </button>
    );
}
