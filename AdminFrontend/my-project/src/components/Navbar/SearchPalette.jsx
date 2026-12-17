import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { CalendarCheck, Clock, Compass, CornerDownLeft, Inbox, Loader2, Search, TicketPercent, User, X } from "lucide-react";
import API from "../../api";

/**
 * Search everything in the admin: pages, customers, bookings, trips,
 * enquiries and coupon codes. Opens with Cmd/Ctrl+K, "/" or the search button.
 * A sheet that fills the screen on phones, a centred card on wide screens.
 */

const RECENT_KEY = "admin_recent_search";
const TYPE_ICON = { customers: User, bookings: CalendarCheck, trips: Compass, enquiries: Inbox, coupons: TicketPercent };
const STATUS = {
    CONFIRMED: ["Paid", "var(--bk-green-bg)", "var(--bk-green)"],
    REFUNDED: ["Refunded", "var(--bk-blue-bg)", "var(--bk-blue)"],
    PARTIALLY_REFUNDED: ["Part refunded", "var(--bk-blue-bg)", "var(--bk-blue)"],
    CANCELLED: ["Cancelled", "var(--bk-red-bg)", "var(--bk-red)"],
};

function pageMatches(link, query) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const hay = `${link.label} ${link.keywords || ""}`.toLowerCase();
    return words.length > 0 && words.every((w) => hay.includes(w));
}

function readRecent() {
    try {
        const list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
        return Array.isArray(list) ? list.slice(0, 5) : [];
    } catch {
        return [];
    }
}

function saveRecent(item) {
    try {
        const { icon, ...plain } = item; // icons can't be saved
        void icon;
        const list = [plain, ...readRecent().filter((r) => r.to !== item.to)].slice(0, 5);
        localStorage.setItem(RECENT_KEY, JSON.stringify(list));
    } catch {
        /* private mode: no recent list */
    }
}

function StatusPill({ status }) {
    const s = STATUS[String(status || "").toUpperCase()] || [String(status || "").toLowerCase().replace(/_/g, " ") || null, "var(--bk-track)", "var(--bk-muted)"];
    if (!s[0]) return null;
    return (
        <span style={{ background: s[1], color: s[2] }} className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize">
            {s[0]}
        </span>
    );
}

