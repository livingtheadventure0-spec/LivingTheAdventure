import { useCallback, useEffect, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { FaWhatsapp } from "react-icons/fa";
import { getApiErrorMessage, getStatus } from "../../api/errors.js";
import { useAuth } from "../../context/AuthContext";
import { money, WHATSAPP_NUMBER } from "../../utils/bookingTicket.js";
import { rememberPartner } from "../../utils/partner.js";
import BookingTicketPopup from "../BookingTicket/BookingTicketPopup.jsx";
import PartnerBookings from "./PartnerBookings.jsx";
import { primaryClass, quietClass } from "./PartnerDialog.jsx";
import PartnerMessages from "./PartnerMessages.jsx";
import PartnerOffers from "./PartnerOffers.jsx";
import ReminderDialog from "./ReminderDialog.jsx";
import TravellerDialog from "./TravellerDialog.jsx";
import { day, dayTime, fetchDashboard, people, shortId } from "./partnerApi.js";

/**
 * A travel partner's own page: totals, what needs attention, their price on each trip,
 * their bookings and the chat with our team. They sign in like any customer; the server
 * lets in only the numbers the team added as travel partners. Backend: vendors/partner_api.py
 */

const ALL = { status: "all", trip: "", date: "", search: "" };
const REFRESH_AFTER_MS = 60_000; // coming back to the page after a minute loads it again

export default function PartnerDashboard() {
    const { user, logout } = useAuth();
    const [params, setParams] = useSearchParams();
    const [data, setData] = useState(null);
    const [problem, setProblem] = useState(null); // { denied } | { message }
    const [dialog, setDialog] = useState(null); // { kind: "traveller" | "reminder" | "ticket", booking }
    const [filters, setFilters] = useState(ALL);
    const [leaving, setLeaving] = useState(false);
    const [about, setAbout] = useState(""); // booking chosen in Messages

    const load = useCallback(async () => {
        if (!user) return;
        try {
            const next = await fetchDashboard(user);
            setData(next);
            setProblem(null);
            rememberPartner(user.uid, next.partner.name);
        } catch (err) {
            if (getStatus(err) === 403) {
                rememberPartner(user.uid, null);
                setData(null);
                setProblem({ denied: true });
            } else {
                setProblem({ message: getApiErrorMessage(err, "Couldn't load your dashboard. Please try again.") });
            }
        }
    }, [user]);

    useEffect(() => {
        let last = Date.now();
        const back = () => {
            if (document.hidden || Date.now() - last < REFRESH_AFTER_MS) return;
            last = Date.now();
            load();
        };
        load();
        document.addEventListener("visibilitychange", back);
        return () => document.removeEventListener("visibilitychange", back);
    }, [load]);

    const read = useCallback(() => setData((d) => (d?.unread_messages ? { ...d, unread_messages: 0 } : d)), []);
    const updated = (booking) => setData((d) => d && { ...d, bookings: d.bookings.map((b) => (b.booking_id === booking.booking_id ? booking : b)) });

    // Signed out with "Log out": home. Opened without being signed in: sign in, then come back here.
    if (!user) return leaving ? <Navigate to="/" replace /> : <Navigate to="/auth" state={{ from: "/partner" }} replace />;

    const signOut = () => { setLeaving(true); logout(); };

    if (problem?.denied) {
        const text = encodeURIComponent("Hi Living The Adventure, I want to be a travel partner.");
        return (
            <Shell>
                <div className="mx-auto max-w-md py-16 text-center">
                    <h1 className="text-2xl font-semibold">This page is for travel partners</h1>
                    <p className="mt-3 text-sm leading-relaxed text-gray-400">You are signed in with {user.phoneNumber}. If you are our partner, sign in with the number you gave our team, or message us.</p>
                    <div className="mt-6 flex flex-wrap justify-center gap-2">
                        <a href={`https://wa.me/${WHATSAPP_NUMBER}?text=${text}`} target="_blank" rel="noopener noreferrer" className={primaryClass}><FaWhatsapp className="text-base" aria-hidden="true" /> Message us</a>
                        <button type="button" onClick={logout} className={quietClass}>Use another number</button>
                        <Link to="/" className={quietClass}>Go to home</Link>
                    </div>
                </div>
            </Shell>
        );
    }
    if (!data) {
        return (
            <Shell>
                {problem ? (
                    <div className="mx-auto max-w-md py-16 text-center">
                        <p role="alert" className="text-sm text-red-200">{problem.message}</p>
                        <button type="button" onClick={load} className={`${primaryClass} mt-5`}>Try again</button>
                    </div>
                ) : (
                    <div aria-label="Loading your dashboard" className="animate-pulse space-y-5">
                        <div className="h-10 w-56 rounded bg-white/10" />
                        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((k) => <div key={k} className="h-24 rounded-xl bg-white/5" />)}</div>
                        <div className="h-64 rounded-xl bg-white/5" />
                    </div>
                )}
            </Shell>
        );
    }

    const { partner, totals, offers, bookings, unread_messages: unread } = data;
    const tabs = [["bookings", "Bookings", bookings.length], ["offers", "Offers", offers.length], ["messages", "Messages", 0]];
    const tab = tabs.some(([id]) => id === params.get("tab")) ? params.get("tab") : bookings.length ? "bookings" : "offers";
    const show = (id) => setParams({ tab: id }, { replace: true });
    const openBooking = (b) => {
        show("bookings");
        setFilters({ ...ALL, search: `#${shortId(b.booking_id)}` });
        window.setTimeout(() => document.getElementById("partner-tabs")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
    };
    const ask = (b) => { setAbout(b.booking_id); show("messages"); };
    const open = (kind) => (booking) => setDialog({ kind, booking });

    return (
        <Shell>
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div className="min-w-0">
                    <p className="text-sm text-gray-400">Travel partner</p>
                    <h1 className="mt-0.5 break-words font-bebas text-4xl leading-tight tracking-wide sm:text-5xl">{partner.name}</h1>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <nav aria-label="Your pages" className="flex rounded-full border border-white/15 p-1 text-sm font-medium">
                        <span aria-current="page" className="inline-flex min-h-9 items-center rounded-full bg-white px-4 text-black">Dashboard</span>
                        <Link to="/profile" className="inline-flex min-h-9 items-center rounded-full px-4 text-gray-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60">My profile</Link>
                    </nav>
                    <button type="button" onClick={signOut} className={quietClass}>Log out</button>
                </div>
            </header>

            {problem?.message && <p role="alert" className="mt-5 rounded-lg border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-200">{problem.message}</p>}

            <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-white/10 bg-white/10 lg:grid-cols-4">
                <Total label="Bookings" value={totals.bookings} note={people(totals.people)} />
                <Total label="Paid" value={money(totals.paid)} note={`of ${money(totals.amount)}`} />
                <Total label="Still to pay" value={money(totals.due)} note={totals.overdue > 0 ? `${money(totals.overdue)} is late` : totals.due > 0 ? "on time" : "nothing pending"} alert={totals.overdue > 0} />
                <Total label="You saved" value={money(totals.saved)} note="with partner prices" />
            </dl>

            <Attention bookings={bookings} onPay={openBooking} onTraveller={open("traveller")} onReminder={open("reminder")} />

            <div id="partner-tabs" role="tablist" aria-label="Dashboard" className="mt-8 flex scroll-mt-16 gap-6 sm:scroll-mt-4 border-b border-white/10">
                {tabs.map(([id, label, count]) => (
                    <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls="partner-panel" onClick={() => show(id)}
                        className={`-mb-px inline-flex min-h-12 items-center gap-2 border-b-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 sm:text-base ${tab === id ? "border-white text-white" : "border-transparent text-gray-400 hover:text-white"}`}>
                        {label}
                        {count > 0 && <span className="text-sm font-normal text-gray-500">{count}</span>}
                        {id === "messages" && unread > 0 && <span aria-label={`${unread} new`} className="min-w-5 rounded-full bg-amber-300 px-1.5 text-center text-xs font-bold leading-5 text-black">{unread}</span>}
                    </button>
                ))}
            </div>
            <div id="partner-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="mt-5">
                {tab === "offers" && <PartnerOffers offers={offers} />}
                {tab === "bookings" && (
                    <PartnerBookings bookings={bookings} user={user} filters={filters} onFilters={setFilters} onTraveller={open("traveller")} onReminder={open("reminder")}
                        onTicket={open("ticket")} onAsk={ask} onPaid={load} onOffers={() => show("offers")} />
                )}
                {tab === "messages" && <PartnerMessages user={user} bookings={bookings} about={about} onAbout={setAbout} onRead={read} />}
            </div>

            {dialog?.kind === "traveller" && <TravellerDialog booking={dialog.booking} user={user} onClose={() => setDialog(null)} onSaved={updated} />}
            {dialog?.kind === "reminder" && <ReminderDialog booking={dialog.booking} user={user} onClose={() => setDialog(null)} onSaved={updated} />}
            {dialog?.kind === "ticket" && <BookingTicketPopup booking={dialog.booking} user={user} hidePrices onClose={() => setDialog(null)} />}
        </Shell>
    );
}

function Shell({ children }) {
    return (
        <main className="min-h-dvh bg-black px-4 pb-24 pt-[calc(env(safe-area-inset-top)+4.5rem)] text-white sm:px-6 sm:pl-[148px] sm:pt-10 lg:pr-10">
            <div className="mx-auto w-full min-w-0 max-w-5xl">{children}</div>
        </main>
    );
}

function Total({ label, value, note, alert }) {
    return (
        <div className="min-w-0 bg-neutral-950 p-4 sm:p-5">
            <dt className="text-sm text-gray-400">{label}</dt>
            <dd className="mt-1 break-words text-2xl font-semibold tabular-nums sm:text-[28px]">{value}</dd>
            <dd className={`mt-0.5 text-xs ${alert ? "text-red-300" : "text-gray-500"}`}>{note}</dd>
        </div>
    );
}

/** The few bookings the partner has to do something about. Nothing to do: nothing shown. */
function Attention({ bookings, onPay, onTraveller, onReminder }) {
    const [all, setAll] = useState(false);
    const who = (b) => `${b.event_title}${b.traveller_name ? `, ${b.traveller_name}` : ""}`;
    const items = [
        ...bookings.filter((b) => b.balance_overdue && b.balance_due > 0).map((b) => [b, `${money(b.balance_due)} is late`, `was due ${day(b.balance_due_by)}`, "Pay", onPay]),
        ...bookings.filter((b) => b.payment_soon).map((b) => [b, `${money(b.balance_due)} to pay`, `by ${day(b.balance_due_by)}`, "Pay", onPay]),
        ...bookings.filter((b) => b.needs_traveller).map((b) => [b, "Add the participant", `trip on ${day(b.start_datetime)}`, "Add", onTraveller]),
        ...bookings.filter((b) => b.needs_reminder && !b.needs_traveller).map((b) => [b, "Send the pickup reminder", `pickup ${dayTime(b.pickup_datetime)}`, "Send", onReminder]),
    ];
    if (!items.length) return null;
    return (
        <section aria-labelledby="attention" className="mt-6 rounded-xl border border-amber-300/25 bg-amber-300/[0.04] px-4 py-1 sm:px-5">
            <h2 id="attention" className="pt-3 text-sm font-semibold text-amber-100">Needs attention ({items.length})</h2>
            <ul>
                {(all ? items : items.slice(0, 4)).map(([b, title, when, action, run]) => (
                    <li key={`${title}:${b.booking_id}`} className="flex items-center justify-between gap-3 border-b border-white/[0.07] py-3 last:border-0">
                        <p className="min-w-0 break-words text-sm leading-snug">
                            <span className="font-medium text-white">{title}</span>
                            <span className="block text-gray-400">{who(b)}, {when}</span>
                        </p>
                        <button type="button" onClick={() => run(b)} aria-label={`${action}: ${title}, ${who(b)}`} className={`${quietClass} shrink-0`}>{action}</button>
                    </li>
                ))}
            </ul>
            {items.length > 4 && <button type="button" onClick={() => setAll((v) => !v)} className="min-h-11 text-sm font-medium text-gray-300 underline-offset-4 hover:text-white hover:underline">{all ? "Show fewer" : `Show all ${items.length}`}</button>}
        </section>
    );
}
