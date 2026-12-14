import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import NavLink from './NavLink';
import MobileNav from './MobileNav';
import { useAuth } from '../../context/AuthContext';
import { usePartnerName } from '../../utils/partner.js';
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
    FaRegCalendarAlt
} from 'react-icons/fa';
import SearchOverlay from './SearchOverlay.jsx';

const iconClass = 'h-5 w-5 sm:h-[21px] sm:w-[21px]';
const linkClass = 'block rounded-full text-left outline-none focus-visible:ring-2 focus-visible:ring-amber-300';

// Grouped: getting around, trips you can book, services. A thin line separates the groups.
// `also` lists the other pages that belong to the same tab (e.g. "View all treks").
const SECTIONS = [
    [
        { to: '/', label: 'Home', Icon: FaHome, exact: true },
        { search: true, Icon: FaSearch },
    ],
    [
        { to: '/events', label: 'Upcoming dates', Icon: FaRegCalendarAlt },
        { to: '/trips', label: 'Tours', Icon: FaSuitcaseRolling, also: ['/trip'] },
        { to: '/treks', label: 'Treks', Icon: FaHiking, also: ['/trek'] },
        { to: '/adventure-activity', label: 'Adventure Activity', Icon: FaCampground, also: ['/adventure'] },
    ],
    [
        { to: '/peak-expedition', label: 'Peak Expedition', Icon: FaMountain, also: ['/peak', '/peek'] },
        { to: '/development', label: 'Development', aria: 'Development: camps, adventure parks and training', Icon: FaTree },
    ],
];

const startsWith = (path, base) => path === base || path.startsWith(`${base}/`);
const isActive = (item, path) =>
    item.exact ? path === item.to : [item.to, ...(item.also ?? [])].some((base) => startsWith(path, base));

const shortcut = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K';

function NavBar() {
    const { user } = useAuth();
    const { pathname: path } = useLocation();
    const partner = usePartnerName(user);
    const account = !user ? { to: '/auth', label: 'Sign in' } : partner ? { to: '/partner', label: 'Partner dashboard' } : { to: '/profile', label: 'My profile' };
    const onAccount = ['/profile', '/partner', '/auth'].includes(path);
    const initial = (user?.displayName || user?.email || '').trim().charAt(0).toUpperCase();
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
            <MobileNav user={user} partner={partner} onSearch={() => setSearchOpen(true)} />
            <aside
                aria-label="Main navigation"
                className="group/sidebar fixed inset-y-0 left-0 z-40 hidden sm:flex w-[68px] flex-col items-center overflow-visible py-5 motion-reduce:transition-none"
            >
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 -z-10 w-[360px] bg-gradient-to-r from-black/90 via-black/65 via-[55%] to-transparent opacity-0 transition-opacity duration-500 ease-out group-hover/sidebar:opacity-100 group-focus-within/sidebar:opacity-100 motion-reduce:transition-none"
                />

                <Link to="/" aria-label="Living The Adventure home" className="relative mb-4 flex h-14 w-full shrink-0 items-center justify-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-white/80 [@media(max-height:720px)]:mb-2 [@media(max-height:720px)]:h-11">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center [@media(max-height:720px)]:h-9 [@media(max-height:720px)]:w-9"><Logo /></div>
                </Link>

                {/* Stays below the logo even on short laptop screens. */}
                <nav className="flex min-h-0 w-full flex-1 flex-col justify-center-safe gap-2 px-2 [@media(max-height:720px)]:gap-0" aria-label="Explore">
                    {SECTIONS.map((section, sectionIndex) => (
                        <div key={sectionIndex} className="flex flex-col gap-2 [@media(max-height:720px)]:gap-0">
                            {sectionIndex > 0 && <span aria-hidden="true" className="mx-auto my-1 h-px w-6 bg-white/15" />}
                            {section.map((item) => {
                                if (item.search) {
                                    return (
                                        <button key="search" type="button" onClick={() => setSearchOpen(true)} aria-label="Search adventures" aria-keyshortcuts="Control+K Meta+K" className={linkClass}>
                                            <NavLink icon={<item.Icon className={iconClass} />} label="Search" hint={shortcut} />
                                        </button>
                                    );
                                }
                                const active = isActive(item, path);
                                return (
                                    <Link key={item.to} to={item.to} aria-label={item.aria ?? item.label} aria-current={active ? 'page' : undefined} className={linkClass}>
                                        <NavLink icon={<item.Icon className={iconClass} />} label={item.label} active={active} />
                                    </Link>
                                );
                            })}
                        </div>
                    ))}
                </nav>

                <div className="mt-2 flex w-full shrink-0 flex-col px-2">
                    <Link to={account.to} aria-label={account.label} aria-current={path === account.to ? 'page' : undefined} className={linkClass}>
                        <NavLink
                            icon={initial ? <span className="flex h-[26px] w-[26px] items-center justify-center rounded-full bg-amber-300 text-[13px] font-bold text-black">{initial}</span> : <FaUserCircle className={iconClass} />}
                            label={account.label}
                            active={onAccount}
                        />
                    </Link>
                </div>
            </aside>
            {searchOpen && <SearchOverlay onClose={closeSearch} />}
        </>
    );
}

export default NavBar;
