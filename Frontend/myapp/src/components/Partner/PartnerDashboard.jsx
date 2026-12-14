import { useCallback, useEffect, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { FaBell, FaRupeeSign, FaUserPlus, FaWhatsapp } from "react-icons/fa";
import { loadDepartures, peekDepartures } from "../../api/departures.js";
import { getApiErrorMessage, getStatus } from "../../api/errors.js";
import { useAuth } from "../../context/AuthContext";
import { money, WHATSAPP_NUMBER } from "../../utils/bookingTicket.js";
import { rememberPartner } from "../../utils/partner.js";
import BookingTicketPopup from "../BookingTicket/BookingTicketPopup.jsx";
import { displayTitle } from "../Common/EventCard/eventCardData.js";
import PartnerBookings from "./PartnerBookings.jsx";
import { primaryClass, quietClass } from "./PartnerDialog.jsx";
import PartnerMessages from "./PartnerMessages.jsx";
import PartnerHero from "./PartnerHero.jsx";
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
    const [departures, setDepartures] = useState(() => peekDepartures() || []); // every trip date on the website

    useEffect(() => {
        let active = true;
        loadDepartures().then((list) => { if (active) setDepartures(list); }).catch(() => { /* the dashboard works without them */ });
        return () => { active = false; };
    }, []);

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
    const active = bookings.filter((b) => b.booking_status !== "CANCELLED");
    const tabs = [["bookings", "Bookings", bookings.length], ["offers", "Offers", offers.length], ["messages", "Messages", 0]];
    const tab = tabs.some(([id]) => id === params.get("tab")) ? params.get("tab") : active.length ? "bookings" : "offers";
    const show = (id) => setParams({ tab: id }, { replace: true });
    const openBooking = (b) => {
        show("bookings");
        setFilters({ ...ALL, search: `#${shortId(b.booking_id)}` });
        window.setTimeout(() => document.getElementById("partner-tabs")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
    };
    const ask = (b) => { setAbout(b.booking_id); show("messages"); };
    const open = (kind) => (booking) => setDialog({ kind, booking });

    return (
        <Shell hero={(
            <PartnerHero partner={partner} bookings={bookings} offers={offers} fallbackPhoto={departures.map((d) => d.image_webp || d.image).find(Boolean)}
                onSignOut={signOut} onTraveller={open("traveller")} onReminder={open("reminder")} onTicket={open("ticket")} onView={openBooking} />
        )}>
            {problem?.message && <p role="alert" className="mb-5 rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-200">{problem.message}</p>}

            {active.length > 0 ? <Money totals={totals} ahead={new Set(active.filter((b) => b.upcoming).map((b) => b.schedule_id)).size} /> : <Steps />}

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
                {tab === "offers" && <PartnerOffers offers={offers} departures={departures} />}
                {tab === "bookings" && (
                    <PartnerBookings bookings={bookings} user={user} filters={filters} onFilters={setFilters} onTraveller={open("traveller")} onReminder={open("reminder")}
                        onTicket={open("ticket")} onAsk={ask} onPaid={load} onOffers={() => show("offers")} />
                )}
                {tab === "messages" && <PartnerMessages user={user} bookings={bookings} about={about} onAbout={setAbout} onRead={read} onView={openBooking} />}
            </div>

            {dialog?.kind === "traveller" && <TravellerDialog booking={dialog.booking} user={user} onClose={() => setDialog(null)} onSaved={updated} />}
            {dialog?.kind === "reminder" && <ReminderDialog booking={dialog.booking} user={user} onClose={() => setDialog(null)} onSaved={updated} />}
            {dialog?.kind === "ticket" && <BookingTicketPopup booking={dialog.booking} user={user} hidePrices onClose={() => setDialog(null)} />}
        </Shell>
    );
}

function Shell({ hero, children }) {
    return (
        <main className="min-h-dvh bg-black pb-24 text-white">
            {hero}
            <div className={`px-4 sm:px-6 ${hero ? "pt-6 sm:pt-8" : "pt-[calc(env(safe-area-inset-top)+4.5rem)]"}`}>
                <div className="mx-auto w-full min-w-0 max-w-5xl">{children}</div>
            </div>
        </main>
    );
}

/** What is left to pay and how much is paid, then the totals. Cancelled bookings are not counted. */
function Money({ totals, ahead }) {
    const owing = totals.due > 0;
    const share = totals.amount > 0 ? Math.round(Math.min(1, Math.max(0, 1 - totals.due / totals.amount)) * 100) : 100;
    return (
        <section aria-label="Your account" className="grid gap-6 rounded-2xl border border-white/10 bg-neutral-950 p-5 sm:p-6 lg:grid-cols-2 lg:items-center lg:gap-10">
            <div className="min-w-0">
                <p className="text-sm text-gray-400">{owing ? "Still to pay" : "Paid"}</p>
                <p className="mt-1 break-words text-4xl font-semibold tabular-nums">{money(owing ? totals.due : totals.paid)}</p>
                <div aria-hidden="true" className="mt-4 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-emerald-400" style={{ width: `${share}%` }} /></div>
                <p className="mt-2 flex flex-wrap justify-between gap-x-4 text-sm text-gray-400">
                    <span>{owing ? `${money(totals.paid)} paid of ${money(totals.amount)}` : "Nothing left to pay"}</span>
                    {totals.overdue > 0 && <span className="font-medium text-red-300">{money(totals.overdue)} is late</span>}
                </p>
            </div>
            <dl className="grid grid-cols-3 gap-4 border-t border-white/10 pt-5 lg:border-l lg:border-t-0 lg:pl-10 lg:pt-0">
                <Total label="Bookings" value={totals.bookings} note={people(totals.people)} />
                <Total label="Trips ahead" value={ahead} note={ahead ? "to get ready for" : "none booked"} />
                <Total label="You saved" value={money(totals.saved)} note="partner prices" good={totals.saved > 0} />
            </dl>
        </section>
    );
}

function Total({ label, value, note, good }) {
    return (
        <div className="min-w-0">
            <dt className="text-sm text-gray-400">{label}</dt>
            <dd className={`mt-1 break-words text-xl font-semibold tabular-nums sm:text-2xl ${good ? "text-emerald-300" : ""}`}>{value}</dd>
            <dd className="mt-0.5 text-xs text-gray-400">{note}</dd>
        </div>
    );
}

/** Shown until the first booking, in place of totals that would all be zero. */
function Steps() {
    const steps = [
        ["Book a trip", "Choose a date and pickup. If you have a partner price, it is added by itself."],
        ["Add who is travelling", "Save the main person's name and phone."],
        ["Send the pickup details", "We write the WhatsApp message. You send it."],
    ];
    return (
        <section aria-labelledby="steps">
            <h2 id="steps" className="text-lg font-semibold">How it works</h2>
            <ol className="mt-3 grid gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-3">
                {steps.map(([title, text], i) => (
                    <li key={title} className="flex gap-4 bg-neutral-950 p-5 sm:block">
                        <span aria-hidden="true" className="font-bebas text-3xl leading-none text-amber-300">{i + 1}</span>
                        <div className="min-w-0 sm:mt-3">
                            <p className="font-semibold text-white">{title}</p>
                            <p className="mt-1 text-sm leading-relaxed text-gray-400">{text}</p>
                        </div>
                    </li>
                ))}
            </ol>
        </section>
    );
}

/** The few bookings the partner has to do something about. Nothing to do: nothing shown. */
function Attention({ bookings, onPay, onTraveller, onReminder }) {
    const [all, setAll] = useState(false);
    const who = (b) => `${displayTitle(b.event_title)}${b.traveller_name ? `, ${b.traveller_name}` : ""}`;
    const items = [
        ...bookings.filter((b) => b.balance_overdue && b.balance_due > 0).map((b) => [b, `${money(b.balance_due)} is late`, `was due ${day(b.balance_due_by)}`, "Pay", onPay, <FaRupeeSign />]),
        ...bookings.filter((b) => b.payment_soon).map((b) => [b, `${money(b.balance_due)} to pay`, `by ${day(b.balance_due_by)}`, "Pay", onPay, <FaRupeeSign />]),
        ...bookings.filter((b) => b.needs_traveller).map((b) => [b, "Add the participant", `trip on ${day(b.start_datetime)}`, "Add", onTraveller, <FaUserPlus />]),
        ...bookings.filter((b) => b.needs_reminder && !b.needs_traveller).map((b) => [b, "Send the pickup reminder", `pickup ${dayTime(b.pickup_datetime)}`, "Send", onReminder, <FaBell />]),
    ];
    if (!items.length) return null;
    return (
        <section aria-labelledby="attention" className="mt-5 rounded-2xl border border-amber-300/25 bg-amber-300/[0.04] px-4 py-1 sm:px-5">
            <h2 id="attention" className="pt-3 text-base font-semibold text-white">Needs attention ({items.length})</h2>
            <ul className="mt-3 lg:grid lg:grid-cols-2 lg:gap-x-10">
                {(all ? items : items.slice(0, 4)).map(([b, title, when, action, run, icon]) => (
                    <li key={`${title}:${b.booking_id}`} className="flex items-center justify-between gap-3 border-t border-white/[0.07] py-3">
                        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-300/10 text-sm text-amber-200">{icon}</span>
                        <p className="min-w-0 flex-1 break-words text-sm leading-snug">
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
