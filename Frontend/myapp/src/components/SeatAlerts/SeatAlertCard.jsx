import { useEffect, useState } from "react";
import { FaBell, FaCheckCircle, FaEnvelope, FaMinus, FaPlus } from "react-icons/fa";
import { getApiErrorMessage } from "../../api/errors.js";
import { addressWithDate } from "../../utils/bookingDraft.js";
import { fetchMyAlerts, joinWaitlist, leaveWaitlist } from "./seatAlertsApi.js";

/**
 * Shown instead of the booking form when a trip date is full:
 * "Notify me" puts the customer on the waitlist, and they get one email
 * as soon as the team opens seats again.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const people = (n) => `${n} ${n === 1 ? "person" : "people"}`;

export default function SeatAlertCard({ schedule, user, defaultEmail = "", otherDates = false, navigate }) {
    const scheduleId = schedule?.schedule_id;
    const [alert, setAlert] = useState(undefined); // undefined = loading, null = not waiting
    const [editing, setEditing] = useState(false);
    const [count, setCount] = useState(1);
    const [email, setEmail] = useState(defaultEmail);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => { setEmail((typed) => typed || defaultEmail); }, [defaultEmail]);

    useEffect(() => {
        setError("");
        setEditing(false);
        if (!user || !scheduleId) { setAlert(null); return undefined; }
        let active = true;
        setAlert(undefined);
        fetchMyAlerts(user)
            .then((map) => {
                if (!active) return;
                const mine = map.get(scheduleId) || null;
                setAlert(mine);
                if (mine) { setCount(mine.people || 1); setEmail(mine.email || defaultEmail); }
            })
            .catch(() => { if (active) setAlert(null); });
        return () => { active = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user, scheduleId]);

    const join = async () => {
        const cleaned = email.trim().toLowerCase();
        if (!EMAIL_RE.test(cleaned)) { setError("Please enter a valid email address."); return; }
        setBusy(true);
        setError("");
        try {
            const saved = await joinWaitlist(user, { schedule_id: scheduleId, people: count, email: cleaned });
            setAlert(saved);
            setEditing(false);
            fetchMyAlerts(user, true).catch(() => {});
        } catch (err) {
            setError(getApiErrorMessage(err, "Couldn't save your alert. Please try again."));
        } finally {
            setBusy(false);
        }
    };

    const stop = async () => {
        setBusy(true);
        setError("");
        try {
            await leaveWaitlist(user, scheduleId);
            setAlert(null);
            fetchMyAlerts(user, true).catch(() => {});
        } catch (err) {
            setError(getApiErrorMessage(err, "Couldn't stop the alert. Please try again."));
        } finally {
            setBusy(false);
        }
    };

    const waiting = alert && !alert.notified_at && !editing;

    return (
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-neutral-900/70">
            <div className="flex items-start gap-4 p-5 sm:p-6">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-amber-300/10 text-amber-300" aria-hidden="true">
                    <FaBell />
                </span>
                <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-300">Fully booked</p>
                    <h3 className="mt-1 text-lg font-semibold text-white sm:text-xl">This date is full</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-gray-400">
                        Seats sometimes open up when plans change. Tap <span className="text-gray-200">Notify me</span> and we'll email you once if one does.
                        {otherDates && " Or choose another date above."}
                    </p>
                </div>
            </div>

            <div className="border-t border-white/10 p-5 sm:p-6">
                {alert === undefined && (
                    <div className="h-12 animate-pulse rounded-xl bg-white/5" aria-label="Loading" />
                )}

                {alert !== undefined && !user && (
                    <button
                        type="button"
                        onClick={() => navigate("/auth", { state: { from: addressWithDate(scheduleId) } })}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-semibold text-black transition-colors hover:bg-amber-300 sm:w-auto"
                    >
                        <FaBell className="text-xs" /> Log in to get notified
                    </button>
                )}

                {user && waiting && (
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-3" role="status">
                            <FaCheckCircle className="mt-0.5 shrink-0 text-emerald-400" aria-hidden="true" />
                            <div className="min-w-0">
                                <p className="font-semibold text-white">You're on the list</p>
                                <p className="mt-0.5 break-words text-sm text-gray-400">
                                    We'll email <span className="text-gray-200">{alert.email}</span> if seats open for {people(alert.people || 1)}.
                                </p>
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
                            <button type="button" onClick={() => setEditing(true)} disabled={busy} className="rounded-full border border-white/20 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/10 disabled:opacity-50">
                                Change
                            </button>
                            <button type="button" onClick={stop} disabled={busy} className="rounded-full border border-white/20 px-4 py-2.5 text-sm font-semibold text-gray-300 hover:bg-white/10 hover:text-white disabled:opacity-50">
                                {busy ? "Stopping…" : "Stop alerts"}
                            </button>
                        </div>
                    </div>
                )}

                {user && alert !== undefined && !waiting && (
                    <div className="space-y-4">
                        {alert?.notified_at && !editing && (
                            <p className="rounded-xl bg-white/[0.04] px-4 py-3 text-sm text-gray-300">
                                We emailed you when seats opened, but they've been booked again. Tap Notify me to wait for the next one.
                            </p>
                        )}
                        <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-end">
                            <div>
                                <p className="text-sm font-medium text-white">Seats you need</p>
                                <div className="mt-2 inline-flex items-center gap-1 rounded-full border border-white/15 bg-black p-1">
                                    <button type="button" aria-label="Fewer seats" onClick={() => setCount((n) => Math.max(1, n - 1))} disabled={count <= 1} className="flex h-9 w-9 items-center justify-center rounded-full text-xs text-white hover:bg-white/10 disabled:opacity-30">
                                        <FaMinus />
                                    </button>
                                    <span className="w-8 text-center font-semibold tabular-nums text-white" aria-live="polite">{count}</span>
                                    <button type="button" aria-label="More seats" onClick={() => setCount((n) => Math.min(20, n + 1))} disabled={count >= 20} className="flex h-9 w-9 items-center justify-center rounded-full text-xs text-white hover:bg-white/10 disabled:opacity-30">
                                        <FaPlus />
                                    </button>
                                </div>
                            </div>
                            <label className="block min-w-0">
                                <span className="text-sm font-medium text-white">Email us at</span>
                                <span className="relative mt-2 block">
                                    <FaEnvelope className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-xs text-gray-500" aria-hidden="true" />
                                    <input
                                        type="email"
                                        inputMode="email"
                                        autoComplete="email"
                                        value={email}
                                        onChange={(e) => { setEmail(e.target.value); setError(""); }}
                                        placeholder="you@example.com"
                                        className="w-full rounded-full border border-white/15 bg-black py-3 pl-10 pr-4 text-base text-white outline-none placeholder:text-gray-600 focus:border-white/50 sm:text-sm"
                                    />
                                </span>
                            </label>
                        </div>
                        {error && <p className="text-sm text-red-300" role="alert">{error}</p>}
                        <div className="flex flex-col gap-2 sm:flex-row">
                            <button
                                type="button"
                                onClick={join}
                                disabled={busy}
                                className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-semibold text-black transition-colors hover:bg-amber-300 disabled:opacity-50"
                            >
                                <FaBell className="text-xs" /> {busy ? "Saving…" : editing ? "Save changes" : "Notify me"}
                            </button>
                            {editing && (
                                <button type="button" onClick={() => { setEditing(false); setError(""); }} className="rounded-full px-5 py-3 text-sm font-semibold text-gray-300 hover:text-white">
                                    Cancel
                                </button>
                            )}
                        </div>
                    </div>
                )}

                {user && waiting && error && <p className="mt-3 text-sm text-red-300" role="alert">{error}</p>}
            </div>
        </div>
    );
}
