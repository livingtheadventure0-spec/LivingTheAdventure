import { startTransition, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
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
import { AnimatePresence, motion } from 'motion/react';
import LiquidGlassTabBar from '../ui/liquid-glass-notched-dock.tsx';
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

// More menu: panel springs up, rows follow one after another.
const SHEET_SPRING = { type: 'spring', stiffness: 380, damping: 34 };
const listMotion = { hidden: {}, shown: { transition: { staggerChildren: 0.05, delayChildren: 0.08 } } };
const rowMotion = {
    hidden: { opacity: 0, y: 14, scale: 0.98 },
    shown: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 420, damping: 30 } },
};

// Phone-only navigation: every destination has a visible name.
function MobileNav({ user, onSearch }) {
    const [open, setOpen] = useState(false);
    const { pathname: path } = useLocation();
    const navigate = useNavigate();

    const addShortcut = () => {
        setOpen(false);
        openInstallDialog();
    };
    const account = user
        ? { href: '/profile', label: 'My Profile', hint: 'Bookings and favourites', Icon: FaUserCircle }
        : { href: '/auth', label: 'Login / Signup', hint: 'Save favourites and book', Icon: FaUserCircle };
    const moreItems = [...MORE, account];
    const moreActive = open || moreItems.some((item) => item.href === path);

    // The tab you tapped, shown at once so the ball starts gliding before the new
    // page has been built. Cleared once the page has changed.
    const [tapped, setTapped] = useState(null);

    // Any move to another page closes the More menu.
    useEffect(() => {
        setOpen(false);
        setTapped(null);
    }, [path]);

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
            <AnimatePresence>
            {open && (
                <motion.div key="more-sheet" exit={{ opacity: 1 }} className="fixed inset-0 z-40 flex items-end" role="dialog" aria-modal="true" aria-label="More options">
                    <motion.button
                        type="button"
                        aria-label="Close menu"
                        onClick={() => setOpen(false)}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
                    />
                    <motion.div
                        initial={{ y: '100%' }}
                        animate={{ y: 0 }}
                        exit={{ y: '100%', transition: { duration: 0.22, ease: 'easeIn' } }}
                        transition={SHEET_SPRING}
                        className="relative max-h-[80vh] w-full overflow-y-auto rounded-t-3xl border-t border-white/10 bg-neutral-950 px-4 pt-4 pb-[calc(7rem+env(safe-area-inset-bottom))] text-white"
                    >
                        <div className="mb-3 flex items-center justify-between">
                            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-amber-300">Explore more</p>
                            <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="flex h-9 w-9 items-center justify-center rounded-full bg-white/5 text-neutral-300">
                                <FaTimes />
                            </button>
                        </div>
                        <motion.ul className="space-y-2" variants={listMotion} initial="hidden" animate="shown">
                            {moreItems.map(({ href, label, hint, Icon }) => (
                                <motion.li key={href} variants={rowMotion}>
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
                                </motion.li>
                            ))}
                        </motion.ul>
                        {!isInstalled() && (
                            <motion.button initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 30, delay: 0.08 + moreItems.length * 0.05 }} type="button" onClick={addShortcut} className="mt-2 flex w-full items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-left">
                                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/5 text-amber-300">
                                    <FiDownload className="h-5 w-5" />
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-semibold">Get the app</span>
                                    <span className="block text-xs text-neutral-400">Install Living on your phone</span>
                                </span>
                                <FaChevronRight className="h-3 w-3 text-neutral-500" />
                            </motion.button>
                        )}
                    </motion.div>
                </motion.div>
            )}
            </AnimatePresence>

            {!open && (
                <button
                    type="button"
                    onClick={onSearch}
                    aria-label="Search adventures"
                    className="fixed bottom-[calc(7.5rem+env(safe-area-inset-bottom))] right-4 z-50 flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-black/90 text-white shadow-lg shadow-black/50 outline-none backdrop-blur-md transition active:scale-95 focus-visible:ring-2 focus-visible:ring-white"
                >
                    <FaSearch className="h-5 w-5" />
                </button>
            )}

            {/* Notched liquid glass tab bar: the chosen icon rides in a yellow bubble
                that slides along the bar's top edge. */}
            <LiquidGlassTabBar
                placement="fixed"
                theme="dark"
                label="Explore"
                accent="#000000"
                notchDepth={1.5}
                effects={{ speed: 0.55 }}
                ignoreReducedMotion
                glass={{ blur: 6, opacity: 0.35, edge: 0.9, distortion: 20 }}
                style={{ zIndex: 50, '--lgd-on-accent': '#fcd34d' }}
                items={[
                    ...TABS.map(({ href, label, Icon }) => ({ id: href, href, label, icon: <Icon /> })),
                    { id: 'more', href: '#more', label: 'More', icon: <FaThLarge /> },
                ]}
                activeId={tapped ?? (open || (moreActive && !TABS.some((tab) => tab.href === path)) ? 'more' : TABS.find((tab) => tab.href === path)?.href)}
                onNavigate={(item, event) => {
                    event.preventDefault();
                    if (item.id === 'more') {
                        setOpen((value) => !value);
                        return;
                    }
                    setOpen(false);
                    if (item.href === path) return;
                    // Move the ball now. Start building the new page a moment later,
                    // in the background, so the glide is already under way and the
                    // phone keeps drawing it while the page loads.
                    setTapped(item.id);
                    window.setTimeout(() => startTransition(() => navigate(item.href)), 120);
                }}
            />
        </div>
    );
}

export default MobileNav;
