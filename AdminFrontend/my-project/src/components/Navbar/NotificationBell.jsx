import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Ban, Bell, CalendarX, CircleAlert, CircleCheck } from "lucide-react";
import API from "../../api";

/**
 * Notifications bell: what happened with bookings since the admin last looked.
 * - Paid booking    -> "New paid booking"
 * - Not paid yet    -> "Payment not finished" (someone started booking but didn't pay)
 * - Cancel request  -> "Wants to cancel" (stays on top until the team answers)
 * - Cancelled       -> "Booking cancelled"
 * "Last looked" is kept in this browser (localStorage), so each computer tracks its own.
 * Tapping one opens that booking (or cancel request) and marks it as read.
 * Read-only: it never changes any booking.
 */

const EASE = [0.16, 1, 0.3, 1];
const SEEN_KEY = "admin_notifications_seen_at";
const READ_KEY = "admin_notifications_read"; // ones opened one by one since then
const REFRESH_MS = 2 * 60 * 1000; // check again every 2 minutes
const FRESH_MS = 15 * 1000; // opening the panel checks again if older than this
const SHOW = 12; // newest items listed in the panel
const FIRST_VISIT_DAYS = 7; // first time on a computer: count the last week as new

// Shared between pages so moving around the admin doesn't reload every time.
let cache = { at: 0, items: null };

/** Backend times have no timezone and are UTC; read them as UTC. */
function parseTime(value) {
    if (!value) return null;
    const text = String(value);
    const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(text) ? text : `${text}Z`);
    return Number.isNaN(d.getTime()) ? null : d;
}

