import { useEffect, useState } from "react";
import { AlertTriangle, BellRing, Check, ChevronRight, Eye, Mail, MessageCircle, Moon } from "lucide-react";
import API from "../api";
import { Dialog } from "../components/AdminDialog";
import { errorText } from "../components/adminUi";
import { fmtDayTime, parseDate, tripDates } from "./tripText";

/**
 * Trip reminders.
 * - RemindersDue: departures in the next 7 days and how many travellers have
 *   been told (WhatsApp ticked as sent, or emailed). Shown on the Trip calendar.
 * - EmailReminderBar: on a trip's People tab, email the pre-departure details
 *   to everyone going (each person once), with a preview first.
 * Backend: GET /trip-reminders, GET /trip-reminders/{id}/preview, POST /trip-reminders/{id}/email
 */

function whenText(value, now) {
    const d = parseDate(value);
    if (!d) return "";
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day(d) - day(new Date(now))) / 86400000);
    if (diff <= 0) return "Today";
    if (diff === 1) return "Tomorrow";
    return `In ${diff} days`;
}

export function RemindersDue({ refreshKey, onOpen }) {
    const [items, setItems] = useState(null);
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        let active = true;
        API.get("/trip-reminders", { params: { days: 7 } })
            .then(({ data }) => {
                if (!active) return;
                setItems((data.departures || []).filter((d) => d.bookings > 0));
                setNow(Date.now());
            })
            .catch(() => { if (active) setItems([]); }); // not on the server yet: show nothing
        return () => { active = false; };
    }, [refreshKey]);

    if (!items || items.length === 0) return null;
    const pending = items.filter((d) => d.reached < d.bookings).length;

    return (
        <section className="mb-6 overflow-hidden rounded-2xl border border-[#E3E8F0] bg-white">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[#E3E8F0] px-4 py-3 sm:px-5">
                <BellRing size={17} className="text-[#0F3D91]" />
                <h2 className="text-sm font-semibold text-[#0F172A]">Reminders · next 7 days</h2>
                <span className={`text-xs ${pending ? "font-medium text-[#B45309]" : "text-[#15803D]"}`}>
                    {pending ? `${pending} ${pending === 1 ? "trip needs" : "trips need"} reminders` : "Everyone has been told"}
                </span>
            </div>
            <ul className="divide-y divide-[#EBEFF5]">
                {items.map((d) => {
                    const done = d.reached >= d.bookings;
                    const pct = d.bookings ? Math.round((d.reached / d.bookings) * 100) : 0;
                    const night = parseDate(d.first_pickup_datetime) && parseDate(d.start_datetime)
                        && parseDate(d.first_pickup_datetime).toDateString() !== parseDate(d.start_datetime).toDateString();
                    return (
                        <li key={d.schedule_id}>
                            <button type="button" onClick={() => onOpen(d.schedule_id)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-left hover:bg-[#F8FAFD] sm:flex-nowrap sm:px-5">
                                <div className={`w-[4.5rem] shrink-0 rounded-lg px-1 py-1 text-center text-[11px] font-semibold ${done ? "bg-[#E9F6EF] text-[#15803D]" : "bg-[#FEF4E6] text-[#B45309]"}`}>
                                    {whenText(d.begins_at, now)}
                                </div>
                                <div className="min-w-0 flex-1 basis-[12rem]">
                                    <p className="truncate text-sm font-semibold text-[#0F172A]">{d.event_title}</p>
                                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#5B6475]">
                                        <span>{tripDates(d)}</span>
                                        {night && <span className="inline-flex items-center gap-1 text-[#B45309]"><Moon size={11} />Pickup {fmtDayTime(d.first_pickup_datetime)}</span>}
                                        {!d.coordinator_ready && <span className="inline-flex items-center gap-1 font-medium text-[#B42318]"><AlertTriangle size={11} />No coordinator</span>}
                                    </p>
                                </div>
                                <div className="w-full shrink-0 sm:w-44" title={`WhatsApp ${d.whatsapp_sent}/${d.bookings} · Email ${d.emailed}/${d.with_email ?? d.bookings}`}>
                                    <div className="flex items-center justify-between text-xs">
                                        <span className="font-medium text-[#0F172A]">{d.reached}/{d.bookings} told</span>
                                        <span className="inline-flex items-center gap-2 text-[11px] text-[#5B6475]">
                                            <span className="inline-flex items-center gap-0.5"><MessageCircle size={11} />{d.whatsapp_sent}</span>
                                            <span className="inline-flex items-center gap-0.5"><Mail size={11} />{d.emailed}</span>
                                        </span>
                                    </div>
                                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#EBEFF5]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Travellers told">
                                        <div className={`h-full rounded-full ${done ? "bg-[#15803D]" : "bg-[#D97706]"}`} style={{ width: `${Math.max(pct, 3)}%` }} />
                                    </div>
                                </div>
                                <ChevronRight size={16} className="hidden shrink-0 text-[#94A3B8] sm:block" />
                            </button>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}

function PreviewDialog({ scheduleId, count, onClose, onSend, sending, error }) {
    const [preview, setPreview] = useState(null);
    const [loadError, setLoadError] = useState("");

    useEffect(() => {
        let active = true;
        API.get(`/trip-reminders/${scheduleId}/preview`)
            .then(({ data }) => { if (active) setPreview(data); })
            .catch((err) => { if (active) setLoadError(errorText(err, "Couldn't load the preview.")); });
        return () => { active = false; };
    }, [scheduleId]);

    return (
        <Dialog title={count ? "Email the trip reminder" : "Reminder email preview"} onClose={sending ? () => {} : onClose} wide>
            {loadError && <p className="text-sm text-[#B42318]">{loadError}</p>}
            {!preview && !loadError && <p className="py-10 text-center text-sm text-[#5B6475]">Loading preview…</p>}
            {preview && (
                <>
                    <p className="mb-2 text-xs text-[#5B6475]">
                        Subject: <b className="text-[#0F172A]">{preview.subject}</b>
                        {preview.to_name ? <> · shown for {preview.to_name}</> : null}
                    </p>
                    <iframe
                        title="Email preview"
                        srcDoc={preview.html}
                        sandbox=""
                        className="h-[52vh] w-full rounded-xl border border-[#E3E8F0] bg-white"
                    />
                    <p className="mt-2 text-xs text-[#5B6475]">Each traveller gets their own pickup point and time.</p>
                </>
            )}
            {error && <p className="mt-3 rounded-lg bg-[#C2362F]/[0.06] px-3 py-2 text-sm text-[#B42318]">{error}</p>}
            <div className="bk-dialog-footer" style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                <button type="button" onClick={onClose} disabled={sending} className="rounded-xl border border-[#E3E8F0] px-4 py-2 text-sm font-medium text-[#0F172A]">
                    {count ? "Cancel" : "Close"}
                </button>
                {count > 0 && (
                    <button type="button" onClick={onSend} disabled={sending || !preview} className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F3D91] px-4 py-2 text-sm font-medium text-white">
                        <Mail size={15} />{sending ? "Sending…" : `Send to ${count}`}
                    </button>
                )}
            </div>
        </Dialog>
    );
}

export function EmailReminderBar({ trip, scheduleId, canSend, onEmailed }) {
    const [dialog, setDialog] = useState(null); // "preview" | "send"
    const [sending, setSending] = useState(false);
    const [error, setError] = useState("");
    const [result, setResult] = useState(null);

    const going = trip.roster.filter((r) => r.going);
    if (!going.length) return null;
    const withEmail = going.filter((r) => (r.email || "").trim());
    const emailed = withEmail.filter((r) => r.emailed_at);
    const toSend = withEmail.length - emailed.length;
    const noEmail = going.length - withEmail.length;

    const send = async () => {
        setSending(true);
        setError("");
        try {
            const { data } = await API.post(`/trip-reminders/${scheduleId}/email`, {});
            onEmailed(data.emailed_booking_ids || {});
            setResult(data);
            setDialog(null);
        } catch (err) {
            setError(errorText(err, "Couldn't send the emails."));
        } finally {
            setSending(false);
        }
    };

    return (
        <div className="rounded-xl border border-[#E3E8F0] bg-[#F8FAFD] px-4 py-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <Mail size={16} className="shrink-0 text-[#0F3D91]" />
                <p className="min-w-0 flex-1 text-sm text-[#0F172A]">
                    <b>Email reminder:</b> {emailed.length} of {withEmail.length} emailed
                    {noEmail > 0 && <span className="text-[#5B6475]"> · {noEmail} {noEmail === 1 ? "has" : "have"} no email (use WhatsApp)</span>}
                </p>
                <div className="trip-email-actions flex gap-2">
                    <button type="button" onClick={() => setDialog("preview")} className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F3F6FB]">
                        <Eye size={14} />Preview
                    </button>
                    {toSend > 0 ? (
                        <button
                            type="button"
                            disabled={!canSend}
                            title={canSend ? undefined : "Add the trip coordinator's name and phone first"}
                            onClick={() => { setError(""); setDialog("send"); }}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F3D91] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E4FB4] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            <Mail size={14} />Email {toSend} {toSend === 1 ? "person" : "people"}
                        </button>
                    ) : withEmail.length > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-[#E9F6EF] px-3 py-1.5 text-xs font-medium text-[#15803D]"><Check size={14} />All emailed</span>
                    )}
                </div>
            </div>
            {result && (
                <p className="mt-2 text-xs text-[#15803D]" role="status">
                    Sent {result.sent} {result.sent === 1 ? "email" : "emails"}.
                    {result.failed?.length > 0 && <span className="text-[#B42318]"> Couldn't reach {result.failed.join(", ")}: try again later or use WhatsApp.</span>}
                </p>
            )}
            <style>{`@media (max-width: 640px) { .trip-email-actions { width: 100%; display: grid; grid-template-columns: 1fr 1.4fr } .trip-email-actions > * { justify-content: center; padding-top: 10px; padding-bottom: 10px } }`}</style>
            {dialog && (
                <PreviewDialog
                    scheduleId={scheduleId}
                    count={dialog === "send" ? toSend : 0}
                    onClose={() => setDialog(null)}
                    onSend={send}
                    sending={sending}
                    error={error}
                />
            )}
        </div>
    );
}
