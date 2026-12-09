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
import { AnimatePresence, motion } from 'motion/react';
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
    `relative flex h-14 flex-col items-center justify-center gap-0.5 rounded-[22px] text-[10.5px] font-medium outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-white/60 ${active ? 'text-amber-300' : 'text-white/65 active:text-white'}`;

// Springy glass bubble that slides to the chosen tab (overshoots a little, like iOS).
const BUBBLE_SPRING = { type: 'spring', stiffness: 420, damping: 26, mass: 0.9 };

// More menu: panel springs up, rows follow one after another.
const SHEET_SPRING = { type: 'spring', stiffness: 380, damping: 34 };
const listMotion = { hidden: {}, shown: { transition: { staggerChildren: 0.05, delayChildren: 0.08 } } };
const rowMotion = {
    hidden: { opacity: 0, y: 14, scale: 0.98 },
    shown: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 420, damping: 30 } },
};

function GlassBubble() {
    return (
        <motion.span
            layoutId="mobile-tab-bubble"
            transition={BUBBLE_SPRING}
            aria-hidden="true"
            className="absolute inset-0 -z-10 rounded-[22px] border border-white/15 bg-white/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.28),inset_0_-1px_0_rgba(255,255,255,0.06),0_6px_18px_-6px_rgba(0,0,0,0.6)]"
        />
    );
}

function TabContent({ Icon, label, active }) {
    return (
        <>
            {active && <GlassBubble />}
            {/* Press: the button squeezes in a little. Chosen: the icon hops and tilts. */}
            <motion.span whileTap={{ scale: 0.86 }} transition={{ type: 'spring', stiffness: 600, damping: 22 }} className="flex flex-col items-center gap-0.5">
                <motion.span
                    animate={active ? { y: [0, -6, -1], scale: [1, 1.22, 1.08], rotate: [0, -10, 0] } : { y: 0, scale: 1, rotate: 0 }}
                    transition={{ duration: 0.45, ease: 'easeOut' }}
                    className="flex"
                >
                    <Icon className="h-5 w-5" />
                </motion.span>
                <motion.span animate={{ opacity: active ? 1 : 0.8, y: active ? 0 : 1 }} transition={{ duration: 0.2 }}>
                    {label}
                </motion.span>
            </motion.span>
        </>
    );
}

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

    // Any move to another page closes the More menu.
    useEffect(() => {
        setOpen(false);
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
                        className="relative max-h-[80vh] w-full overflow-y-auto rounded-t-3xl border-t border-white/10 bg-neutral-950 px-4 pt-4 pb-[calc(5rem+env(safe-area-inset-bottom))] text-white"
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
                    className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] right-4 z-50 flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-black/90 text-white shadow-lg shadow-black/50 outline-none backdrop-blur-md transition active:scale-95 focus-visible:ring-2 focus-visible:ring-white"
                >
                    <FaSearch className="h-5 w-5" />
                </button>
            )}

            {/* Liquid glass tab bar: a floating frosted capsule with shiny edges. */}
            <nav
                aria-label="Explore"
                className="fixed inset-x-3 bottom-[calc(0.5rem+env(safe-area-inset-bottom))] z-50 isolate overflow-hidden rounded-[28px] border border-white/15 bg-neutral-900/55 p-1 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.18)] backdrop-blur-2xl backdrop-saturate-150"
            >
                {/* Light catching the top and bottom edges of the glass */}
                <span aria-hidden="true" className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent" />
                <span aria-hidden="true" className="pointer-events-none absolute inset-x-10 bottom-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />
                <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[28px] bg-gradient-to-b from-white/[0.07] via-transparent to-transparent" />
                <div className="relative grid grid-cols-5">
                    {TABS.map(({ href, label, Icon }) => {
                        const active = !open && path === href;
                        return (
                            <Link key={href} to={href} onClick={() => setOpen(false)} aria-current={path === href ? 'page' : undefined} className={itemClass(active)}>
                                <TabContent Icon={Icon} label={label} active={active} />
                            </Link>
                        );
                    })}
                    <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className={itemClass(moreActive)}>
                        <TabContent Icon={FaThLarge} label="More" active={moreActive} />
                    </button>
                </div>
            </nav>
        </div>
    );
}

export default MobileNav;