function timeAgo(date, now) {
    const s = Math.max(0, Math.round((now - date) / 1000));
    if (s < 60) return "just now";
    const m = Math.round(s / 60);
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} hr ago`;
    const d = Math.round(h / 24);
    if (d < 7) return `${d} day${d === 1 ? "" : "s"} ago`;
    return date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

const tidyTitle = (t) => {
    const s = String(t || "an event").replace(/\s+/g, " ").trim();
    return s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) : s;
};

const KINDS = {
    paid: { title: "New paid booking", Icon: CircleCheck, tone: "bg-[#15803D]/10 text-[#15803D]" },
    unpaid: { title: "Payment not finished", Icon: CircleAlert, tone: "bg-[#FFF8EB] text-[#8A5A11]" },
    asked: { title: "Wants to cancel", Icon: CalendarX, tone: "bg-[#C2362F]/10 text-[#C2362F]" },
    cancelled: { title: "Booking cancelled", Icon: Ban, tone: "bg-[#C2362F]/10 text-[#C2362F]" },
};
// Refunded bookings were paid too.
const PAID = ["SUCCESS", "REFUNDED", "PARTIALLY_REFUNDED"];

const rupees = (value) => `₹${Math.round(Number(value) || 0).toLocaleString("en-IN")}`;
const peopleAndTrip = (row) => {
    const count = Number(row.number_of_people) || 1;
    return `${count} ${count === 1 ? "person" : "people"} · ${tidyTitle(row.event_title)}`;
};

function bookingItem(b) {
    const cancelled = String(b.booking_status || "").toUpperCase() === "CANCELLED";
    const paid = PAID.includes(String(b.payment_status || "").toUpperCase());
    const when = parseTime(cancelled ? b.cancelled_at : paid ? b.paid_at || b.created_at : b.created_at);
    if (!when) return null;
    return {
        // A booking can notify more than once: started, paid, cancelled.
        key: `${b.booking_id}-${cancelled ? "cancelled" : paid}`,
        kind: cancelled ? "cancelled" : paid ? "paid" : "unpaid",
        to: `/admin/bookings?booking=${encodeURIComponent(b.booking_id)}`,
        when,
        name: b.user_name || "Someone",
        text: peopleAndTrip(b),
        amount: cancelled
            ? (Number(b.refunded_amount) > 0 ? `${rupees(b.refunded_amount)} refunded` : "No refund")
            : rupees(b.amount_paid ?? b.final_amount),
    };
}

function requestItem(r) {
    const when = parseTime(r.created_at);
    if (!when) return null;
    return {
        key: `cancel-request-${r.id}`,
        kind: "asked",
        to: `/admin/cancel-requests?request=${encodeURIComponent(r.id)}`,
        when,
        name: r.customer_name || "A customer",
        text: peopleAndTrip(r),
        amount: `${rupees(r.amount_paid)} paid`,
    };
}

async function fetchBookings() {
    const all = [];
    for (let page = 1; page <= 20; page += 1) {
        const { data } = await API.get("/payments/get-all-bookings", { params: { page, limit: 100 } });
        all.push(...(data.bookings || []));
        if (all.length >= (data.total || 0) || !(data.bookings || []).length) break;
    }
    return all;
}

async function fetchItems() {
    const [bookings, requests] = await Promise.all([
        fetchBookings(),
        API.get("/cancel-requests/admin", { params: { status: "PENDING" } }).then(({ data }) => data?.requests || []),
    ]);
    const newest = (a, b) => b.when - a.when;
    return [
        // Someone is waiting for an answer, so these come first.
        ...requests.map(requestItem).filter(Boolean).sort(newest),
        ...bookings.map(bookingItem).filter(Boolean).sort(newest),
    ];
}

function readSeen() {
    const saved = parseTime(localStorage.getItem(SEEN_KEY));
    if (saved) return saved;
    const first = new Date(Date.now() - FIRST_VISIT_DAYS * 86400000);
    localStorage.setItem(SEEN_KEY, first.toISOString());
    return first;
}

function readOpened() {
    try {
        const saved = JSON.parse(localStorage.getItem(READ_KEY) || "[]");
        return Array.isArray(saved) ? saved : [];
    } catch {
        return [];
    }
}

export default function NotificationBell() {
    const [open, setOpen] = useState(false);
    const [items, setItems] = useState(cache.items || []);
    const [loading, setLoading] = useState(!cache.items);
    const [error, setError] = useState("");
    const [seenAt, setSeenAt] = useState(readSeen);
    const [opened, setOpened] = useState(readOpened);
    const [now, setNow] = useState(() => Date.now());
    const ref = useRef(null);

    const load = useCallback(async (force = false) => {
        if (!force && cache.items && Date.now() - cache.at < REFRESH_MS) {
            setItems(cache.items);
            setLoading(false);
            return;
        }
        try {
            const next = await fetchItems();
            cache = { at: Date.now(), items: next };
            setItems(next);
            setError("");
        } catch {
            setError("Couldn't check for new notifications.");
        } finally {
            setLoading(false);
            setNow(Date.now());
        }
    }, []);

    useEffect(() => {
        const first = setTimeout(() => load(), 0);
        const timer = setInterval(() => load(true), REFRESH_MS);
        return () => { clearTimeout(first); clearInterval(timer); };
    }, [load]);

    useEffect(() => {
        function handleClick(e) {
            if (ref.current && !ref.current.contains(e.target)) setOpen(false);
        }
        function handleKey(e) {
            if (e.key === "Escape") setOpen(false);
        }
        document.addEventListener("mousedown", handleClick);
        document.addEventListener("keydown", handleKey);
        return () => {
            document.removeEventListener("mousedown", handleClick);
            document.removeEventListener("keydown", handleKey);
        };
    }, []);

    const isUnread = (item) => item.when > seenAt && !opened.includes(item.key);
    const unreadCount = items.filter(isUnread).length;

    const openItem = (item) => {
        setOpen(false);
        if (!isUnread(item)) return;
        const next = [...opened, item.key];
        localStorage.setItem(READ_KEY, JSON.stringify(next));
        setOpened(next);
    };

    const markAllRead = () => {
        const at = new Date();
        localStorage.setItem(SEEN_KEY, at.toISOString());
        setSeenAt(at);
        localStorage.removeItem(READ_KEY);
        setOpened([]);
    };

    const toggle = () => {
        setNow(Date.now());
        if (!open && Date.now() - cache.at > FRESH_MS) load(true);
        setOpen((v) => !v);
    };

    return (
        <div className="relative" ref={ref}>
            <button
                type="button"
                onClick={toggle}
                aria-expanded={open}
                aria-label={unreadCount ? `Notifications, ${unreadCount} new` : "Notifications"}
                className="relative flex h-10 w-10 items-center justify-center rounded-full bg-[#F3F6FB] text-[#334155] transition-colors hover:text-[#0F172A]"
            >
                <Bell size={18} />
                {unreadCount > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#C2362F] px-1 text-[11px] font-semibold leading-none text-white ring-2 ring-white">
                        {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                )}
            </button>

            <AnimatePresence>
                {open && (
                    <motion.div
                        initial={{ opacity: 0, y: -6, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.98 }}
                        transition={{ duration: 0.18, ease: EASE }}
                        className="fixed inset-x-4 top-16 z-50 overflow-hidden sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-[22rem] rounded-2xl border border-[#E3E8F0] bg-white shadow-xl"
                    >
                        <div className="flex items-center justify-between border-b border-[#E3E8F0] px-4 py-3">
                            <div>
                                <p className="text-sm font-semibold text-[#0F172A]">Notifications</p>
                                <p className="text-xs text-[#5B6475]">{unreadCount ? `${unreadCount} not read yet` : "You're all caught up"}</p>
                            </div>
                            {unreadCount > 0 && (
                                <button type="button" onClick={markAllRead} className="text-xs font-medium text-[#1E4FB4] hover:underline">
                                    Mark all as read
                                </button>
                            )}
                        </div>

                        <div className="max-h-[22rem] overflow-y-auto">
                            {loading && <p className="px-4 py-6 text-center text-sm text-[#5B6475]">Checking for news…</p>}
                            {!loading && error && <p className="px-4 py-6 text-center text-sm text-[#C2362F]">{error}</p>}
                            {!loading && !error && items.length === 0 && (
                                <p className="px-4 py-6 text-center text-sm text-[#5B6475]">No bookings yet.</p>
                            )}
                            {!loading && !error && items.slice(0, SHOW).map((item) => {
                                const isNew = isUnread(item);
                                const { title, Icon, tone } = KINDS[item.kind];
                                return (
                                    <Link
                                        key={item.key}
                                        to={item.to}
                                        onClick={() => openItem(item)}
                                        className={`flex gap-3 border-b border-[#E3E8F0] px-4 py-3 last:border-b-0 transition-colors hover:bg-[#F8FAFD] ${isNew ? "bg-[#F5F8FE]" : ""}`}
                                    >
                                        <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${tone}`}>
                                            <Icon size={16} aria-hidden="true" />
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span className="flex items-center justify-between gap-2">
                                                <span className="text-sm font-medium text-[#0F172A]">
                                                    {title}
                                                </span>
                                                {isNew && <span className="h-2 w-2 shrink-0 rounded-full bg-[#1E4FB4]" aria-label="New" />}
                                            </span>
                                            <span className="mt-0.5 block truncate text-xs text-[#334155]">
                                                {item.name} · {item.amount}
                                            </span>
                                            <span className="block truncate text-xs text-[#5B6475]">{item.text}</span>
                                            <span className="mt-0.5 block text-[11px] text-[#94A3B8]">{timeAgo(item.when, now)}</span>
                                        </span>
                                    </Link>
                                );
                            })}
                        </div>

                        <Link
                            to="/admin/bookings"
                            onClick={() => setOpen(false)}
                            className="block border-t border-[#E3E8F0] px-4 py-3 text-center text-sm font-medium text-[#1E4FB4] hover:bg-[#F8FAFD]"
                        >
                            See all bookings
                        </Link>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
