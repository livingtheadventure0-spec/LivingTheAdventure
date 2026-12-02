import { useEffect, useState } from 'react';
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
    FaPlus,
} from 'react-icons/fa';
import { isInstalled, isIos, promptInstall } from '../../utils/installApp.js';

const TABS = [
    { href: '/', label: 'Home', Icon: FaHome },
    { href: '/trips', label: 'Tours', Icon: FaSuitcaseRolling },
    { href: '/treks', label: 'Treks', Icon: FaHiking },
    { href: '/adventure-activity', label: 'Adventure', Icon: FaCampground },
];

const MORE = [
    { href: '/peak-expedition', label: 'Peak Expedition', hint: 'Summit climbs and expeditions', Icon: FaMountain },
    { href: '/park-development-design', label: 'Park Development', hint: 'Adventure park design and build', Icon: FaTree },
];

const itemClass = (active) =>
    `flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium outline-none focus-visible:bg-white/10 ${active ? 'text-amber-300' : 'text-white/70'}`;

// Phone-only navigation: every destination has a visible name.
function MobileNav({ user, onSearch }) {
    const [open, setOpen] = useState(false);
    const [showSteps, setShowSteps] = useState(false);
    const path = window.location.pathname;

    // Use the browser's install dialog if it has one, otherwise explain the steps.
    const addShortcut = async () => {
        if (!(await promptInstall())) setShowSteps(true);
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
                                    <a href={href} className={`flex items-center gap-4 rounded-2xl border p-3 ${path === href ? 'border-amber-300/50 bg-amber-300/10' : 'border-white/10 bg-white/[0.03]'}`}>
                                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/5 text-amber-300">
                                            <Icon className="h-5 w-5" />
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-sm font-semibold">{label}</span>
                                            <span className="block text-xs text-neutral-400">{hint}</span>
                                        </span>
                                        <FaChevronRight className="h-3 w-3 text-neutral-500" />
                                    </a>
                                </li>
                            ))}
                        </ul>
                        {!isInstalled() && (
                            <div className="mt-3 border-t border-white/10 pt-3">
                                <button type="button" onClick={addShortcut} aria-expanded={showSteps} className="flex w-full items-center gap-4 rounded-2xl border border-amber-300/40 bg-amber-300/10 p-3 text-left">
                                    <img src="/icons/icon-192.png" alt="" width="44" height="44" className="h-11 w-11 shrink-0 rounded-xl border border-white/15" />
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-sm font-semibold">Add Living to Home Screen</span>
                                        <span className="block text-xs text-neutral-400">Open it like an app, in one tap</span>
                                    </span>
                                    <FaPlus className="h-3.5 w-3.5 text-amber-300" />
                                </button>
                                {showSteps && (
                                    <ol role="status" className="mt-3 list-decimal space-y-1 pl-6 text-sm leading-6 text-neutral-300">
                                        {isIos() ? (
                                            <>
                                                <li>Tap the Share button in your browser</li>
                                                <li>Choose “Add to Home Screen”</li>
                                                <li>Tap “Add”</li>
                                            </>
                                        ) : (
                                            <>
                                                <li>Open your browser menu (⋮)</li>
                                                <li>Choose “Add to Home screen” or “Install app”</li>
                                                <li>Confirm</li>
                                            </>
                                        )}
                                    </ol>
                                )}
                            </div>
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
                        <a key={href} href={href} aria-current={path === href ? 'page' : undefined} className={itemClass(!open && path === href)}>
                            <Icon className="h-5 w-5" />
                            {label}
                        </a>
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
