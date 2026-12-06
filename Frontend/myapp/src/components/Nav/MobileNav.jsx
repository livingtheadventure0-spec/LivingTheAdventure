import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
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
    FaThLarge,
    FaChevronRight,
    FaRegCalendarAlt,
} from 'react-icons/fa';
import { FiDownload } from 'react-icons/fi';
import { isInstalled, openInstallDialog } from '../../utils/installApp.js';

const TABS = [
    { href: '/', label: 'Home', Icon: FaHome },
    { href: '/trips', label: 'Tours', Icon: FaSuitcaseRolling },
    { href: '/treks', label: 'Treks', Icon: FaHiking },
    { href: '/adventure-activity', label: 'Adventure', Icon: FaCampground },
];

const MORE = [
    { href: '/events', label: 'Upcoming dates', hint: 'Every trip date, soonest first', Icon: FaRegCalendarAlt },
    { href: '/peak-expedition', label: 'Peak Expedition', hint: 'Summit climbs and expeditions', Icon: FaMountain },
    { href: '/park-development-design', label: 'Park Development', hint: 'Adventure park design and build', Icon: FaTree },
];

const itemClass = (active) =>
    `flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium outline-none focus-visible:bg-white/10 ${active ? 'text-amber-300' : 'text-white/70'}`;

// Phone-only navigation: every destination has a visible name.
function MobileNav({ user, onSearch }) {
    const [open, setOpen] = useState(false);
    const { pathname: path } = useLocation();

    const addShortcut = () => {
        setOpen(false);
        openInstallDialog();
    };
    const account = user
        ? { href: '/profile', label: 'My Profile', hint: 'Bookings and favourites', Icon: FaUserCircle }
        : { href: '/auth', label: 'Login / Signup', hint: 'Save favourites and book', Icon: FaUserCircle };
    const moreItems = [...MORE, account];
    const moreActive = open || moreItems.some((item) => item.href === path);

    useEffect(() => {
        if (!open) return undefined;
        const onKeyDown = (event) => {
            if (event.key === 'Escape') setOpen(false);
        };
        document.addEventListener('keydown', onKeyDown);
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKeyDown);
            document.body.style.overflow = '';
        };
    }, [open]);

    return (
        <div className="sm:hidden">
            {open && (
                <div className="fixed inset-0 z-40 flex items-end" role="dialog" aria-modal="true" aria-label="More options">
                    <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
                    <div className="relative max-h-[80vh] w-full overflow-y-auto rounded-t-3xl border-t border-white/10 bg-neutral-950 px-4 pt-4 pb-[calc(5rem+env(safe-area-inset-bottom))] text-white">
                        <div className="mb-3 flex items-center justify-between">
                            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-amber-300">Explore more</p>
                            <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="flex h-9 w-9 items-center justify-center rounded-full bg-white/5 text-neutral-300">
                                <FaTimes />
                            </button>
                        </div>
                        <ul className="space-y-2">
                            {moreItems.map(({ href, label, hint, Icon }) => (
                                <li key={href}>
                                    <Link to={href} onClick={() => setOpen(false)} className={`flex items-center gap-4 rounded-2xl border p-3 ${path === href ? 'border-amber-300/50 bg-amber-300/10' : 'border-white/10 bg-white/[0.03]'}`}>
                                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/5 text-amber-300">
                                            <Icon className="h-5 w-5" />
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-sm font-semibold">{label}</span>
                                            <span className="block text-xs text-neutral-400">{hint}</span>
                                        </span>
                                        <FaChevronRight className="h-3 w-3 text-neutral-500" />
                                    </Link>
                                </li>
                            ))}
                        </ul>
                        {!isInstalled() && (
                            <button type="button" onClick={addShortcut} className="mt-2 flex w-full items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-left">
                                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/5 text-amber-300">
                                    <FiDownload className="h-5 w-5" />
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-semibold">Get the app</span>
                                    <span className="block text-xs text-neutral-400">Install Living on your phone</span>
                                </span>
                                <FaChevronRight className="h-3 w-3 text-neutral-500" />
                            </button>
                        )}
                    </div>
                </div>
            )}

            {!open && (
                <button
                    type="button"
                    onClick={onSearch}
                    aria-label="Search adventures"
                    className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-50 flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-black/90 text-white shadow-lg shadow-black/50 outline-none backdrop-blur-md transition active:scale-95 focus-visible:ring-2 focus-visible:ring-white"
                >
                    <FaSearch className="h-5 w-5" />
                </button>
            )}

            <nav aria-label="Explore" className="fixed inset-x-0 bottom-0 z-50 border-t border-white/10 bg-black/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md">
                <div className="grid grid-cols-5">
                    {TABS.map(({ href, label, Icon }) => (
                        <Link key={href} to={href} aria-current={path === href ? 'page' : undefined} className={itemClass(!open && path === href)}>
                            <Icon className="h-5 w-5" />
                            {label}
                        </Link>
                    ))}
                    <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className={itemClass(moreActive)}>
                        <FaThLarge className="h-5 w-5" />
                        More
                    </button>
                </div>
            </nav>
        </div>
    );
}

export default MobileNav;
