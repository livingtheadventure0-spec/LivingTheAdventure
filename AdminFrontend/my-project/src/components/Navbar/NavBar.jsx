import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown, Search, LogOut, Menu, Settings, X } from "lucide-react";
import { NAV_GROUPS } from "./menu";
import BrandLogo from "../BrandLogo";
import NotificationBell from "./NotificationBell";
import ThemeToggle from "../ThemeToggle";
import SearchPalette from "./SearchPalette";
import useMenuCounts from "./useMenuCounts";
import { clearMe, firstAllowedPath, useAccess } from "../../access";
import { clearSession } from "../../session";

/**
 * Admin menu: a white left sidebar on wide screens (fixed, 16rem wide; the page
 * makes room for it in index.css) and a slide-in drawer on phones/tablets.
 * Light + navy theme, matching the new site icon.
 */

const EASE = [0.16, 1, 0.3, 1];


const SETTINGS_LINK = { label: "Settings", keywords: "password account profile email", to: "/admin/settings", icon: Settings };

// Only pages this admin may open.
function visibleGroups(can) {
    return NAV_GROUPS
        .map((group) => ({ ...group, links: group.links.filter((link) => can.path(link.to) && !(link.within && can.path(link.within))) }))
        .filter((group) => group.links.length > 0);
}

function SearchButton({ onClick }) {
    const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    return (
        <button
            type="button"
            onClick={onClick}
            aria-label="Search the admin"
            className="flex w-full items-center gap-2.5 rounded-xl border border-[#E3E8F0] bg-[#F3F6FB] py-2.5 pl-3 pr-2.5 text-left text-sm text-[#5B6475] transition-colors hover:border-[#1E4FB4] hover:text-[#0F172A]"
        >
            <Search size={16} aria-hidden="true" />
            <span className="flex-1">Search everything</span>
            <kbd className="hidden rounded-md border border-[#E3E8F0] bg-white px-1.5 py-0.5 font-sans text-[11px] font-medium lg:block">
                {isMac ? "⌘K" : "Ctrl K"}
            </kbd>
        </button>
    );
}

function Brand({ home = "/admin/home", size = "md" }) {
    return (
        <Link to={home} aria-label="Living The Adventure admin home" className="flex items-center">
            <BrandLogo size={size} />
        </Link>
    );
}

const isNew = (link) => Boolean(link.newUntil) && Date.now() < Date.parse(link.newUntil);

