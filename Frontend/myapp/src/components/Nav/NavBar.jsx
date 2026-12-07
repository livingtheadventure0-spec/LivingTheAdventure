import { useCallback, useEffect, useState } from 'react';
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
import SearchOverlay from './SearchOverlay.jsx';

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

                <Link to="/" aria-label="Living The Adventure home" className="relative mb-4 flex h-14 w-full shrink-0 items-center justify-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-white/80 [@media(max-height:720px)]:mb-2 [@media(max-height:720px)]:h-11">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center [@media(max-height:720px)]:h-9 [@media(max-height:720px)]:w-9"><Logo /></div>
                </Link>

                {/* Stays below the logo even on short laptop screens. */}
                <nav className="flex min-h-0 w-full flex-1 flex-col justify-center-safe gap-2 px-2 [@media(max-height:720px)]:gap-0" aria-label="Explore">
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

                <div className="mt-2 flex w-full shrink-0 flex-col px-2">
                    <Link to={user ? "/profile" : "/auth"} aria-label="Profile" className="block rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/80">
                        <NavLink icon={<FaUserCircle className="h-5 w-5 sm:h-[21px] sm:w-[21px]" />} label="Profile" />
                    </Link>
                </div>
            </aside>
            {searchOpen && <SearchOverlay onClose={closeSearch} />}
        </>
    );
}

export default NavBar;
