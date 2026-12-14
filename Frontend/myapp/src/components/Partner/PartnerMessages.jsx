import { useCallback, useEffect, useRef, useState } from "react";
import { FaBell, FaTicketAlt } from "react-icons/fa";
import { getApiErrorMessage } from "../../api/errors.js";
import { enablePush, pushState } from "../../utils/push.js";
import { displayTitle } from "../Common/EventCard/eventCardData.js";
import { inputClass, primaryClass, quietClass } from "./PartnerDialog.jsx";
import BookingPicker, { BookingLine } from "./BookingPicker.jsx";
import { dayTime, fetchMessages, sendMessage, shortId } from "./partnerApi.js";

const REFRESH_MS = 20_000;
const STARTERS = ["Can I get a partner price for a trip?", "Are seats left for a date?"];

/** Ready questions for the chosen booking. */
const questions = (b) => (b.booking_status === "CANCELLED" ? ["I have a question about the refund.", "Can I book this trip again?"]
    : [
        ...(b.balance_due > 0 ? ["I have a question about the payment."] : []),
        ...(b.upcoming ? ["Can I change the pickup point?", "Can I add more people?", "Can I change the date?"] : ["I have a question about this trip."]),
    ]);

/** Chat with the team. Looks for replies every 20 seconds while the page is on screen. */
export default function PartnerMessages({ user, bookings, about, onAbout, onRead, onView }) {
    const [messages, setMessages] = useState(null);
    const [text, setText] = useState("");
    const [sending, setSending] = useState(false);
    const [error, setError] = useState("");
    const [push, setPush] = useState(pushState);
    const [picking, setPicking] = useState(false);
    const list = useRef(null);
    const box = useRef(null);
    const booking = bookings.find((b) => b.booking_id === about);
    const newest = messages?.at(-1)?.id;

    const load = useCallback(() => fetchMessages(user)
        .then((data) => {
            // A slow answer must not hide a message sent in the meantime.
            setMessages((old) => (old?.length && old.at(-1).id > (data.messages.at(-1)?.id || 0) ? old : data.messages));
            setError("");
            onRead();
        })
        .catch((err) => setError(getApiErrorMessage(err, "Couldn't load the messages."))), [user, onRead]);

    useEffect(() => {
        const tick = () => { if (!document.hidden) load(); };
        load();
        const timer = window.setInterval(tick, REFRESH_MS);
        document.addEventListener("visibilitychange", tick);
        return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
    }, [load]);
    useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight; }, [newest]);

    useEffect(() => { if (about) box.current?.focus(); }, [about]); // chosen here, or with "Message us" on a booking

    // With only one booking there is nothing to choose from.
    const choose = () => (bookings.length === 1 ? onAbout(bookings[0].booking_id) : setPicking(true));
    const write = (question) => { setText(question); box.current?.focus(); };
    const send = async (e) => {
        e?.preventDefault();
        if (!text.trim() || sending) return;
        setSending(true);
        setError("");
        try {
            const data = await sendMessage(user, { body: text, booking_id: about || null });
            setMessages(data.messages);
            setText("");
            onAbout("");
        } catch (err) {
            setError(getApiErrorMessage(err, "Couldn't send. Please try again."));
        } finally {
            setSending(false);
        }
    };
    const allow = async () => {
        try { setPush(await enablePush(user)); } catch { setError("Couldn't switch on notifications. Please try again later."); }
    };

    return (
        <section aria-label="Messages with Living The Adventure" className="overflow-hidden rounded-2xl border border-white/10 bg-neutral-950">
            {push === "ask" && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3 text-sm text-gray-300">
                    Get our replies on this phone.
                    <button type="button" onClick={allow} className={quietClass}><FaBell aria-hidden="true" /> Allow notifications</button>
                </div>
            )}
            <div ref={list} role="log" aria-live="polite" aria-label="Messages" tabIndex={0} className="flex h-[min(52dvh,480px)] min-h-64 flex-col gap-3 overflow-y-auto p-4 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/40">
                {!messages ? !error && <p className="text-sm text-gray-400">Loading…</p>
                    : messages.length === 0 ? (
                        <div className="m-auto flex max-w-sm flex-col items-center gap-2 text-center">
                            <p className="font-semibold text-white">Ask our team anything</p>
                            <p className="mb-2 text-sm text-gray-400">Choose a question to start, or write your own. We reply here.</p>
                            {STARTERS.map((q) => <button key={q} type="button" onClick={() => write(q)} className={quietClass}>{q}</button>)}
                            {bookings.length > 0 && <button type="button" onClick={choose} className={quietClass}><FaTicketAlt aria-hidden="true" /> Ask about a booking</button>}
                        </div>
                    )
                        : messages.map((m) => (
                            <div key={m.id} className={`max-w-[85%] ${m.from_partner ? "self-end" : "self-start"}`}>
                                <div className={`whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed ${m.from_partner ? "bg-white text-black" : "bg-white/10 text-white"}`}>
                                    {m.booking && <AboutBooking message={m} booking={bookings.find((b) => b.booking_id === m.booking.booking_id)} onView={onView} />}
                                    {m.body}
                                </div>
                                <p className={`mt-1 px-1 text-xs text-gray-500 ${m.from_partner ? "text-right" : ""}`}>{m.from_partner ? "" : "Living The Adventure · "}{dayTime(m.created_at)}</p>
                            </div>
                        ))}
            </div>
            <form onSubmit={send} className="space-y-2.5 border-t border-white/10 p-4">
                {bookings.length > 0 && (
                    <div role="group" aria-label="What is your message about?" className="flex flex-wrap items-center gap-2">
                        <span aria-hidden="true" className="mr-1 w-full text-sm text-gray-400 sm:w-auto">What is it about?</span>
                        <Choice on={!booking} onClick={() => onAbout("")}>General question</Choice>
                        <Choice on={Boolean(booking)} onClick={choose}><FaTicketAlt aria-hidden="true" /> A booking</Choice>
                    </div>
                )}
                {booking && (
                    <>
                        <div className="flex items-center gap-3 rounded-xl border border-amber-300/40 bg-amber-300/[0.05] p-2.5">
                            <BookingLine booking={booking} />
                            {bookings.length > 1 && <button type="button" onClick={choose} className={`${quietClass} shrink-0 max-sm:hidden`}>Change</button>}
                        </div>
                        {!text && (
                            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden">
                                {questions(booking).map((q) => <button key={q} type="button" onClick={() => write(q)} className={`${quietClass} shrink-0 whitespace-nowrap`}>{q}</button>)}
                            </div>
                        )}
                    </>
                )}
                <div className="flex items-end gap-2">
                    <textarea ref={box} value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={2000} aria-label="Your message" placeholder={booking ? "Write about this booking" : "Write a message"} className={`${inputClass} min-w-0 resize-none`} />
                    <button type="submit" disabled={sending || !text.trim()} className={`${primaryClass} shrink-0`}>{sending ? "Sending…" : "Send"}</button>
                </div>
                {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
            </form>
            {picking && <BookingPicker bookings={bookings} chosen={about} onClose={() => setPicking(false)} onPick={(id) => { onAbout(id); setPicking(false); }} />}
        </section>
    );
}

function Choice({ on, onClick, children }) {
    return (
        <button type="button" aria-pressed={on} onClick={onClick}
            className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${on ? "border-white bg-white text-black" : "border-white/15 text-gray-300 hover:border-white/40 hover:text-white"}`}>
            {children}
        </button>
    );
}

/** On top of a message: the booking it is about. Tap it to open that booking. */
function AboutBooking({ message: m, booking, onView }) {
    const look = `mb-1 block text-left text-xs font-semibold ${m.from_partner ? "text-neutral-600" : "text-gray-300"}`;
    const text = `About booking #${shortId(m.booking.booking_id)}, ${displayTitle(m.booking.event_title)}`;
    return booking
        ? <button type="button" onClick={() => onView(booking)} className={`${look} py-1 underline underline-offset-2 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current`}>{text}</button>
        : <p className={look}>{text}</p>;
}
