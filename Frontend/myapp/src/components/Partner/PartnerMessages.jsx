import { useCallback, useEffect, useRef, useState } from "react";
import { FaBell } from "react-icons/fa";
import { getApiErrorMessage } from "../../api/errors.js";
import { enablePush, pushState } from "../../utils/push.js";
import { displayTitle } from "../Common/EventCard/eventCardData.js";
import { inputClass, primaryClass, quietClass } from "./PartnerDialog.jsx";
import { day, dayTime, fetchMessages, sendMessage, shortId } from "./partnerApi.js";

const REFRESH_MS = 20_000;
const STARTERS = ["Can I get a partner price for a trip?", "Are seats left for a date?", "I have a question about a booking."];

/** Chat with the team. Looks for replies every 20 seconds while the page is on screen. */
export default function PartnerMessages({ user, bookings, about, onAbout, onRead }) {
    const [messages, setMessages] = useState(null);
    const [text, setText] = useState("");
    const [sending, setSending] = useState(false);
    const [error, setError] = useState("");
    const [push, setPush] = useState(pushState);
    const list = useRef(null);
    const box = useRef(null);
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
                            {STARTERS.map((q) => <button key={q} type="button" onClick={() => { setText(q); box.current?.focus(); }} className={quietClass}>{q}</button>)}
                        </div>
                    )
                        : messages.map((m) => (
                            <div key={m.id} className={`max-w-[85%] ${m.from_partner ? "self-end" : "self-start"}`}>
                                <div className={`whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed ${m.from_partner ? "bg-white text-black" : "bg-white/10 text-white"}`}>
                                    {m.booking && <p className={`mb-1 text-xs font-semibold ${m.from_partner ? "text-neutral-600" : "text-gray-300"}`}>About booking #{shortId(m.booking.booking_id)}, {displayTitle(m.booking.event_title)}</p>}
                                    {m.body}
                                </div>
                                <p className={`mt-1 px-1 text-xs text-gray-500 ${m.from_partner ? "text-right" : ""}`}>{m.from_partner ? "" : "Living The Adventure · "}{dayTime(m.created_at)}</p>
                            </div>
                        ))}
            </div>
            <form onSubmit={send} className="space-y-2.5 border-t border-white/10 p-4">
                {bookings.length > 0 && (
                    <select value={about} onChange={(e) => onAbout(e.target.value)} aria-label="About a booking" className={inputClass}>
                        <option value="">General question</option>
                        {bookings.map((b) => <option key={b.booking_id} value={b.booking_id}>#{shortId(b.booking_id)}, {displayTitle(b.event_title)}, {day(b.start_datetime, { weekday: undefined, year: undefined })}{b.traveller_name ? `, ${b.traveller_name}` : ""}</option>)}
                    </select>
                )}
                <div className="flex items-end gap-2">
                    <textarea ref={box} value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={2000} aria-label="Your message" placeholder="Write a message" className={`${inputClass} min-w-0 resize-none`} />
                    <button type="submit" disabled={sending || !text.trim()} className={`${primaryClass} shrink-0`}>{sending ? "Sending…" : "Send"}</button>
                </div>
                {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
            </form>
        </section>
    );
}
