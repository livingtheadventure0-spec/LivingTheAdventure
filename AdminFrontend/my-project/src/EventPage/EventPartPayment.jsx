import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Wallet } from "lucide-react";
import API from "../api";

/**
 * Part payment for one event: follow the website switch (Part payments page),
 * or turn it on / off just for this event, with its own advance and due days.
 */

const MODES = [
    { key: "default", label: "Same as website", hint: "Follows the main switch on the Part payments page" },
    { key: "on", label: "On for this event", hint: "Customers can pay part now, rest later" },
    { key: "off", label: "Off for this event", hint: "Customers pay in full (a travel partner can have their own on their coupon)" },
];

const inputClass =
    "w-full rounded-xl border border-[#E3E8F0] bg-white px-3 py-2.5 text-sm text-[#0F172A] outline-none transition-colors focus:border-[#1E4FB4] placeholder:text-[#5B6475]";

const rupees = (n) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;
const errorText = (err, fallback) => {
    const d = err?.response?.data?.detail;
    if (typeof d === "string") return d;
    if (Array.isArray(d) && d[0]?.msg) return d[0].msg.replace(/^Value error, /, "");
    return fallback;
};

export default function EventPartPayment({ eventId }) {
    const [data, setData] = useState(null);
    const [mode, setMode] = useState("default");
    const [advance, setAdvance] = useState("");
    const [days, setDays] = useState("");
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState(null);
    const [loadError, setLoadError] = useState("");

    const apply = (next) => {
        setData(next);
        setMode(next.override.mode);
        setAdvance(next.override.advance_per_person ? String(next.override.advance_per_person) : "");
        setDays(next.override.due_days_before ? String(next.override.due_days_before) : "");
    };

    useEffect(() => {
        if (!eventId) return undefined;
        let cancelled = false;
        API.get(`/part-payment/event/${eventId}`)
            .then(({ data: d }) => { if (!cancelled) apply(d); })
            .catch((err) => { if (!cancelled) setLoadError(errorText(err, "Couldn't load the part payment setting.")); });
        return () => { cancelled = true; };
    }, [eventId]);

    if (loadError) {
        return (
            <div className="mb-5 rounded-xl border border-[#E3E8F0] bg-white p-6 text-sm text-[#5B6475]">{loadError}</div>
        );
    }
    if (!data) {
        return <div className="mb-5 h-40 animate-pulse rounded-xl bg-[#EEF2F6]" />;
    }

    const site = data.site;
    const saved = data.override;
    const changed =
        mode !== saved.mode ||
        (Number(advance) || null) !== (saved.advance_per_person || null) ||
        (Number(days) || null) !== (saved.due_days_before || null);
    const willBeOn = mode === "on" || (mode === "default" && site.enabled);
    const advanceNow = Number(advance) || site.advance_per_person;
    const daysNow = Number(days) || site.due_days_before;

    const save = async () => {
        if (advance && Number(advance) < 100) return setNote({ ok: false, text: "The advance must be at least ₹100 per person." });
        if (days && !(Number(days) >= 1 && Number(days) <= 60)) return setNote({ ok: false, text: "Pick between 1 and 60 days before the trip." });
        setBusy(true);
        setNote(null);
        try {
            const { data: d } = await API.put(`/part-payment/event/${eventId}`, {
                mode,
                advance_per_person: Number(advance) || null,
                due_days_before: Number(days) || null,
            });
            apply(d);
            setNote({ ok: true, text: d.effective.enabled ? "Saved. Customers can pay part now for this event." : "Saved. Everyone pays in full for this event." });
        } catch (err) {
            setNote({ ok: false, text: errorText(err, "Couldn't save. Please try again.") });
        } finally {
            setBusy(false);
        }
    };

    return (
        <section className="mb-5 rounded-2xl border border-[#E3E8F0] bg-white p-4 sm:p-5" aria-labelledby="event-pp-title">
            <div className="mb-5 flex items-start gap-3">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${data.effective.enabled ? "bg-[#1E4FB4]/10 text-[#1E4FB4]" : "bg-[#5B6475]/10 text-[#5B6475]"}`}>
                    <Wallet size={19} />
                </span>
                <div className="min-w-0">
                    <h2 id="event-pp-title" className="text-lg font-semibold tracking-tight text-[#0F172A]">Part payment</h2>
                    <p className="mt-0.5 text-sm text-[#5B6475]">
                        Now: {data.effective.enabled
                            ? `on, ${rupees(data.effective.advance_per_person)} per person at booking, rest ${data.effective.due_days_before} days before the trip`
                            : "off, everyone pays in full"}
                        {saved.mode === "default" && " (same as website)"}
                    </p>
                </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Part payment for this event">
                {MODES.map((m) => {
                    const on = mode === m.key;
                    return (
                        <button
                            key={m.key}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            onClick={() => { setMode(m.key); setNote(null); }}
                            className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition ${on ? "border-[#1E4FB4] bg-[#EAF0FB]" : "border-[#E3E8F0] bg-white hover:border-[#1E4FB4]/40"}`}
                        >
                            <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${on ? "border-[#0F3D91]" : "border-[#CBD5E1]"}`}>
                                {on && <span className="h-2 w-2 rounded-full bg-[#0F3D91]" />}
                            </span>
                            <span>
                                <span className="block text-sm font-medium text-[#0F172A]">{m.label}</span>
                                <span className="block text-xs text-[#5B6475]">
                                    {m.key === "default" ? `${m.hint} (now ${site.enabled ? "on" : "off"})` : m.hint}
                                </span>
                            </span>
                        </button>
                    );
                })}
            </div>

            {mode !== "off" && (
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                        <label htmlFor="event-pp-advance" className="mb-1.5 block text-sm font-medium text-[#0F172A]">Advance per person (₹)</label>
                        <input
                            id="event-pp-advance"
                            type="number"
                            inputMode="numeric"
                            min={100}
                            step={100}
                            value={advance}
                            placeholder={`${site.advance_per_person} (website)`}
                            onChange={(e) => { setAdvance(e.target.value); setNote(null); }}
                            className={inputClass}
                        />
                    </div>
                    <div>
                        <label htmlFor="event-pp-days" className="mb-1.5 block text-sm font-medium text-[#0F172A]">Rest due (days before trip)</label>
                        <input
                            id="event-pp-days"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={60}
                            value={days}
                            placeholder={`${site.due_days_before} (website)`}
                            onChange={(e) => { setDays(e.target.value); setNote(null); }}
                            className={inputClass}
                        />
                    </div>
                    <p className="text-xs leading-5 text-[#5B6475] sm:col-span-2">
                        Leave empty to use the website amounts.
                        {willBeOn && ` Example: 2 people pay ${rupees(advanceNow * 2)} when they book, and the rest by ${daysNow} days before the trip.`}
                    </p>
                </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                    type="button"
                    onClick={save}
                    disabled={busy || !changed}
                    className="rounded-xl bg-[#0F3D91] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1E4FB4] disabled:cursor-not-allowed disabled:bg-[#0F3D91]/40"
                >
                    {busy ? "Saving…" : "Save"}
                </button>
                <Link to="/admin/part-payments" className="text-sm text-[#1E4FB4] hover:underline">Website switch and money due</Link>
                {note?.text && (
                    <p role="status" className={`text-sm font-medium ${note.ok ? "text-[#15803D]" : "text-[#B42318]"}`}>{note.text}</p>
                )}
            </div>
        </section>
    );
}
