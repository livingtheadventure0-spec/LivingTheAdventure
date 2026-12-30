import { startTransition, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
    FaHome,
    FaUserCircle,
    FaSearch,
    FaTimes,
    FaThLarge,
    FaChevronRight,
    FaRegCalendarAlt,
} from 'react-icons/fa';
import { FiDownload } from 'react-icons/fi';
import { AnimatePresence, motion } from 'motion/react';
import { useTabs } from '../../tabs/tabs.js';
import LumaBar from '../ui/futuristic-nav.tsx';
import { isInstalled, openInstallDialog } from '../../utils/installApp.js';

// The bottom bar has room for Home, the first tabs of the admin's Tab manager, and More.
const TABS_IN_BAR = 3;
const HOME = { href: '/', label: 'Home', Icon: FaHome };
const DATES = { href: '/events', label: 'Upcoming dates', hint: 'Every trip date, soonest first', Icon: FaRegCalendarAlt };

// More menu: panel springs up, rows follow one after another.
const SHEET_SPRING = { type: 'spring', stiffness: 380, damping: 34 };
const listMotion = { hidden: {}, shown: { transition: { staggerChildren: 0.05, delayChildren: 0.08 } } };
const rowMotion = {
    hidden: { opacity: 0, y: 14, scale: 0.98 },
    shown: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 420, damping: 30 } },
};

// Phone-only navigation: every destination has a visible name.
function MobileNav({ user, partner, onSearch }) {
    const [open, setOpen] = useState(false);
    const { pathname: path } = useLocation();
    const navigate = useNavigate();
    const { tabs } = useTabs();
    const menuTabs = tabs.filter((tab) => tab.show_in_menu);
    const barTabs = [HOME, ...menuTabs.slice(0, TABS_IN_BAR).map((tab) => ({ href: tab.path, label: tab.short, Icon: tab.Icon }))];
    const moreTabs = menuTabs.slice(TABS_IN_BAR).map((tab) => ({ href: tab.path, label: tab.name, hint: tab.hint, Icon: tab.Icon }));

    const addShortcut = () => {
        setOpen(false);
        openInstallDialog();
    };
    const account = partner
        ? { href: '/partner', label: 'Partner dashboard', hint: 'Your prices, bookings and messages', Icon: FaUserCircle }
        : user ? { href: '/profile', label: 'My Profile', hint: 'Bookings and favourites', Icon: FaUserCircle }
        : { href: '/auth', label: 'Login / Signup', hint: 'Save favourites and book', Icon: FaUserCircle };
    const moreItems = [DATES, ...moreTabs, account];
    const moreActive = open || moreItems.some((item) => item.href === path);

    // The tab you tapped, shown at once so the ball starts gliding before the new
    // page has been built. Cleared once the page has changed.
    const [tapped, setTapped] = useState(null);

    // After a few seconds with no touching or scrolling the bottom bar shrinks;
    // any touch, scroll, tap or key brings it back to full size.
    const IDLE_MS = 3000;
    const [compact, setCompact] = useState(false);
    useEffect(() => {
        let timer = window.setTimeout(() => setCompact(true), IDLE_MS);
        const wake = () => {
            setCompact(false);
            window.clearTimeout(timer);
            timer = window.setTimeout(() => setCompact(true), IDLE_MS);
        };
        const events = ['scroll', 'touchstart', 'pointerdown', 'keydown', 'wheel'];
        for (const name of events) window.addEventListener(name, wake, { passive: true });
        return () => {
            window.clearTimeout(timer);
            for (const name of events) window.removeEventListener(name, wake);
        };
    }, []);

    // Scrolling down slides the bar and the search button away, so they never cover the
    // trips; scrolling up a little, or reaching the top or the end, brings them back.
    const [away, setAway] = useState(false);
    useEffect(() => {
        let last = window.scrollY;
        const onScroll = () => {
            const now = window.scrollY;
            const left = document.documentElement.scrollHeight - window.innerHeight - now;
            if (now < 80 || left < 40) setAway(false);
            else if (Math.abs(now - last) < 8) return;
            else setAway(now > last);
            last = now;
        };
        const onKeyDown = () => setAway(false);
        window.addEventListener('scroll', onScroll, { passive: true });
        document.addEventListener('keydown', onKeyDown);
        return () => {
            window.removeEventListener('scroll', onScroll);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, []);

    // Any move to another page closes the More menu.
    useEffect(() => {
        setAway(false);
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
                        className="relative max-h-[80vh] w-full overflow-y-auto rounded-t-3xl border-t border-white/10 bg-neutral-950 px-4 pt-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] text-white"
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

            {/* Up here, under the sign-in buttons, it never covers "View all" or the trips when a page opens. */}
            {!open && (
                <button
                    type="button"
                    onClick={onSearch}
                    aria-label="Search adventures"
                    className={`fixed top-[calc(5.25rem+env(safe-area-inset-top))] right-4 z-50 flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-black/90 text-white shadow-lg shadow-black/50 outline-none backdrop-blur-md transition-[translate,scale] duration-300 ease-out active:scale-95 focus-visible:ring-2 focus-visible:ring-white motion-reduce:transition-none ${away ? '-translate-y-48' : 'translate-y-0'}`}
                >
                    <FaSearch className="h-5 w-5" />
                </button>
            )}

            {/* LumaBar: floating glass bar, a yellow glow slides under the chosen icon. */}
            <LumaBar
                compact={compact && !open}
                away={away && !open}
                items={[
                    ...barTabs.map(({ href, label, Icon }) => ({ id: href, label, icon: <Icon className="h-[22px] w-[22px]" /> })),
                    { id: 'more', label: 'More', icon: <FaThLarge className="h-[22px] w-[22px]" /> },
                ]}
                activeId={tapped ?? (open || (moreActive && !barTabs.some((tab) => tab.href === path)) ? 'more' : barTabs.find((tab) => tab.href === path)?.href)}
                onSelect={(item) => {
                    if (item.id === 'more') {
                        setOpen((value) => !value);
                        return;
                    }
                    setOpen(false);
                    if (item.id === path) return;
                    // Move the glow now; build the new page a moment later in the background.
                    setTapped(item.id);
                    window.setTimeout(() => startTransition(() => navigate(item.id)), 120);
                }}
            />
        </div>
    );
}

export default MobileNav;
