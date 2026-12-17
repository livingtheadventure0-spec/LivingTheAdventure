import { useEffect, useRef, useState } from 'react';
import {
    FaSearch,
    FaTimes,
    FaArrowRight,
    FaMapMarkerAlt,
    FaMountain,
    FaHiking,
    FaSuitcaseRolling,
    FaCampground,
    FaHistory,
} from 'react-icons/fa';
import { apiUrl } from '../../api/config.js';
import BorderBeam from '../ui/border-beam.jsx';

const QUICK_SEARCHES = ['Trek', 'Trip', 'Adventure', 'Peak', 'Climbing', 'Rappelling', 'Camping', 'Waterfall'];

const CATEGORIES = [
    { label: 'Treks', href: '/treks', icon: <FaHiking className="h-4 w-4" /> },
    { label: 'Tours', href: '/trips', icon: <FaSuitcaseRolling className="h-4 w-4" /> },
    { label: 'Adventure', href: '/adventure-activity', icon: <FaCampground className="h-4 w-4" /> },
    { label: 'Peaks', href: '/peak-expedition', icon: <FaMountain className="h-4 w-4" /> },
];

const GROUPS = [
    { key: 'open', title: 'Booking open' },
    { key: 'soon', title: 'Coming soon' },
    { key: 'other', title: 'More' },
    { key: 'done', title: 'Past trips' },
];

const RECENT_KEY = 'lta_recent_searches';

function readRecent() {
    try {
        const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
        return Array.isArray(list) ? list.slice(0, 6) : [];
    } catch {
        return [];
    }
}