export default function SearchPalette({ pages, onClose }) {
    const navigate = useNavigate();
    const [query, setQuery] = useState("");
    const [result, setResult] = useState({ q: "", groups: [] });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [active, setActive] = useState(0);
    const [recent, setRecent] = useState(readRecent);
    const inputRef = useRef(null);
    const listRef = useRef(null);
    const q = query.trim();

    // Ask the server (after a short pause in typing).
    useEffect(() => {
        if (q.length < 2) return undefined;
        let cancelled = false;
        const timer = setTimeout(async () => {
            setLoading(true);
            try {
                const { data } = await API.get("/admin-search", { params: { q } });
                if (!cancelled) { setResult({ q, groups: data.groups || [] }); setError(""); }
            } catch (err) {
                if (!cancelled) setError(err.response?.data?.detail || "Search isn't working right now. Please try again.");
            } finally {
                if (!cancelled) setLoading(false);
            }
        }, 250);
        return () => { cancelled = true; clearTimeout(timer); };
    }, [q]);

    // Everything shown, in order, so the arrow keys can move through it.
    const sections = useMemo(() => {
        if (!q) {
            return recent.length ? [{ key: "recent", title: "Recent", items: recent.map((r) => ({ ...r, icon: Clock })) }] : [];
        }
        const out = [];
        const pageHits = pages.filter((p) => pageMatches(p, q)).slice(0, 5)
            .map((p) => ({ type: "page", id: p.to, title: p.label, subtitle: "Page", to: p.to, icon: p.icon }));
        if (pageHits.length) out.push({ key: "pages", title: "Pages", items: pageHits });
        if (q.length >= 2 && result.q === q) {
            for (const g of result.groups) {
                out.push({ key: g.key, title: g.title, items: g.items.map((it) => ({ ...it, type: g.key, icon: TYPE_ICON[g.key] || Search })) });
            }
        }
        return out;
    }, [q, pages, result, recent]);
    const flat = sections.flatMap((s) => s.items);
    const current = Math.min(active, Math.max(0, flat.length - 1));

    // Keep the chosen row in view.
    useEffect(() => {
        listRef.current?.querySelector(`[data-index="${current}"]`)?.scrollIntoView({ block: "nearest" });
    }, [current]);

    // Lock page scroll and focus the box.
    useEffect(() => {
        const before = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        inputRef.current?.focus();
        return () => { document.body.style.overflow = before; };
    }, []);

    const open = (item) => {
        if (!item) return;
        saveRecent(item);
        onClose();
        navigate(item.to);
    };

    const onKeyDown = (e) => {
        if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(Math.min(i, flat.length - 1) + 1, flat.length - 1)); }
        else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(Math.min(i, flat.length - 1) - 1, 0)); }
        else if (e.key === "Enter") { e.preventDefault(); open(flat[current]); }
        else if (e.key === "Escape") { e.preventDefault(); onClose(); }
    };

    const waiting = q.length >= 2 && (loading || result.q !== q) && !error;
    const nothing = q && !waiting && !error && flat.length === 0;
    let index = -1;

    return createPortal(
        <div
            className="bk-fade fixed inset-0 z-[60] flex items-start justify-center bg-[#0F172A]/40 sm:px-4 sm:pt-[10vh]"
            onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label="Search the admin"
                className="bk-pop flex h-[100dvh] w-full flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[75vh] sm:max-w-[640px] sm:rounded-2xl sm:border sm:border-[#E3E8F0]"
            >
                {/* Search box */}
                <div className="flex items-center gap-3 border-b border-[#E3E8F0] px-4 py-3 sm:px-5">
                    {waiting
                        ? <Loader2 size={18} className="shrink-0 animate-spin text-[#6B7586]" aria-hidden="true" />
                        : <Search size={18} className="shrink-0 text-[#6B7586]" aria-hidden="true" />}
                    <input
                        ref={inputRef}
                        type="search"
                        value={query}
                        onChange={(e) => { setQuery(e.target.value); setActive(0); }}
                        onKeyDown={onKeyDown}
                        placeholder="Name, phone, email, booking ID, trip or code"
                        aria-label="Search the admin"
                        aria-controls="admin-search-results"
                        aria-activedescendant={flat.length ? `admin-search-${current}` : undefined}
                        autoComplete="off"
                        spellCheck={false}
                        className="min-w-0 flex-1 bg-transparent py-1.5 text-base text-[#0F172A] outline-none placeholder:text-[#5B6475]/60 [&::-webkit-search-cancel-button]:hidden"
                    />
                    {query && (
                        <button type="button" onClick={() => { setQuery(""); inputRef.current?.focus(); }} aria-label="Clear search"
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#6B7586] hover:bg-[#F3F6FB] hover:text-[#0F172A]">
                            <X size={16} />
                        </button>
                    )}
                    <button type="button" onClick={onClose}
                        className="shrink-0 rounded-lg px-2 py-1.5 text-sm font-medium text-[#0F3D91] hover:bg-[#F3F6FB] sm:hidden">
                        Close
                    </button>
                    <kbd className="hidden shrink-0 rounded-md border border-[#E3E8F0] px-1.5 py-0.5 font-sans text-[11px] font-medium text-[#6B7586] sm:block">Esc</kbd>
                </div>

                {/* Results */}
                <div ref={listRef} id="admin-search-results" role="listbox" aria-label="Results" className="flex-1 overflow-y-auto overscroll-contain px-2 py-2 sm:px-3">
                    {sections.map((section) => (
                        <div key={section.key} className="mb-2" role="group" aria-label={section.title}>
                            <div className="flex items-center justify-between px-3 pb-1 pt-2">
                                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">{section.title}</p>
                                {section.key === "recent" && (
                                    <button type="button" onClick={() => { localStorage.removeItem(RECENT_KEY); setRecent([]); }}
                                        className="text-xs font-medium text-[#6B7586] hover:text-[#0F172A]">
                                        Clear
                                    </button>
                                )}
                            </div>
                            {section.items.map((item) => {
                                index += 1;
                                const i = index;
                                const Icon = item.icon || Search;
                                const on = i === current;
                                return (
                                    <button
                                        key={`${section.key}-${item.id}-${item.to}`}
                                        type="button"
                                        id={`admin-search-${i}`}
                                        data-index={i}
                                        role="option"
                                        aria-selected={on}
                                        onMouseMove={() => { if (!on) setActive(i); }}
                                        onClick={() => open(item)}
                                        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${on ? "bg-[#EAF0FB]" : "hover:bg-[#F3F6FB]"}`}
                                    >
                                        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${on ? "bg-[#0F3D91] text-white" : "bg-[#F3F6FB] text-[#0F172A]"}`}>
                                            <Icon size={17} aria-hidden="true" />
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span className={`block truncate text-sm font-semibold ${on ? "text-[#0F3D91]" : "text-[#0F172A]"}`}>{item.title}</span>
                                            {item.subtitle && <span className="block truncate text-xs text-[#6B7586]">{item.subtitle}</span>}
                                        </span>
                                        {item.status && <StatusPill status={item.status} />}
                                        {on && <CornerDownLeft size={15} className="hidden shrink-0 text-[#6B7586] sm:block" aria-hidden="true" />}
                                    </button>
                                );
                            })}
                        </div>
                    ))}

                    {error && <p role="alert" className="px-3 py-6 text-center text-sm text-[#B42318]">{error}</p>}
                    {q.length === 1 && flat.length === 0 && <p className="px-3 py-6 text-center text-sm text-[#6B7586]">Keep typing…</p>}
                    {nothing && (
                        <div className="px-3 py-8 text-center">
                            <p className="text-sm font-semibold text-[#0F172A]">Nothing found for "{q}"</p>
                            <p className="mt-1 text-sm text-[#6B7586]">Check the spelling, or try the phone number or booking ID.</p>
                        </div>
                    )}
                    {!q && flat.length === 0 && (
                        <div className="px-3 py-8 text-center">
                            <p className="text-sm font-semibold text-[#0F172A]">Find anything fast</p>
                            <p className="mx-auto mt-1 max-w-sm text-sm text-[#6B7586]">
                                Type a customer's name, phone number or email, a booking ID like <span className="font-mono">04CAC773</span>, a trip name, a coupon code or a page.
                            </p>
                        </div>
                    )}
                </div>

                {/* Key hints (wide screens) */}
                <div className="hidden items-center gap-4 border-t border-[#E3E8F0] px-5 py-2.5 text-xs text-[#6B7586] sm:flex">
                    <span><kbd className="font-sans font-semibold">↑ ↓</kbd> move</span>
                    <span><kbd className="font-sans font-semibold">Enter</kbd> open</span>
                    <span><kbd className="font-sans font-semibold">Esc</kbd> close</span>
                </div>
            </div>
        </div>,
        document.body,
    );
}
