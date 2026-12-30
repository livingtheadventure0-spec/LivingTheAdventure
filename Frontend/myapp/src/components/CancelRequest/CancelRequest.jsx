import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { FaCheckCircle, FaClock, FaInfoCircle, FaTimes } from "react-icons/fa";
import { useAuth } from "../../context/AuthContext";
import { getApiErrorMessage } from "../../api/errors.js";
import { money } from "../../utils/bookingTicket.js";
import { fetchCancelQuote, fetchMyCancelRequests, sendCancelRequest, withdrawCancelRequest } from "./cancelApi.js";

/**
 * Profile → upcoming booking: "Cancel booking" sends a request to the team
 * (it doesn't cancel straight away), and shows where the request stands.
 */

const day = (value) => {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

function Note({ text }) {
    if (!text) return null;
    return (
        <p className="mt-2 rounded-lg border-l-2 border-white/30 bg-white/[0.04] px-3 py-2 text-xs leading-relaxed text-gray-300">
            <span className="font-semibold text-white">Note from our team: </span>{text}
        </p>
    );
}

export default function CancelRequest({ booking, cancellable }) {
    const { user } = useAuth();
    const [request, setRequest] = useState(undefined); // undefined = loading
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const cancelled = String(booking.booking_status).toUpperCase() === "CANCELLED";

    useEffect(() => {
        if (!user) return undefined;
        let active = true;
        fetchMyCancelRequests(user)
            .then((map) => { if (active) setRequest(map.get(booking.booking_id) || null); })
            .catch(() => { if (active) setRequest(null); });
        return () => { active = false; };
    }, [user, booking.booking_id]);

    if (!user || request === undefined) return null;

    const withdraw = async () => {
        setBusy(true);
        setError("");
        try {
            await withdrawCancelRequest(user, booking.booking_id);
            setRequest(null);
            fetchMyCancelRequests(user, true).catch(() => {});
        } catch (err) {
            setError(getApiErrorMessage(err, "Couldn't take back the request. Please try again."));
        } finally {
            setBusy(false);
        }
    };

    // Cancelled because the customer asked: say what happens with the money.
    if (cancelled) {
        if (request?.status !== "APPROVED") return null;
        const refund = Number(request.refund_amount || 0);
        return (
            <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-sm">
                <p className="flex items-start gap-2 font-medium text-white">
                    <FaCheckCircle className="mt-0.5 shrink-0 text-[13px] text-emerald-400" aria-hidden="true" />
                    Cancelled at your request
                </p>
                <p className="mt-1 pl-[21px] text-xs leading-relaxed text-gray-400">
                    {refund > 0
                        ? <>We've refunded <span className="font-semibold text-gray-200">{money(refund)}</span> to the way you paid. It usually shows in 5–7 working days.</>
                        : "Under our refund policy there was no refund for this booking."}
                </p>
                <div className="pl-[21px]"><Note text={request.team_note} /></div>
            </div>
        );
    }

    if (request?.status === "PENDING") {
        return (
            <div className="mt-4 rounded-xl border border-amber-300/25 bg-amber-300/[0.06] p-3.5" role="status">
                <p className="flex items-start gap-2 text-sm font-medium text-amber-100">
                    <FaClock className="mt-0.5 shrink-0 text-[13px] text-amber-300" aria-hidden="true" />
                    Cancel request sent on {day(request.created_at)}
                </p>
                <p className="mt-1 pl-[21px] text-xs leading-relaxed text-gray-400">
                    Your booking stays on until our team replies by email, usually within 1–2 working days.
                    {Number(request.policy_refund) > 0 && <> Refund under our policy: <span className="text-gray-200">{money(request.policy_refund)}</span>.</>}
                </p>
                <div className="mt-2.5 pl-[21px]">
                    <button type="button" onClick={withdraw} disabled={busy} className="text-xs font-semibold text-white underline-offset-4 hover:underline disabled:opacity-50">
                        {busy ? "Taking back…" : "Keep my booking (take back request)"}
                    </button>
                    {error && <p className="mt-1 text-xs text-red-300" role="alert">{error}</p>}
                </div>
            </div>
        );
    }

    if (!cancellable) return null;

    return (
        <>
            {request?.status === "DECLINED" && (
                <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                    <p className="flex items-start gap-2 text-sm font-medium text-white">
                        <FaInfoCircle className="mt-0.5 shrink-0 text-[13px] text-gray-400" aria-hidden="true" />
                        We couldn't cancel this booking ({day(request.handled_at)}). It's still on.
                    </p>
                    <div className="pl-[21px]"><Note text={request.team_note} /></div>
                </div>
            )}
            <div className="mt-3 flex justify-end">
                <button
                    type="button"
                    onClick={() => setOpen(true)}
                    className="rounded-full px-2 py-1 text-xs font-medium text-gray-500 underline-offset-4 transition-colors hover:text-red-300 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                >
                    {request?.status === "DECLINED" ? "Ask to cancel again" : "Cancel booking"}
                </button>
            </div>
            {open && (
                <CancelDialog
                    booking={booking}
                    user={user}
                    onClose={() => setOpen(false)}
                    onSent={(saved) => { setRequest(saved); setOpen(false); fetchMyCancelRequests(user, true).catch(() => {}); }}
                />
            )}
        </>
    );
}

function CancelDialog({ booking, user, onClose, onSent }) {
    const titleId = useId();
    const [quote, setQuote] = useState(null);
    const [loadError, setLoadError] = useState("");
    const [reason, setReason] = useState("");
    const [details, setDetails] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;
        fetchCancelQuote(user, booking.booking_id)
            .then((q) => { if (active) setQuote(q); })
            .catch((err) => { if (active) setLoadError(getApiErrorMessage(err, "Couldn't load your booking. Please try again.")); });
        return () => { active = false; };
    }, [user, booking.booking_id]);

    useEffect(() => {
        const onKey = (e) => { if (e.key === "Escape" && !saving) onClose(); };
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        window.addEventListener("keydown", onKey);
        return () => { document.body.style.overflow = overflow; window.removeEventListener("keydown", onKey); };
    }, [onClose, saving]);

    const submit = async () => {
        setSaving(true);
        setError("");
        try {
            const saved = await sendCancelRequest(user, { booking_id: booking.booking_id, reason, details: details.trim() || null });
            onSent(saved);
        } catch (err) {
            setError(getApiErrorMessage(err, "Couldn't send your request. Please try again."));
            setSaving(false);
        }
    };

    const days = quote?.days_before;
    const refund = Number(quote?.policy_refund || 0);

    return createPortal(
        <div
            className="ui-fade fixed inset-0 z-[100] flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-6"
            onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) onClose(); }}
        >
            <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-neutral-950 text-white sm:max-w-lg sm:rounded-3xl">
                <div className="flex items-start justify-between gap-4 border-b border-white/10 px-5 pb-4 pt-5 sm:px-6">
                    <div className="min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-red-300">Cancel booking</p>
                        <h2 id={titleId} className="mt-1 text-lg font-semibold leading-snug">{booking.event_title || "Your trip"}</h2>
                        <p className="mt-0.5 text-xs text-gray-500">{booking.number_of_people} {booking.number_of_people === 1 ? "traveller" : "travellers"} · Ref {String(booking.booking_id).slice(0, 8).toUpperCase()}</p>
                    </div>
                    <button type="button" onClick={onClose} disabled={saving} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/5 text-gray-300 hover:bg-white/10">
                        <FaTimes />
                    </button>
                </div>

                <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
                    {!quote && !loadError && <div className="h-24 animate-pulse rounded-2xl bg-white/5" aria-label="Loading" />}
                    {loadError && <p className="rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-300" role="alert">{loadError}</p>}

                    {quote && !quote.can_cancel && (
                        <p className="rounded-xl bg-white/[0.04] px-4 py-3 text-sm text-gray-300">{quote.blocked_reason}</p>
                    )}

                    {quote?.can_cancel && (
                        <>
                            <div className={`rounded-2xl border p-4 ${refund > 0 ? "border-emerald-400/20 bg-emerald-400/[0.05]" : "border-white/10 bg-white/[0.03]"}`}>
                                <p className="text-xs text-gray-400">
                                    Your trip is {days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`} · you paid {money(quote.amount_paid)}
                                </p>
                                {quote.own_rules ? (
                                    <p className="mt-1.5 text-sm leading-relaxed text-gray-200">
                                        This trip has its own cancellation rules, shown on its trip page. Our team will check them and tell you your refund.
                                    </p>
                                ) : refund > 0 ? (
                                    <>
                                        <p className="mt-1.5 text-2xl font-semibold tabular-nums text-white">{money(refund)}</p>
                                        <p className="text-sm text-gray-300">back to you ({quote.policy_percent}% under our refund policy)</p>
                                    </>
                                ) : (
                                    <p className="mt-1.5 text-sm leading-relaxed text-gray-200">
                                        There's no refund when a trip is less than 7 days away. You can still cancel, or message us about moving to another date.
                                    </p>
                                )}
                                <p className="mt-2 text-xs text-gray-500">
                                    {!quote.own_rules && "90% back 15+ days before · 50% back 7–14 days before · "}<Link to="/refund-policy" className="text-gray-300 underline underline-offset-2 hover:text-white">Refund policy</Link>
                                </p>
                            </div>

                            <fieldset>
                                <legend className="text-sm text-gray-300">Why are you cancelling?</legend>
                                <div className="mt-2 flex flex-wrap gap-2">
                                    {quote.reasons.map((r) => (
                                        <button
                                            key={r}
                                            type="button"
                                            role="radio"
                                            aria-checked={reason === r}
                                            onClick={() => setReason(r)}
                                            className={`rounded-full border px-3.5 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${reason === r ? "border-white bg-white text-black" : "border-white/15 text-gray-300 hover:border-white/40 hover:text-white"}`}
                                        >
                                            {r}
                                        </button>
                                    ))}
                                </div>
                            </fieldset>

                            <label className="block">
                                <span className="text-sm text-gray-300">Anything else we should know? <span className="text-gray-500">(optional)</span></span>
                                <textarea
                                    value={details}
                                    onChange={(e) => setDetails(e.target.value)}
                                    maxLength={1000}
                                    rows={3}
                                    placeholder="e.g. Could I move to a later date instead?"
                                    className="mt-2 w-full resize-y rounded-xl border border-white/15 bg-black px-4 py-3 text-base text-white outline-none placeholder:text-gray-600 focus:border-white/50"
                                />
                            </label>

                            <p className="text-xs leading-relaxed text-gray-500">
                                This sends a request to our team. Your booking stays on until we confirm by email, usually within 1–2 working days. Refunds go back to the way you paid.
                            </p>
                        </>
                    )}
                    {error && <p className="rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-300" role="alert">{error}</p>}
                </div>

                <div className="grid grid-cols-2 gap-2 border-t border-white/10 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4 sm:flex sm:justify-end sm:px-6 sm:pb-5">
                    <button type="button" onClick={onClose} disabled={saving} className="rounded-full border border-white/20 px-5 py-3 text-sm font-semibold text-white hover:bg-white/10">
                        Keep booking
                    </button>
                    <button
                        type="button"
                        onClick={submit}
                        disabled={!quote?.can_cancel || !reason || saving}
                        className="rounded-full bg-red-500 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-red-400 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                        {saving ? "Sending…" : "Send request"}
                    </button>
                </div>
            </div>
        </div>,
        document.body,
    );
}
