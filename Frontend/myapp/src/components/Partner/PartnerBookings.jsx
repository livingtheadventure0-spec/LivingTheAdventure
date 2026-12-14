import { useMemo, useState } from "react";
import { FaCommentDots, FaFileInvoice, FaPen, FaSearch, FaTicketAlt, FaUserPlus, FaWhatsapp } from "react-icons/fa";
import { downloadReceipt, hasReceipt } from "../../utils/bookingReceipt.js";
import { money } from "../../utils/bookingTicket.js";
import CancelRequest from "../CancelRequest/CancelRequest.jsx";
import BalancePanel from "../PartPayment/BalancePanel.jsx";
import { inputClass, primaryClass, quietClass } from "./PartnerDialog.jsx";
import { day, dayTime, shortId } from "./partnerApi.js";

const isCancelled = (b) => b.booking_status === "CANCELLED";
const FILTERS = [
    ["all", "All", () => true],
    ["upcoming", "Upcoming", (b) => b.upcoming],
    ["pending", "Payment pending", (b) => !isCancelled(b) && b.balance_due > 0],
    ["paid", "Paid", (b) => !isCancelled(b) && !(b.balance_due > 0)],
    ["completed", "Completed", (b) => b.completed],
    ["cancelled", "Cancelled", isCancelled],
];
const PAGE = 20;

