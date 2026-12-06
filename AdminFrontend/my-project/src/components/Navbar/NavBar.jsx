import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { CalendarCheck, CalendarClock, Inbox, CalendarDays, ChartColumn, ChevronDown, Compass, House, Images, LayoutDashboard, LogOut, Menu, ScrollText, Settings, ShieldCheck, SlidersHorizontal, Star, TicketPercent, Users, X } from "lucide-react";
import BrandLogo from "../BrandLogo";
import NotificationBell from "./NotificationBell";
import ThemeToggle from "../ThemeToggle";
import { areaForPath, clearMe, firstAllowedPath, useAccess } from "../../access";

/**
 * Admin menu: a white left sidebar on wide screens (fixed, 16rem wide; the page
 * makes room for it in index.css) and a slide-in drawer on phones/tablets.
 * Light + navy theme, matching the new site icon.
 */

const EASE = [0.16, 1, 0.3, 1];

const NAV_GROUPS = [
    {
        title: "Manage",
        links: [
            { label: "Home", to: "/admin/home", icon: House },
            { label: "Heroes", to: "/admin/heroes", icon: Images },
            { label: "Bookings", to: "/admin/bookings", icon: CalendarCheck },
            { label: "Unpaid follow-up", to: "/admin/bookings/unpaid", icon: CalendarClock },
            { label: "Enquiries", to: "/admin/enquiries", icon: Inbox },
            { label: "Coupon codes", to: "/admin/coupons", icon: TicketPercent },
            { label: "Reviews", to: "/admin/reviews", icon: Star },
            { label: "Trip calendar", to: "/admin/trips", icon: CalendarDays },
            { label: "Customers", to: "/admin/users", icon: Users },
            { label: "Website filters", to: "/admin/filters", icon: SlidersHorizontal },
            { label: "Guides", to: "/admin/guides", icon: Compass },
            { label: "Admins", to: "/admin/admins", icon: ShieldCheck },
        ],
    },
    {
        title: "Insights",
        links: [
            { label: "Dashboard", to: "/admin/dashboard", icon: LayoutDashboard },
            { label: "Analytics", to: "/admin/analytics", icon: ChartColumn },
            { label: "Logs", to: "/admin/logs", icon: ScrollText },
        ],
    },
];

function Brand({ home = "/admin/home", size = "md" }) {
    return (
        <Link to={home} aria-label="Living The Adventure admin home" className="flex items-center">
            <BrandLogo size={size} />
        </Link>
    );
}

function NavItem({ link, active, onClick }) {
    const Icon = link.icon;
    return (
        <Link
            to={link.to}
            onClick={onClick}
            aria-current={active ? "page" : undefined}
            className={`group flex items-center gap-3 rounded-2xl px-2.5 py-2 text-[15px] font-medium transition-colors ${active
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
            {link.label}
        </Link>
    );
}

function NavLinks({ isActive, onNavigate, can }) {
    // Only show pages this admin may open.
    const groups = NAV_GROUPS
        .map((group) => ({ ...group, links: group.links.filter((link) => can(areaForPath(link.to))) }))
        .filter((group) => group.links.length > 0);
    return (
        <nav className="flex flex-col gap-6" aria-label="Admin">
            {groups.map((group) => (
                <div key={group.title}>
                    <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                        {group.title}
                    </p>
                    <div className="flex flex-col gap-1">
                        {group.links.map((link) => (
                            <NavItem key={link.to} link={link} active={isActive(link.to)} onClick={onNavigate} />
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
        localStorage.clear();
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
                className="group flex items-center gap-3 rounded-2xl px-2.5 py-2 text-left text-[15px] font-medium text-[#334155] transition-colors hover:bg-[#FDECEA] hover:text-[#B42318]"
            >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3F6FB] text-[#0F172A] transition-colors group-hover:bg-white group-hover:text-[#B42318]">
                    <LogOut size={18} strokeWidth={2} aria-hidden="true" />
                </span>
                Log out
            </button>
            <p className="mt-3 px-3 text-xs text-[#94A3B8]">© {new Date().getFullYear()} Living The Adventure</p>
        </div>
    );

    return (
        <>
            {/* Wide screens: fixed left sidebar */}
            <aside className="admin-sidebar fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-[#E3E8F0] bg-white px-4 py-6 lg:flex">
                <div className="px-2">
                    <Brand home={me ? firstAllowedPath(me) : undefined} />
                </div>
                <div className="mt-8 flex-1 overflow-y-auto pr-1">
                    <NavLinks isActive={isActive} can={can} />
                </div>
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
                                            <p className="truncate text-xs text-[#6B7586]">{adminEmail}</p>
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
                            <div className="mt-7 flex-1 overflow-y-auto">
                                <NavLinks isActive={isActive} can={can} onNavigate={() => setMobileOpen(false)} />
                            </div>
                            {footer}
                        </motion.aside>
                    </>
                )}
            </AnimatePresence>
        </>
    );
}
