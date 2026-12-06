import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import NavLink from './NavLink';
import MobileNav from './MobileNav';
import { useAuth } from '../../context/AuthContext';
import Logo from '../Common/Logo/logo';
import {
    FaHome,
    FaSuitcaseRolling,
    FaHiking,
    FaCampground,
    FaMountain,
    FaTree,
    FaUserCircle,
    FaSearch,
    FaTimes,
    FaArrowRight,
    FaMapMarkerAlt,
    FaRegCalendarAlt
} from 'react-icons/fa';
import { FiDownload } from 'react-icons/fi';
import { apiUrl } from '../../api/config.js';
import { isInstalled, openInstallDialog } from '../../utils/installApp.js';

const QUICK_SEARCHES = ['Trek', 'Trip', 'Adventure', 'Peak', 'Climbing', 'Rappelling', 'Camping'];

function formatDuration(event) {
    const days = Number(event.duration_days) || 0;
    const nights = Number(event.duration_nights) || 0;
    if (!days && !nights) return '';
    if (nights > 0) return `${days}D / ${nights}N`;
    return `${days} ${days === 1 ? 'Day' : 'Days'}`;
}

function getStatus(state) {
    const value = String(state || '').toLowerCase();
    if (value.includes('launch')) return { label: 'Booking open', className: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300', done: false };
    if (value.includes('upcoming')) return { label: 'Coming soon', className: 'border-amber-300/30 bg-amber-300/10 text-amber-200', done: false };
    if (value.includes('complete')) return { label: 'Completed', className: 'border-white/10 bg-white/5 text-neutral-400', done: true };
    return state ? { label: String(state), className: 'border-white/10 bg-white/5 text-neutral-300', done: false } : null;
}

function eventImage(event) {
    return event.cover_image_url || event.poster_horizontal_1_url || event.poster_horizontal_2_url || event.poster_vertical_3_url || '';
}

function EventSearchOverlay({ onClose }) {
    const [query, setQuery] = useState('');
    const [results, setResults] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [activeIndex, setActiveIndex] = useState(-1);
    const inputRef = useRef(null);
    const listRef = useRef(null);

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
                const list = Array.isArray(data) ? data : [];
                // Bookable events first, completed ones last.
                list.sort((a, b) => Number(Boolean(getStatus(a.state)?.done)) - Number(Boolean(getStatus(b.state)?.done)));
                setResults(list);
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

    const eventHref = (event) => `/eventDetails/${event.event_id || event.id}`;

    const onInputKeyDown = (event) => {
        if (!results.length) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const next = event.key === 'ArrowDown'
                ? (activeIndex + 1) % results.length
                : (activeIndex - 1 + results.length) % results.length;
            setActiveIndex(next);
            listRef.current?.children[next]?.scrollIntoView({ block: 'nearest' });
        } else if (event.key === 'Enter') {
            const target = results[activeIndex >= 0 ? activeIndex : 0];
            if (target) window.location.href = eventHref(target);
        }
    };

    const term = query.trim();

    return (
        <div
            className="fixed inset-0 z-[100] flex flex-col bg-neutral-950/95 text-white backdrop-blur-md"
            role="dialog"
            aria-modal="true"
            aria-label="Search adventures"
        >
            {/* Fixed header: logo, close button, search box and quick topics never scroll away */}
            <div className="shrink-0 border-b border-white/10 bg-neutral-950/80 pt-[env(safe-area-inset-top)]">
                <div className="mx-auto w-full max-w-5xl px-4 pb-4 pt-4 sm:px-8 sm:pt-6">
                    <div className="flex items-center justify-between">
                        <a href="/" onClick={onClose} className="flex items-center gap-3">
                            <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] p-1.5"><Logo /></span>
                            <span className="leading-tight"><span className="block text-sm font-bold tracking-[0.12em] text-white">LIVING</span><span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-[0.2em] text-neutral-300">The Adventure</span></span>
                        </a>
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Close search"
                            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-neutral-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                        >
                            <FaTimes />
                        </button>
                    </div>

                    <div className="mt-5 flex items-center gap-3 rounded-2xl border border-white/15 bg-white/[0.06] px-4 py-3 transition focus-within:border-amber-300/70 focus-within:bg-white/[0.08] focus-within:ring-4 focus-within:ring-amber-300/10 sm:mt-6 sm:px-5 sm:py-4">
                        <FaSearch className="h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" />
                        <input
                            ref={inputRef}
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            onKeyDown={onInputKeyDown}
                            placeholder="Search treks, trips, places…"
                            aria-label="Search events"
                            enterKeyHint="search"
                            autoComplete="off"
                            className="min-w-0 flex-1 bg-transparent text-base text-white outline-none placeholder:text-neutral-500 sm:text-xl"
                        />
                        {loading && <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-white/20 border-t-amber-300" aria-hidden="true" />}
                        {query && (
                            <button
                                type="button"
                                onClick={() => { setQuery(''); inputRef.current?.focus(); }}
                                aria-label="Clear search"
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs text-neutral-300 transition hover:bg-white/20 hover:text-white"
                            >
                                <FaTimes />
                            </button>
                        )}
                    </div>

                    <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
                        {QUICK_SEARCHES.map((label) => {
                            const selected = term.toLowerCase() === label.toLowerCase();
                            return (
                                <button
                                    key={label}
                                    type="button"
                                    onClick={() => { setQuery(label); inputRef.current?.focus(); }}
                                    className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm transition ${selected ? 'border-amber-300 bg-amber-300 text-black' : 'border-white/10 bg-white/[0.04] text-neutral-300 hover:border-white/25 hover:text-white'}`}
                                >
                                    {label}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* Only the results scroll */}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                <div className="mx-auto w-full max-w-5xl px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-5 sm:px-8">
                    {!term && (
                        <div className="py-10 text-center sm:py-16">
                            <p className="text-xs font-semibold uppercase tracking-[0.28em] text-amber-300">Find your next escape</p>
                            <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-4xl">Where do you want to go?</h2>
                            <p className="mx-auto mt-2 max-w-md text-sm text-neutral-400">Type a trek, place or activity, or pick a topic above.</p>
                        </div>
                    )}

                    {term && loading && results.length === 0 && (
                        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2" aria-hidden="true">
                            {[0, 1, 2, 3].map((i) => (
                                <div key={i} className="flex animate-pulse gap-4 rounded-2xl border border-white/5 bg-white/[0.03] p-3">
                                    <div className="h-20 w-28 shrink-0 rounded-xl bg-white/10 sm:h-24 sm:w-36" />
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
                        </div>
                    )}

                    {term && results.length > 0 && (
                        <>
                            <p className="mb-3 text-sm text-neutral-400" aria-live="polite">
                                {results.length} {results.length === 1 ? 'adventure' : 'adventures'} for “{term}”
                            </p>
                            <ul ref={listRef} className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                                {results.map((event, index) => {
                                    const status = getStatus(event.state);
                                    const duration = formatDuration(event);
                                    const image = eventImage(event);
                                    const active = index === activeIndex;
                                    return (
                                        <li key={event.event_id || event.id}>
                                            <a
                                                href={eventHref(event)}
                                                onMouseEnter={() => setActiveIndex(index)}
                                                className={`group flex items-center gap-4 rounded-2xl border p-3 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${active ? 'border-white/25 bg-white/[0.08]' : 'border-white/10 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.06]'} ${status?.done ? 'opacity-60' : ''}`}
                                            >
                                                <div className="relative h-20 w-28 shrink-0 overflow-hidden rounded-xl bg-neutral-800 sm:h-24 sm:w-36">
                                                    {image ? (
                                                        <img src={image} alt="" loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                                                    ) : (
                                                        <div className="flex h-full items-center justify-center text-neutral-600"><FaMountain className="h-6 w-6" /></div>
                                                    )}
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <p className="line-clamp-2 text-[15px] font-semibold leading-snug text-white sm:text-base">{String(event.title || '').trim()}</p>
                                                    {event.location && (
                                                        <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-neutral-400 sm:text-sm">
                                                            <FaMapMarkerAlt className="shrink-0 text-amber-300/80" aria-hidden="true" />
                                                            <span className="truncate">{event.location}</span>
                                                        </p>
                                                    )}
                                                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] sm:text-xs">
                                                        {status && <span className={`rounded-full border px-2 py-0.5 font-medium ${status.className}`}>{status.label}</span>}
                                                        {event.event_type && <span className="rounded-full border border-white/10 px-2 py-0.5 capitalize text-neutral-300">{event.event_type}</span>}
                                                        {duration && <span className="rounded-full border border-white/10 px-2 py-0.5 text-neutral-300">{duration}</span>}
                                                    </div>
                                                </div>
                                                <FaArrowRight className="hidden shrink-0 text-neutral-500 transition group-hover:translate-x-0.5 group-hover:text-white sm:block" aria-hidden="true" />
                                            </a>
                                        </li>
                                    );
                                })}
                            </ul>
                        </>
                    )}

                    <p className="mt-10 hidden text-center text-xs text-neutral-600 sm:block">
                        <kbd className="rounded border border-white/10 px-1.5 py-0.5 text-neutral-400">↑</kbd> <kbd className="rounded border border-white/10 px-1.5 py-0.5 text-neutral-400">↓</kbd> to move · <kbd className="rounded border border-white/10 px-1.5 py-0.5 text-neutral-400">Enter</kbd> to open · <kbd className="rounded border border-white/10 px-1.5 py-0.5 text-neutral-400">Esc</kbd> to close
                    </p>
                </div>
            </div>
        </div>
    );
}

function NavBar() {
    const { user } = useAuth();
    const [searchOpen, setSearchOpen] = useState(false);
    const closeSearch = useCallback(() => setSearchOpen(false), []);

    useEffect(() => {
        const onKeyDown = (event) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
                event.preventDefault();
                setSearchOpen(true);
            }
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, []);

    return (
        <>
            <MobileNav user={user} onSearch={() => setSearchOpen(true)} />
            <aside
                aria-label="Main navigation"
                className="group/sidebar fixed inset-y-0 left-0 z-40 hidden sm:flex w-[68px] flex-col items-center overflow-visible py-5 motion-reduce:transition-none"
            >
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 -z-10 w-[360px] bg-gradient-to-r from-black/90 via-black/65 via-[55%] to-transparent opacity-0 transition-opacity duration-500 ease-out group-hover/sidebar:opacity-100 group-focus-within/sidebar:opacity-100 motion-reduce:transition-none"
                />

                <div className="relative mb-6 flex h-16 w-full shrink-0 items-center justify-start pl-1">
                    <div className="flex h-12 w-12 shrink-0 -translate-x-1 items-center justify-center"><Logo /></div>
                </div>

                <nav className="flex min-h-0 w-full flex-1 flex-col justify-center gap-2 px-2" aria-label="Explore">
                    <Link to="/" aria-label="Home" className="block rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/80">
                        <NavLink icon={<FaHome className="h-5 w-5 sm:h-[21px] sm:w-[21px]" />} label="Home" />
                    </Link>

                    <button type="button" onClick={() => setSearchOpen(true)} aria-label="Search adventures" title="Search" className="block rounded-full text-left outline-none focus-visible:ring-2 focus-visible:ring-amber-300">
                        <NavLink icon={<FaSearch className="h-5 w-5 sm:h-[21px] sm:w-[21px]" />} label="Search" />
                    </button>
                    <Link to="/events" aria-label="Upcoming dates" className="block rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/80">
                        <NavLink icon={<FaRegCalendarAlt className="h-5 w-5 sm:h-[21px] sm:w-[21px]" />} label="Upcoming dates" />
                    </Link>
                    <Link to="/trips" aria-label="Tours" className="block rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/80">
                        <NavLink icon={<FaSuitcaseRolling className="h-5 w-5 sm:h-[21px] sm:w-[21px]" />} label="Tours" />
                    </Link>
                    <Link to="/treks" aria-label="Treks" className="block rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/80">
                        <NavLink icon={<FaHiking className="h-5 w-5 sm:h-[21px] sm:w-[21px]" />} label="Treks" />
                    </Link>
                    <Link to="/adventure-activity" aria-label="Adventure Activity" className="block rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/80">
                        <NavLink icon={<FaCampground className="h-5 w-5 sm:h-[21px] sm:w-[21px]" />} label="Adventure Activity" />
                    </Link>
                    <Link to="/peak-expedition" aria-label="Peak Expedition" className="block rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/80">
                        <NavLink icon={<FaMountain className="h-5 w-5 sm:h-[21px] sm:w-[21px]" />} label="Peak Expedition" />
                    </Link>
                    <Link to="/park-development-design" aria-label="Park Development and Design" className="block rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/80">
                        <NavLink icon={<FaTree className="h-5 w-5 sm:h-[21px] sm:w-[21px]" />} label="Park Development" />
                    </Link>
                </nav>

                <div className="mt-3 flex w-full flex-col gap-2 px-2 pt-3">
                    {!isInstalled() && (
                        <button type="button" onClick={openInstallDialog} aria-label="Get the app" title="Get the app" className="block rounded-full text-left outline-none focus-visible:ring-2 focus-visible:ring-white/80">
                            <NavLink icon={<FiDownload className="h-5 w-5 sm:h-[21px] sm:w-[21px]" />} label="Get the app" />
                        </button>
                    )}
                    <Link to={user ? "/profile" : "/auth"} aria-label="Profile" className="block rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/80">
                        <NavLink icon={<FaUserCircle className="h-5 w-5 sm:h-[21px] sm:w-[21px]" />} label="Profile" />
                    </Link>
                </div>
            </aside>
            {searchOpen && <EventSearchOverlay onClose={closeSearch} />}
        </>
    );
}

export default NavBar;