function NavItem({ link, active, onClick, count = 0 }) {
    const Icon = link.icon;
    return (
        <Link
            to={link.to}
            onClick={onClick}
            aria-current={active ? "page" : undefined}
            className={`group flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-[15px] font-medium transition-colors ${active
                ? "bg-[#EAF0FB] text-[#0F3D91]"
                : "text-[#334155] hover:bg-[#F3F6FB] hover:text-[#0F172A]"
                }`}
        >
            <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${active
                    ? "bg-[#0F3D91] text-white shadow-sm"
                    : "bg-[#F3F6FB] text-[#0F172A] group-hover:bg-white"
                    }`}
            >
                <Icon size={18} strokeWidth={2} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1 truncate">{link.label}</span>
            {isNew(link) && <span className="shrink-0 rounded-full bg-[#E9F6EF] px-1.5 py-0.5 text-[11px] font-medium text-[#15803D]">New</span>}
            {count > 0 && (
                <span
                    className={`ml-auto inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-bold text-white ${link.urgent ? "bg-[#B42318]" : "bg-[#0F3D91]"}`}
                    aria-label={`${count} waiting`}
                >
                    {count > 99 ? "99+" : count}
                </span>
            )}
        </Link>
    );
}

let menuScroll = 0; // how far down the menu was, kept while going from page to page

/** The part of the menu that scrolls. It stays where it was and always shows the page you are on. */
function MenuScroll({ page, className, children }) {
    const box = useRef(null);
    useLayoutEffect(() => {
        const el = box.current;
        if (!el.clientHeight) return;
        el.scrollTop = menuScroll;
        const on = el.querySelector('[aria-current="page"]');
        if (!on) return;
        const view = el.getBoundingClientRect(), item = on.getBoundingClientRect();
        if (item.top < view.top) el.scrollTop -= view.top - item.top + 40;
        else if (item.bottom > view.bottom) el.scrollTop += item.bottom - view.bottom + 40;
        menuScroll = el.scrollTop;
    }, [page]);
    return <div ref={box} onScroll={(e) => { menuScroll = e.currentTarget.scrollTop; }} className={className}>{children}</div>;
}

function NavLinks({ isActive, onNavigate, groups, counts = {} }) {
    return (
        <nav className="flex flex-col gap-5" aria-label="Admin">
            {groups.map((group) => (
                <div key={group.title}>
                    <p className="mb-1.5 px-2.5 text-sm font-medium text-[#5B6475]">
                        {group.title}
                    </p>
                    <div className="flex flex-col gap-1">
                        {group.links.map((link) => (
                            <NavItem key={link.to} link={link} active={isActive(link.to)} onClick={onNavigate} count={link.badge ? counts[link.badge] || 0 : 0} />
                        ))}
                    </div>
                </div>
            ))}
        </nav>
    );
}

export default function Navbar() {
    const [menuOpen, setMenuOpen] = useState(false);
    const [mobileOpen, setMobileOpen] = useState(false);
    const menuRef = useRef(null);
    const location = useLocation();
    const { me, can } = useAccess();
    const [searchOpen, setSearchOpen] = useState(false);
    const groups = visibleGroups(can);
    const counts = useMenuCounts(location.pathname);
    const searchPages = [...groups.flatMap((g) => g.links), SETTINGS_LINK];

    const openSearch = () => {
        setMobileOpen(false);
        setSearchOpen(true);
    };

    // Cmd/Ctrl+K (or "/" when not typing) opens the search.
    useEffect(() => {
        function onKey(e) {
            const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
            if ((e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
                e.preventDefault();
                setMobileOpen(false);
                setSearchOpen((v) => !v);
            }
        }
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, []);

    const adminEmail = (() => {
        try {
            return localStorage.getItem("admin_email") || "Admin";
        } catch {
            return "Admin";
        }
    })();
    const initial = adminEmail.charAt(0).toUpperCase();

    useEffect(() => {
        function handleClick(e) {
            if (menuRef.current && !menuRef.current.contains(e.target)) {
                setMenuOpen(false);
            }
        }
        document.addEventListener("mousedown", handleClick);
        return () => document.removeEventListener("mousedown", handleClick);
    }, []);

    const handleLogout = () => {
        clearMe();
        clearSession();
        sessionStorage.clear();

        window.location.replace("/");
    };

    // A link is active on its own pages, unless a more specific link matches
    // (so "Bookings" isn't highlighted on "Unpaid follow-up").
    const isActive = (to) => {
        const path = location.pathname;
        if (!path.startsWith(to)) return false;
        return !NAV_GROUPS.some((group) => group.links.some((link) =>
            link.to !== to && link.to.startsWith(to) && path.startsWith(link.to)));
    };

    const footer = (
        <div className="flex flex-col gap-1 border-t border-[#E3E8F0] pt-4">
            <NavItem
                link={{ label: "Settings", to: "/admin/settings", icon: Settings }}
                active={isActive("/admin/settings")}
                onClick={() => setMobileOpen(false)}
            />
            <button
                type="button"
                onClick={handleLogout}
                className="group flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-[15px] font-medium text-[#334155] transition-colors hover:bg-[#FDECEA] hover:text-[#B42318]"
            >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3F6FB] text-[#0F172A] transition-colors group-hover:bg-white group-hover:text-[#B42318]">
                    <LogOut size={18} strokeWidth={2} aria-hidden="true" />
                </span>
                Log out
            </button>
            <p className="mt-3 px-2.5 text-xs text-[#5B6475]">© {new Date().getFullYear()} Living The Adventure</p>
        </div>
    );

    return (
        <>
            {/* Wide screens: fixed left sidebar */}
            <aside className="admin-sidebar fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-[#E3E8F0] bg-white px-4 py-6 lg:flex">
                <div className="px-2">
                    <Brand home={me ? firstAllowedPath(me) : undefined} />
                </div>
                <div className="mt-6">
                    <SearchButton onClick={openSearch} />
                </div>
                <MenuScroll page={location.pathname} className="mt-5 flex-1 overflow-y-auto pr-1">
                    <NavLinks isActive={isActive} groups={groups} counts={counts} />
                </MenuScroll>
                {footer}
            </aside>

            {/* Top bar */}
            <header className="sticky top-0 z-30 border-b border-[#E3E8F0] bg-white/90 backdrop-blur">
                <div className="flex h-16 items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6 lg:px-8">
                    <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
                        <button
                            type="button"
                            className="flex h-10 w-10 items-center justify-center rounded-full text-[#0F172A] hover:bg-[#F3F6FB] lg:hidden"
                            onClick={() => setMobileOpen(true)}
                            aria-label="Open menu"
                        >
                            <Menu size={22} />
                        </button>
                        <div className="lg:hidden">
                            <Brand home={me ? firstAllowedPath(me) : undefined} size="sm" />
                        </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
                        <button
                            type="button"
                            onClick={openSearch}
                            aria-label="Search the admin"
                            className="flex h-10 w-10 items-center justify-center rounded-full text-[#0F172A] hover:bg-[#F3F6FB] lg:hidden"
                        >
                            <Search size={20} />
                        </button>
                        <ThemeToggle />
                        {(can("bookings") || can("insights")) && <NotificationBell />}

                        {/* Account pill */}
                        <div className="relative" ref={menuRef}>
                            <button
                                type="button"
                                onClick={() => setMenuOpen((v) => !v)}
                                aria-expanded={menuOpen}
                                className="flex items-center gap-1.5 rounded-full bg-[#0F172A] py-1 pl-1 pr-2 text-white sm:gap-2 sm:pr-3 transition-colors hover:bg-[#1E293B]"
                            >
                                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-sm font-semibold text-[#0F3D91]">
                                    {initial}
                                </span>
                                <span className="hidden max-w-[180px] truncate text-sm font-medium md:block">{adminEmail}</span>
                                <ChevronDown size={16} className="text-white/70" />
                            </button>

                            <AnimatePresence>
                                {menuOpen && (
                                    <motion.div
                                        initial={{ opacity: 0, y: -6, scale: 0.98 }}
                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                        exit={{ opacity: 0, y: -6, scale: 0.98 }}
                                        transition={{ duration: 0.18, ease: EASE }}
                                        className="absolute right-0 mt-2 w-56 overflow-hidden rounded-2xl border border-[#E3E8F0] bg-white p-1.5 shadow-xl"
                                    >
                                        <div className="px-3 py-2">
                                            <p className="truncate text-xs text-[#5B6475]">{adminEmail}</p>
                                            {me && "permissions" in me && (
                                                <p className="mt-0.5 text-xs font-medium text-[#0F3D91]">{me.is_super_admin ? "Super admin" : "Admin (limited access)"}</p>
                                            )}
                                        </div>
                                        <Link
                                            to="/admin/settings"
                                            onClick={() => setMenuOpen(false)}
                                            className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-[#0F172A] transition-colors hover:bg-[#F3F6FB]"
                                        >
                                            <Settings size={16} /> Settings
                                        </Link>
                                        <button
                                            type="button"
                                            onClick={handleLogout}
                                            className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm text-[#B42318] transition-colors hover:bg-[#FDECEA]"
                                        >
                                            <LogOut size={16} /> Log out
                                        </button>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>
                    </div>
                </div>
            </header>

            {/* Phones and tablets: slide-in menu */}
            <AnimatePresence>
                {mobileOpen && (
                    <>
                        <motion.div
                            className="fixed inset-0 z-40 bg-[#0F172A]/40 lg:hidden"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => setMobileOpen(false)}
                        />
                        <motion.aside
                            initial={{ x: "-100%" }}
                            animate={{ x: 0 }}
                            exit={{ x: "-100%" }}
                            transition={{ duration: 0.3, ease: EASE }}
                            className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-white px-4 py-5 shadow-2xl lg:hidden"
                        >
                            <div className="flex items-center justify-between px-2">
                                <Brand home={me ? firstAllowedPath(me) : undefined} />
                                <button
                                    type="button"
                                    onClick={() => setMobileOpen(false)}
                                    className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-[#F3F6FB]"
                                    aria-label="Close menu"
                                >
                                    <X size={20} />
                                </button>
                            </div>
                            <div className="mt-5">
                                <SearchButton onClick={openSearch} />
                            </div>
                            <MenuScroll page={location.pathname} className="mt-5 flex-1 overflow-y-auto">
                                <NavLinks isActive={isActive} groups={groups} counts={counts} onNavigate={() => setMobileOpen(false)} />
                            </MenuScroll>
                            {footer}
                        </motion.aside>
                    </>
                )}
            </AnimatePresence>

            {searchOpen && <SearchPalette pages={searchPages} onClose={() => setSearchOpen(false)} />}
        </>
    );
}