export default function PartnerBookings({ bookings, user, filters, onFilters, onTraveller, onReminder, onTicket, onAsk, onPaid, onOffers }) {
    const [shown, setShown] = useState(PAGE);
    const { status, trip, date, search } = filters;
    const change = (next) => { setShown(PAGE); onFilters((old) => ({ ...old, ...next })); };

    const trips = useMemo(() => [...new Map(bookings.map((b) => [b.event_id, b.event_title]))].sort((a, b) => a[1].localeCompare(b[1])), [bookings]);
    const dates = useMemo(() => [...new Set(bookings.filter((b) => !trip || b.event_id === trip).map((b) => String(b.start_datetime || "").slice(0, 10)).filter(Boolean))].sort(), [bookings, trip]);

    const words = search.trim().toLowerCase();
    const digits = /^[\d\s+-]+$/.test(words) ? words.replace(/\D/g, "") : "";
    const found = bookings
        .filter((b) => !trip || b.event_id === trip)
        .filter((b) => !date || String(b.start_datetime || "").startsWith(date))
        .filter((b) => !words
            || [b.traveller_name, b.event_title, b.booking_id].some((x) => String(x || "").toLowerCase().includes(words.replace(/^#/, "")))
            || (digits.length >= 4 && String(b.traveller_phone || "").includes(digits)));
    const list = found.filter(FILTERS.find(([id]) => id === status)[2]);
    // Coming trips first, soonest on top; then the newest of the rest.
    const sorted = [...list].sort((a, b) => b.upcoming - a.upcoming
        || (a.upcoming ? 1 : -1) * String(a.start_datetime || "").localeCompare(String(b.start_datetime || "")));

    if (!bookings.length) {
        return (
            <div className="rounded-xl border border-dashed border-white/15 px-6 py-14 text-center">
                <p className="font-medium text-white">No bookings yet</p>
                <p className="mx-auto mt-1.5 max-w-sm text-sm text-gray-400">Your bookings, payments and participants show here after your first booking.</p>
                <button type="button" onClick={onOffers} className={`${primaryClass} mt-6`}>See my offers</button>
            </div>
        );
    }
    const selectClass = `${inputClass} min-w-0 sm:w-auto sm:min-w-44`;
    const showAll = () => change({ status: "all", trip: "", date: "", search: "" });
    return (
        <>
            <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap">
                <div className="relative col-span-2 min-w-0 sm:min-w-64 sm:flex-1">
                    <FaSearch className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-xs text-gray-500" aria-hidden="true" />
                    <input type="search" value={search} onChange={(e) => change({ search: e.target.value })} aria-label="Search bookings" placeholder="Participant, phone or booking number" className={`${inputClass} pl-10`} />
                </div>
                <select value={trip} onChange={(e) => change({ trip: e.target.value, date: "" })} aria-label="Trip" className={selectClass}>
                    <option value="">All trips</option>
                    {trips.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
                </select>
                <select value={date} onChange={(e) => change({ date: e.target.value })} aria-label="Trip date" className={selectClass}>
                    <option value="">All dates</option>
                    {dates.map((d) => <option key={d} value={d}>{day(d)}</option>)}
                </select>
            </div>
            <div role="group" aria-label="Show" className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden">
                {FILTERS.map(([id, label, test]) => (
                    <button key={id} type="button" aria-pressed={status === id} onClick={() => change({ status: id })}
                        className={`min-h-10 shrink-0 whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${status === id ? "border-white bg-white text-black" : "border-white/15 text-gray-300 hover:border-white/40 hover:text-white"}`}>
                        {label} {found.filter(test).length}
                    </button>
                ))}
            </div>

            {sorted.length > 0 && sorted.length < bookings.length && (
                <button type="button" onClick={showAll} className="mt-3 min-h-11 text-sm font-medium text-gray-300 underline underline-offset-4 hover:text-white">Show all {bookings.length} bookings</button>
            )}
            {sorted.length === 0 ? (
                <div className="mt-5 rounded-xl border border-dashed border-white/15 px-6 py-12 text-center">
                    <p className="text-sm text-gray-300">No bookings match.</p>
                    <button type="button" onClick={showAll} className={`${quietClass} mt-4`}>Show all bookings</button>
                </div>
            ) : (
                <ul className="mt-5 space-y-4">
                    {sorted.slice(0, shown).map((b) => (
                        <BookingCard key={b.booking_id} booking={b} user={user} onTraveller={onTraveller} onReminder={onReminder} onTicket={onTicket} onAsk={onAsk} onPaid={onPaid} />
                    ))}
                </ul>
            )}
            {sorted.length > shown && <button type="button" onClick={() => setShown((n) => n + PAGE)} className={`${quietClass} mt-4 w-full`}>Show more ({sorted.length - shown})</button>}
        </>
    );
}

function Status({ booking: b }) {
    const [text, look] = isCancelled(b) ? ["Cancelled", "bg-red-500/15 text-red-200"]
        : b.balance_overdue ? ["Payment late", "bg-red-500/15 text-red-200"]
            : b.balance_due > 0 ? ["Payment pending", "bg-amber-400/15 text-amber-100"]
                : ["Paid", "bg-emerald-500/15 text-emerald-200"];
    return <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${look}`}>{text}</span>;
}

function Info({ label, children }) {
    return (
        <div className="min-w-0">
            <dt className="text-xs text-gray-500">{label}</dt>
            <dd className="mt-0.5 break-words text-sm leading-snug text-gray-200">{children}</dd>
        </div>
    );
}

function BookingCard({ booking: b, user, onTraveller, onReminder, onTicket, onAsk, onPaid }) {
    const [receipt, setReceipt] = useState("idle"); // idle | busy | an error message
    const cancelled = isCancelled(b);

    const getReceipt = async () => {
        setReceipt("busy");
        try {
            await downloadReceipt(user, b.booking_id);
            setReceipt("idle");
        } catch (err) {
            setReceipt(err.message || "Couldn't get the receipt.");
        }
    };

    return (
        <li id={`booking-${b.booking_id}`} className="scroll-mt-6 rounded-xl border border-white/10 bg-neutral-950 p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <h3 className="break-words text-base font-semibold text-white sm:text-lg">{b.event_title}</h3>
                    <p className="mt-0.5 text-sm text-gray-400">{day(b.start_datetime)} · #{shortId(b.booking_id)}</p>
                </div>
                <Status booking={b} />
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
                <Info label="Participant">
                    {b.traveller_name ? <>{b.traveller_name}{b.traveller_phone && <a href={`tel:${b.traveller_phone}`} className="block text-gray-400 hover:text-white">{b.traveller_phone}</a>}</> : <span className="text-amber-200">Not added</span>}
                </Info>
                <Info label="People">{b.number_of_people}</Info>
                <div className="col-span-2">
                    <Info label="Pickup">
                        {[b.pickup_point, b.pickup_city].filter(Boolean).join(", ") || "To be confirmed"}
                        {b.pickup_datetime && <span className="block text-gray-400">{dayTime(b.pickup_datetime)}</span>}
                    </Info>
                </div>
            </dl>

            <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 border-t border-white/10 pt-3 text-sm tabular-nums">
                {[
                    ["Total", money(b.final_amount, b.currency)],
                    ["Paid", money(b.amount_paid, b.currency)],
                    ...(Number(b.refunded_amount) > 0 ? [["Refunded", money(b.refunded_amount, b.currency)]] : []),
                    ...(!cancelled && b.balance_due > 0 ? [["Pending", money(b.balance_due, b.currency)]] : []),
                    ...(b.saved > 0 ? [["You saved", money(b.saved, b.currency)]] : []),
                ].map(([label, value]) => (
                    <div key={label} className="flex gap-1.5"><dt className="text-gray-500">{label}</dt><dd className="font-semibold text-white">{value}</dd></div>
                ))}
            </dl>

            {!cancelled && b.mine && <BalancePanel booking={b} onPaid={onPaid} />}
            {!cancelled && !b.mine && b.balance_due > 0 && <p className="mt-3 text-sm text-amber-100">This was booked from another account, so it can&apos;t be paid here. Send us a message.</p>}

            <div className="mt-4 flex flex-wrap gap-2">
                {b.upcoming && (b.traveller_name && b.traveller_phone ? (
                    <button type="button" onClick={() => onReminder(b)} className={b.needs_reminder ? primaryClass : quietClass}>
                        <FaWhatsapp className="text-base" aria-hidden="true" /> {b.reminded_at ? "Send reminder again" : "Send pickup reminder"}
                    </button>
                ) : (
                    <button type="button" onClick={() => onTraveller(b)} className={primaryClass}><FaUserPlus aria-hidden="true" /> Add participant</button>
                ))}
                {b.upcoming && b.traveller_name && <button type="button" onClick={() => onTraveller(b)} className={quietClass}><FaPen className="text-xs" aria-hidden="true" /> Edit participant</button>}
                {!cancelled && <button type="button" onClick={() => onTicket(b)} className={quietClass}><FaTicketAlt aria-hidden="true" /> Ticket</button>}
                {b.mine && hasReceipt(b) && <button type="button" onClick={getReceipt} disabled={receipt === "busy"} className={quietClass}><FaFileInvoice aria-hidden="true" /> {receipt === "busy" ? "Preparing…" : "Receipt"}</button>}
                <button type="button" onClick={() => onAsk(b)} className={quietClass}><FaCommentDots aria-hidden="true" /> Message us</button>
            </div>
            {receipt !== "idle" && receipt !== "busy" && <p role="alert" className="mt-2 text-sm text-red-300">{receipt}</p>}
            {b.upcoming && b.reminded_at && <p className="mt-3 text-xs text-gray-400">WhatsApp reminder opened on {dayTime(b.reminded_at)}</p>}
            {b.mine && (b.upcoming || cancelled) && <CancelRequest booking={b} cancellable={b.upcoming} />}
        </li>
    );
}