function saveRecent(term) {
    const clean = term.trim();
    if (clean.length < 2) return;
    const list = [clean, ...readRecent().filter((t) => t.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch { /* storage full or blocked */ }
}

function formatDuration(event) {
    const days = Number(event.duration_days) || 0;
    const nights = Number(event.duration_nights) || 0;
    if (!days && !nights) return '';
    if (nights > 0) return `${days}D / ${nights}N`;
    return `${days} ${days === 1 ? 'Day' : 'Days'}`;
}

function getStatus(state) {
    const value = String(state || '').toLowerCase();
    if (value.includes('launch')) return { group: 'open', label: 'Booking open', className: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300' };
    if (value.includes('upcoming')) return { group: 'soon', label: 'Coming soon', className: 'border-amber-300/30 bg-amber-300/10 text-amber-200' };
    if (value.includes('complete')) return { group: 'done', label: 'Completed', className: 'border-white/10 bg-white/5 text-neutral-400' };
    return { group: 'other', label: state ? String(state) : '', className: 'border-white/10 bg-white/5 text-neutral-300' };
}

function eventImage(event) {
    return event.cover_image_url || event.poster_horizontal_1_url || event.poster_horizontal_2_url || event.poster_vertical_3_url || '';
}

// Titles that contain the words come before ones that only mention them in the text.
function titleScore(event, term) {
    const title = String(event.title || '').toLowerCase();
    const t = term.toLowerCase();
    if (title.startsWith(t)) return 0;
    if (title.includes(t)) return 1;
    return 2;
}

function Highlight({ text, term }) {
    const value = String(text || '').trim();
    const index = term ? value.toLowerCase().indexOf(term.toLowerCase()) : -1;
    if (index < 0) return value;
    return (
        <>
            {value.slice(0, index)}
            <mark className="rounded bg-amber-300/20 px-0.5 text-amber-200">{value.slice(index, index + term.length)}</mark>
            {value.slice(index + term.length)}
        </>
    );
}

function ResultCard({ event, term, active, onHover }) {
    const status = getStatus(event.state);
    const duration = formatDuration(event);
    const image = eventImage(event);
    return (
        <a
            href={`/eventDetails/${event.event_id || event.id}`}
            onMouseEnter={onHover}
            onClick={() => saveRecent(term)}
            className={`group flex items-center gap-3 rounded-2xl border p-2.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 sm:gap-4 sm:p-3 ${active ? 'border-white/25 bg-white/[0.08]' : 'border-white/10 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.06]'} ${status.group === 'done' ? 'opacity-60' : ''}`}
        >
            <div className="relative h-[72px] w-24 shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-neutral-700 to-neutral-900 sm:h-24 sm:w-36">
                {image ? (
                    <img src={image} alt="" loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                ) : (
                    <div className="flex h-full flex-col items-center justify-center gap-1 text-neutral-400">
                        <FaMountain className="h-5 w-5" />
                        <span className="text-[9px] font-semibold uppercase tracking-[0.15em]">{event.event_type || 'Adventure'}</span>
                    </div>
                )}
            </div>
            <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-[15px] font-semibold leading-snug text-white sm:text-base">
                    <Highlight text={event.title} term={term} />
                </p>
                {event.location && (
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-neutral-400 sm:text-sm">
                        <FaMapMarkerAlt className="shrink-0 text-amber-300/80" aria-hidden="true" />
                        <span className="truncate">{event.location}</span>
                    </p>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] sm:text-xs">
                    {event.event_type && <span className="rounded-full border border-white/10 px-2 py-0.5 capitalize text-neutral-300">{event.event_type}</span>}
                    {duration && <span className="rounded-full border border-white/10 px-2 py-0.5 text-neutral-300">{duration}</span>}
                </div>
            </div>
            <FaArrowRight className="hidden shrink-0 text-neutral-500 transition group-hover:translate-x-0.5 group-hover:text-white sm:block" aria-hidden="true" />
        </a>
    );
}

function SearchOverlay({ onClose }) {
    const [query, setQuery] = useState('');
    const [results, setResults] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [activeIndex, setActiveIndex] = useState(-1);
    const [recent, setRecent] = useState(readRecent);
    const inputRef = useRef(null);

    useEffect(() => {
        inputRef.current?.focus();
        const onKeyDown = (event) => {
            if (event.key === 'Escape') onClose();
        };
        document.addEventListener('keydown', onKeyDown);
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKeyDown);
            document.body.style.overflow = previousOverflow;
        };
    }, [onClose]);

    useEffect(() => {
        const term = query.trim();
        setActiveIndex(-1);
        if (!term) {
            setResults([]);
            setLoading(false);
            setError('');
            return undefined;
        }

        const controller = new AbortController();
        setLoading(true);
        const timer = window.setTimeout(async () => {
            setError('');
            try {
                const response = await fetch(apiUrl(`/events/search?q=${encodeURIComponent(term)}&limit=20`), {
                    signal: controller.signal,
                    headers: { Accept: 'application/json' },
                });
                if (!response.ok) throw new Error('Search is temporarily unavailable. Please try again.');
                const data = await response.json();
                setResults(Array.isArray(data) ? data : []);
            } catch (err) {
                if (err.name !== 'AbortError') {
                    setResults([]);
                    setError(err.message || 'Unable to search events right now.');
                }
            } finally {
                if (!controller.signal.aborted) setLoading(false);
            }
        }, 250);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [query]);

    const term = query.trim();

    // Grouped by booking status; inside each group, title matches first.
    const groups = GROUPS.map((group) => ({
        ...group,
        items: results
            .filter((event) => getStatus(event.state).group === group.key)
            .sort((a, b) => titleScore(a, term) - titleScore(b, term)),
    })).filter((group) => group.items.length);
    const ordered = groups.flatMap((group) => group.items);
    const indexOf = new Map(ordered.map((event, index) => [event, index]));

    const pick = (value) => {
        setQuery(value);
        inputRef.current?.focus();
    };

    const onInputKeyDown = (event) => {
        if (!ordered.length) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const next = event.key === 'ArrowDown'
                ? (activeIndex + 1) % ordered.length
                : (activeIndex - 1 + ordered.length) % ordered.length;
            setActiveIndex(next);
            document.getElementById(`search-result-${next}`)?.scrollIntoView({ block: 'nearest' });
        } else if (event.key === 'Enter') {
            const target = ordered[activeIndex >= 0 ? activeIndex : 0];
            if (target) {
                saveRecent(term);
                window.location.href = `/eventDetails/${target.event_id || target.id}`;
            }
        }
    };

    const clearRecent = () => {
        try { localStorage.removeItem(RECENT_KEY); } catch { /* ignore */ }
        setRecent([]);
    };

    const chipClass = (selected) => `shrink-0 rounded-full border px-3.5 py-1.5 text-sm transition ${selected ? 'border-amber-300 bg-amber-300 text-black' : 'border-white/10 bg-white/[0.04] text-neutral-300 hover:border-white/25 hover:text-white'}`;

    return (
        <div
            className="ui-fade fixed inset-0 z-[100] flex flex-col bg-neutral-950/95 text-white backdrop-blur-md"
            role="dialog"
            aria-modal="true"
            aria-label="Search adventures"
        >
            {/* Search box, close button and topics stay at the top */}
            <div className="shrink-0 border-b border-white/10 bg-neutral-950/80 pt-[env(safe-area-inset-top)]">
                <div className="mx-auto w-full max-w-4xl px-4 pb-3 pt-3 sm:px-8 sm:pb-4 sm:pt-6">
                    <div className="flex items-center gap-2 sm:gap-3">
                        <div className="relative flex min-w-0 flex-1 items-center gap-3 rounded-[20px] bg-[#1d1d1d] px-4 py-3 shadow-[inset_0_0_0_1px_rgba(44,47,54,0.52),inset_0_0_50px_0_rgba(255,255,255,0.02)] transition focus-within:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.18),inset_0_0_50px_0_rgba(255,255,255,0.03)] sm:px-5 sm:py-4">
                            {/* Line running around the search box: fades from black, through white, to a yellow tip */}
                            <BorderBeam from="#fcd34d" to="#ffffff" duration={6} width={1} />
                            <FaSearch className="h-4 w-4 shrink-0 text-white/40 sm:h-5 sm:w-5" aria-hidden="true" />
                            <input
                                ref={inputRef}
                                value={query}
                                onChange={(event) => setQuery(event.target.value)}
                                onKeyDown={onInputKeyDown}
                                placeholder="Search treks or places…"
                                aria-label="Search events"
                                enterKeyHint="search"
                                autoComplete="off"
                                className="min-w-0 flex-1 bg-transparent text-base text-white outline-none placeholder:text-[#565656] sm:text-xl"
                            />
                            {loading && <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-white/20 border-t-amber-300" aria-hidden="true" />}
                            {query && (
                                <button
                                    type="button"
                                    onClick={() => pick('')}
                                    aria-label="Clear search"
                                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs text-neutral-300 transition hover:bg-white/20 hover:text-white"
                                >
                                    <FaTimes />
                                </button>
                            )}
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Close search"
                            className="shrink-0 rounded-full px-2 py-2 text-sm font-medium text-neutral-300 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:px-3"
                        >
                            Cancel
                        </button>
                    </div>

                    <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
                        {QUICK_SEARCHES.map((label) => (
                            <button key={label} type="button" onClick={() => pick(label)} className={chipClass(term.toLowerCase() === label.toLowerCase())}>
                                {label}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* Only this part scrolls */}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                <div className="mx-auto w-full max-w-4xl px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-5 sm:px-8">
                    {!term && (
                        <div className="space-y-8">
                            {recent.length > 0 && (
                                <section>
                                    <div className="mb-3 flex items-center justify-between">
                                        <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-neutral-400">Recent searches</h2>
                                        <button type="button" onClick={clearRecent} className="text-xs text-neutral-500 transition hover:text-white">Clear</button>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {recent.map((item) => (
                                            <button key={item} type="button" onClick={() => pick(item)} className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-sm text-neutral-200 transition hover:border-white/25 hover:text-white">
                                                <FaHistory className="h-3 w-3 text-neutral-500" aria-hidden="true" />
                                                {item}
                                            </button>
                                        ))}
                                    </div>
                                </section>
                            )}

                            <section>
                                <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-neutral-400">Browse by type</h2>
                                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                                    {CATEGORIES.map(({ label, href, icon }) => (
                                        <a key={label} href={href} onClick={onClose} className="group flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 transition hover:border-white/25 hover:bg-white/[0.06]">
                                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-300/10 text-amber-300">
                                                {icon}
                                            </span>
                                            <span className="text-sm font-medium text-white">{label}</span>
                                        </a>
                                    ))}
                                </div>
                            </section>

                            <a href="/events" onClick={onClose} className="flex items-center justify-between rounded-2xl border border-amber-300/20 bg-amber-300/[0.06] p-4 transition hover:border-amber-300/40">
                                <span>
                                    <span className="block text-sm font-semibold text-white">See all upcoming dates</span>
                                    <span className="mt-0.5 block text-xs text-neutral-400">Every trip open for booking, by date</span>
                                </span>
                                <FaArrowRight className="text-amber-300" aria-hidden="true" />
                            </a>
                        </div>
                    )}

                    {term && loading && results.length === 0 && (
                        <div className="grid grid-cols-1 gap-3" aria-hidden="true">
                            {[0, 1, 2, 3].map((i) => (
                                <div key={i} className="flex animate-pulse gap-4 rounded-2xl border border-white/5 bg-white/[0.03] p-3">
                                    <div className="h-[72px] w-24 shrink-0 rounded-xl bg-white/10 sm:h-24 sm:w-36" />
                                    <div className="flex-1 space-y-3 py-1">
                                        <div className="h-4 w-3/4 rounded bg-white/10" />
                                        <div className="h-3 w-1/2 rounded bg-white/10" />
                                        <div className="h-3 w-1/3 rounded bg-white/10" />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {error && <p role="alert" className="py-8 text-center text-sm text-rose-300">{error}</p>}

                    {term && !loading && !error && results.length === 0 && (
                        <div className="py-12 text-center">
                            <FaMountain className="mx-auto h-8 w-8 text-neutral-600" />
                            <p className="mt-4 text-lg font-medium text-white">No adventures found for “{term}”</p>
                            <p className="mt-1 text-sm text-neutral-400">Try a place name or one of the topics above.</p>
                            <a href="/events" onClick={onClose} className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 text-sm text-white transition hover:bg-white hover:text-black">
                                See all upcoming dates <FaArrowRight aria-hidden="true" />
                            </a>
                        </div>
                    )}

                    {term && ordered.length > 0 && (
                        <div className="space-y-6" aria-live="polite">
                            {groups.map((group) => (
                                <section key={group.key}>
                                    <h2 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-neutral-400">
                                        {group.key === 'open' && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />}
                                        {group.key === 'soon' && <span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-hidden="true" />}
                                        {group.title}
                                        <span className="font-normal text-neutral-600">{group.items.length}</span>
                                    </h2>
                                    <ul className="grid grid-cols-1 gap-3">
                                        {group.items.map((event) => {
                                            const index = indexOf.get(event);
                                            return (
                                                <li key={event.event_id || event.id} id={`search-result-${index}`}>
                                                    <ResultCard event={event} term={term} active={index === activeIndex} onHover={() => setActiveIndex(index)} />
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </section>
                            ))}
                        </div>
                    )}

                    <p className="mt-10 hidden text-center text-xs text-neutral-600 sm:block">
                        <kbd className="rounded border border-white/10 px-1.5 py-0.5 text-neutral-400">↑</kbd> <kbd className="rounded border border-white/10 px-1.5 py-0.5 text-neutral-400">↓</kbd> to move · <kbd className="rounded border border-white/10 px-1.5 py-0.5 text-neutral-400">Enter</kbd> to open · <kbd className="rounded border border-white/10 px-1.5 py-0.5 text-neutral-400">Esc</kbd> to close
                    </p>
                </div>
            </div>
        </div>
    );
}

export default SearchOverlay;
