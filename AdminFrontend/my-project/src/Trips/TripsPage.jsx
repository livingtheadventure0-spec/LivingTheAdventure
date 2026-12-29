import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
    AlertTriangle, CalendarDays, Check, List, Lock, Moon, ChevronLeft, ChevronRight, Copy, Download, MapPin, MessageCircle,
    Phone, Printer, Save, Users, X,
} from "lucide-react";
import API from "../api";
import Navbar from "../components/Navbar/NavBar";
import {
    coordinatorReady, departureMessage, downloadRoster, fmtDayTime, groupByPickup, missingDetails, parseDate,
    printTripSheet, tripDates, whatsappLink, whoComes } from "./tripText";
import { EmailReminderBar, RemindersDue } from "./Reminders";

/**
 * Trip calendar: every departure (event date) in a month. Open one to see who is
 * going by pickup point, fill in the trip details (coordinator, vehicle…),
 * download the roster and send the pre-departure message on WhatsApp.
 * Backend: GET /trips/calendar, GET /trips/{id}, PUT /trips/{id}/sheet, POST /trips/{id}/notified,
 * and /trip-reminders (see Reminders.jsx).
 */

const EASE = [0.16, 1, 0.3, 1];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const VIEW_KEY = "trip_calendar_view";
const inputClass = "w-full rounded-xl border border-[#E3E8F0] bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-[#5B6475]/60 outline-none transition focus:border-[#1E4FB4] focus:ring-4 focus:ring-[#1E4FB4]/10";

const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const dayKey = (d) => `${monthKey(d)}-${String(d.getDate()).padStart(2, "0")}`;

function monthGrid(month) {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const start = new Date(first);
    const lead = (first.getDay() + 6) % 7; // days back to Monday
    start.setDate(1 - lead);
    const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    // Only the weeks this month needs (4–6), not always 6.
    return Array.from({ length: Math.ceil((lead + daysInMonth) / 7) * 7 }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        return d;
    });
}

/** First day the team is busy: the earliest pickup if it is before the trip day. */
function pickupNightKey(trip) {
    const p = parseDate(trip.first_pickup_datetime);
    const s = parseDate(trip.start_datetime);
    if (!p || !s) return null;
    const pd = new Date(p.getFullYear(), p.getMonth(), p.getDate());
    return pd < new Date(s.getFullYear(), s.getMonth(), s.getDate()) ? dayKey(pd) : null;
}

function daysOf(trip) {
    const night = parseDate(trip.first_pickup_datetime);
    const start0 = parseDate(trip.start_datetime);
    const start = pickupNightKey(trip) && night ? night : start0;
    const end = parseDate(trip.end_datetime) || start;
    if (!start) return [];
    const out = [];
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    for (let i = 0; i < 31 && d <= end; i += 1) {
        out.push(dayKey(d));
        d.setDate(d.getDate() + 1);
    }
    return out.length ? out : [dayKey(start)];
}

/** One look per trip state, used by the calendar bars, list pills and legend. */
const STATUS = {
    ready: { label: "Ready", dot: "bg-[#15803D]", bar: "bg-[#E9F6EF] text-[#14532D] hover:bg-[#D6EFE0]", pill: "bg-[#E9F6EF] text-[#15803D]" },
    needs: { label: "Needs coordinator", dot: "bg-[#D97706]", bar: "bg-[#FEF1DF] text-[#7C2D12] hover:bg-[#FCE4C4]", pill: "bg-[#FEF4E6] text-[#B45309]" },
    empty: { label: "No bookings", dot: "bg-[#CBD5E1]", bar: "bg-[#F1F5F9] text-[#64748B] hover:bg-[#E2E8F0]", pill: "bg-[#F1F5F9] text-[#64748B]" },
};
const statusOf = (trip) => (trip.people === 0 ? STATUS.empty : trip.sheet_ready ? STATUS.ready : STATUS.needs);

function StatusPill({ trip }) {
    const s = statusOf(trip);
    return (
        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${s.pill}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />{s.label}
        </span>
    );
}

/** Trips cut into one bar per week row, so a 4-day trip is one bar, not four chips. */
function weekSegments(trips, gridKeys) {
    const index = new Map(gridKeys.map((k, i) => [k, i]));
    const weeks = Array.from({ length: gridKeys.length / 7 }, () => []);
    for (const t of trips) {
        const days = daysOf(t);
        const cells = days.map((k) => index.get(k)).filter((i) => i !== undefined).sort((a, b) => a - b);
        let run = [];
        const flush = () => {
            if (!run.length) return;
            weeks[Math.floor(run[0] / 7)].push({
                trip: t,
                col: run[0] % 7,
                span: run.length,
                starts: gridKeys[run[0]] === days[0],
                ends: gridKeys[run[run.length - 1]] === days[days.length - 1],
                startKey: gridKeys[run[0]],
            });
            run = [];
        };
        for (const i of cells) {
            if (run.length && (i !== run[run.length - 1] + 1 || i % 7 === 0)) flush();
            run.push(i);
        }
        flush();
    }
    // Longer bars first, so the short ones fill the gaps underneath.
    for (const w of weeks) w.sort((a, b) => a.col - b.col || b.span - a.span);
    return weeks;
}

/* ------------------------------------------------------------------ */
/* Departure panel                                                     */
/* ------------------------------------------------------------------ */

function Field({ label, hint, children, className = "" }) {
    return (
        <label className={`block ${className}`}>
            <span className="mb-1.5 block text-sm font-medium text-[#0F172A]">{label}</span>
            {children}
            {hint && <span className="mt-1 block text-xs text-[#5B6475]">{hint}</span>}
        </label>
    );
}

/** Name box that suggests saved coordinators; picking one fills the phone too. */
function CoordinatorNameInput({ value, phone, onPick, onChange, saved, onDelete, required, placeholder }) {
    const [open, setOpen] = useState(false);
    const q = (value || "").trim().toLowerCase();
    const qDigits = q.replace(/\D/g, "");
    const matches = saved
        .filter((c) => !(c.name === value && c.phone === phone))
        .filter((c) => !q || c.name.toLowerCase().includes(q) || (qDigits.length >= 3 && c.phone.replace(/\D/g, "").includes(qDigits)))
        .slice(0, 6);
    return (
        <div className="relative">
            <input
                required={required}
                value={value || ""}
                onChange={(e) => { onChange(e.target.value); setOpen(true); }}
                onFocus={() => setOpen(true)}
                onBlur={() => setOpen(false)}
                onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}
                placeholder={placeholder}
                autoComplete="off"
                className={inputClass}
            />
            {open && matches.length > 0 && (
                <ul className="absolute left-0 right-0 top-full z-20 mt-1 max-h-60 overflow-auto rounded-xl border border-[#E3E8F0] bg-white py-1 shadow-lg" onMouseDown={(e) => e.preventDefault()}>
                    <li className="px-3 pb-1 pt-1.5 text-[11px] font-medium text-[#5B6475]">Saved coordinators</li>
                    {matches.map((c) => (
                        <li key={c.id} className="flex items-center gap-1 pr-1.5 hover:bg-[#F3F6FB]">
                            <button type="button" onClick={() => { onPick(c); setOpen(false); }} className="min-w-0 flex-1 px-3 py-2 text-left">
                                <span className="block truncate text-sm font-medium text-[#0F172A]">{c.name}</span>
                                <span className="block text-xs text-[#5B6475]">{c.phone}</span>
                            </button>
                            <button type="button" onClick={() => onDelete(c)} aria-label={`Remove ${c.name} from saved coordinators`} title="Remove from list" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#5B6475] hover:bg-[#C2362F]/10 hover:text-[#C2362F]">
                                <X size={14} />
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

function TripDetailsForm({ trip, onSaved }) {
    const [form, setForm] = useState(() => ({ ...trip.sheet, pickup_notes: { ...(trip.sheet.pickup_notes || {}) } }));
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState(null);
    const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
    const [savedCoordinators, setSavedCoordinators] = useState([]);
    useEffect(() => {
        let active = true;
        API.get("/trips/coordinators")
            .then(({ data }) => { if (active) setSavedCoordinators(data.coordinators || []); })
            .catch(() => {});
        return () => { active = false; };
    }, []);
    const removeCoordinator = async (c) => {
        setSavedCoordinators((list) => list.filter((x) => x.id !== c.id));
        try {
            await API.delete(`/trips/coordinators/${c.id}`);
        } catch {
            setSavedCoordinators((list) => (list.some((x) => x.id === c.id) ? list : [...list, c]));
        }
    };
    const coordinatorProps = (nameKey, phoneKey) => ({
        value: form[nameKey],
        phone: form[phoneKey],
        saved: savedCoordinators,
        onDelete: removeCoordinator,
        onChange: (v) => setForm((f) => ({ ...f, [nameKey]: v })),
        onPick: (c) => setForm((f) => ({ ...f, [nameKey]: c.name, [phoneKey]: c.phone })),
    });
    const setNote = (uuid) => (e) => setForm((f) => ({ ...f, pickup_notes: { ...f.pickup_notes, [uuid]: e.target.value } }));

    const save = async (e) => {
        e.preventDefault();
        setSaving(true);
        setMessage(null);
        try {
            const payload = {
                coordinator_name: form.coordinator_name || null,
                coordinator_phone: form.coordinator_phone || null,
                second_coordinator_name: form.second_coordinator_name || null,
                second_coordinator_phone: form.second_coordinator_phone || null,
                vehicle_details: form.vehicle_details || null,
                driver_name: form.driver_name || null,
                driver_phone: form.driver_phone || null,
                reporting_minutes: form.reporting_minutes === "" || form.reporting_minutes === null || form.reporting_minutes === undefined ? null : Number(form.reporting_minutes),
                emergency_contact: form.emergency_contact || null,
                // Unchanged from the event's list: store nothing, so later event edits still show here.
                things_to_carry: (form.things_to_carry || "").trim() && (form.things_to_carry || "").trim() !== (trip.event_things_to_carry || "").trim()
                    ? form.things_to_carry
                    : null,
                instructions: form.instructions || null,
                pickup_notes: form.pickup_notes || {},
            };
            const { data } = await API.put(`/trips/${trip.schedule_id}/sheet`, payload);
            onSaved(data);
            setMessage({ ok: true, text: "Saved. The roster and messages now use these details." });
        } catch (err) {
            setMessage({ ok: false, text: err.response?.data?.detail?.[0]?.msg || err.response?.data?.detail || "Couldn't save. Please try again." });
        } finally {
            setSaving(false);
        }
    };

    return (
        <form onSubmit={save} className="space-y-6">
            <section>
                <h4 className="text-sm font-semibold text-[#0F172A]">Coordinators</h4>
                <p className="mb-3 mt-0.5 text-xs text-[#5B6475]">Required: WhatsApp messages stay locked until the coordinator's name and phone are saved. People you save here are suggested next time.</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="Trip coordinator *"><CoordinatorNameInput required placeholder="Full name" {...coordinatorProps("coordinator_name", "coordinator_phone")} /></Field>
                    <Field label="Coordinator phone *"><input required type="tel" inputMode="tel" pattern="[^0-9]*([0-9][^0-9]*){10,}" title="Enter a phone number with at least 10 digits" value={form.coordinator_phone || ""} onChange={set("coordinator_phone")} placeholder="98765 43210" className={inputClass} /></Field>
                    <Field label="Co-coordinator"><CoordinatorNameInput placeholder="Optional" {...coordinatorProps("second_coordinator_name", "second_coordinator_phone")} /></Field>
                    <Field label="Co-coordinator phone"><input type="tel" value={form.second_coordinator_phone || ""} onChange={set("second_coordinator_phone")} placeholder="Optional" className={inputClass} /></Field>
                </div>
            </section>

            <section>
                <h4 className="mb-3 text-sm font-semibold text-[#0F172A]">Vehicle</h4>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Field label="Vehicle" className="sm:col-span-3"><input value={form.vehicle_details || ""} onChange={set("vehicle_details")} placeholder="Tempo Traveller · MH-04 AB 1234 · white" className={inputClass} /></Field>
                    <Field label="Driver name"><input value={form.driver_name || ""} onChange={set("driver_name")} placeholder="Optional" className={inputClass} /></Field>
                    <Field label="Driver phone"><input type="tel" value={form.driver_phone || ""} onChange={set("driver_phone")} placeholder="Optional" className={inputClass} /></Field>
                    <Field label="Reach pickup early by" hint="Minutes before pickup time."><input type="number" min="0" max="240" value={form.reporting_minutes ?? ""} onChange={set("reporting_minutes")} placeholder="15" className={inputClass} /></Field>
                </div>
            </section>

            {trip.pickups.length > 0 && (
                <section>
                    <h4 className="mb-1 text-sm font-semibold text-[#0F172A]">Meeting spot at each pickup</h4>
                    <p className="mb-3 text-xs text-[#5B6475]">Exactly where to stand, so people find the group easily.</p>
                    <div className="space-y-3">
                        {trip.pickups.map((p) => (
                            <Field key={p.pickup_uuid} label={`${fmtDayTime(p.pickup_datetime)} · ${p.pickup_point}${p.city_name ? `, ${p.city_name}` : ""}`}>
                                <input value={form.pickup_notes?.[p.pickup_uuid] || ""} onChange={setNote(p.pickup_uuid)} placeholder="e.g. Outside McDonald's, east exit" className={inputClass} />
                            </Field>
                        ))}
                    </div>
                </section>
            )}

            <section className="grid grid-cols-1 gap-3">
                <h4 className="text-sm font-semibold text-[#0F172A]">For customers</h4>
                <Field
                    label="Things to carry"
                    hint={trip.event_things_to_carry
                        ? ((form.things_to_carry || "").trim() === trip.event_things_to_carry.trim()
                            ? "Filled from this event's page. Edit it here only if this date needs something different."
                            : null)
                        : "This event has no 'Things to carry' list yet. Add one here, or on the event page."}
                >
                    <textarea rows={5} value={form.things_to_carry || ""} onChange={set("things_to_carry")} placeholder={"2 litres of water, torch, rain jacket, ID card"} className={inputClass} />
                </Field>
                {trip.event_things_to_carry && (form.things_to_carry || "").trim() !== trip.event_things_to_carry.trim() && (
                    <button type="button" onClick={() => setForm((f) => ({ ...f, things_to_carry: trip.event_things_to_carry }))} className="-mt-1 justify-self-start text-xs font-medium text-[#1E4FB4] hover:underline">
                        Use the event's list again
                    </button>
                )}
                <Field label="Important instructions"><textarea rows={3} value={form.instructions || ""} onChange={set("instructions")} placeholder={"Wear trekking shoes. No alcohol. Bus leaves on time."} className={inputClass} /></Field>
                <Field label="Emergency contact" hint="Office or backup number for the day."><input value={form.emergency_contact || ""} onChange={set("emergency_contact")} placeholder="Office: 98765 00000" className={inputClass} /></Field>
            </section>

            {message && (
                <div className={`rounded-xl border px-4 py-3 text-sm ${message.ok ? "border-[#15803D]/20 bg-[#15803D]/[0.06] text-[#15803D]" : "border-[#C2362F]/20 bg-[#C2362F]/[0.06] text-[#C2362F]"}`}>{String(message.text)}</div>
            )}
            <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-[#5B6475]">{trip.sheet.updated_at ? `Last saved by ${trip.sheet.updated_by || "an admin"}` : "Not saved yet"}</p>
                <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-[#0F3D91] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1E4FB4] disabled:opacity-50">
                    {saving ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : <Save size={15} />}
                    {saving ? "Saving" : "Save trip details"}
                </button>
            </div>
        </form>
    );
}

function PeopleList({ trip, scheduleId, onToggleSent, onOpenDetails, onEmailed }) {
    const canSend = coordinatorReady(trip);
    const going = trip.roster.filter((r) => r.going);
    const unpaid = trip.roster.filter((r) => !r.going);
    const missing = missingDetails(trip);
    const sentCount = going.filter((r) => r.notified).length;

    if (!trip.roster.length) {
        return <div className="rounded-2xl border border-dashed border-[#E3E8F0] px-5 py-10 text-center text-sm text-[#5B6475]">No bookings for this date yet.</div>;
    }

    return (
        <div className="space-y-5">
            {!canSend && going.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-[#C2362F]/20 bg-[#C2362F]/[0.06] px-4 py-3 text-sm text-[#9F2A24]">
                    <Lock size={16} className="shrink-0" />
                    <span className="flex-1">WhatsApp messages are locked. Add the <b>trip coordinator's name and phone</b> first.</span>
                    <button type="button" onClick={onOpenDetails} className="rounded-lg bg-[#0F3D91] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E4FB4]">Add coordinator</button>
                </div>
            )}
            {canSend && missing.length > 0 && going.length > 0 && (
                <div className="flex gap-2.5 rounded-xl border border-[#D97706]/25 bg-[#FEF4E6] px-4 py-3 text-sm text-[#92400E]">
                    <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                    <span>Tip: add the {missing.join(" and ")} in <b>Trip details</b> before sending.</span>
                </div>
            )}
            {going.length > 0 && (
                <p className="text-xs text-[#5B6475]">WhatsApp sent to {sentCount} of {going.length} bookings. Tap <b>WhatsApp</b> to open a ready message, then tick it as sent.</p>
            )}
            <EmailReminderBar trip={trip} scheduleId={scheduleId} canSend={canSend} onEmailed={onEmailed} />

            {groupByPickup(trip, going).map((g) => {
                const total = g.rows.reduce((sum, r) => sum + (r.people || 0), 0);
                const note = g.pickup ? trip.sheet.pickup_notes?.[g.pickup.pickup_uuid] : null;
                return (
                    <section key={g.pickup?.pickup_uuid || "other"} className="overflow-hidden rounded-2xl border border-[#E3E8F0]">
                        <div className="flex flex-wrap items-start justify-between gap-2 bg-[#F8FAFD] px-4 py-3">
                            <div className="min-w-0">
                                <p className="text-sm font-semibold text-[#0F172A]">
                                    {g.pickup ? `${fmtDayTime(g.pickup.pickup_datetime)} · ${g.pickup.pickup_point}` : "Pickup not found"}
                                    {g.pickup?.city_name && <span className="font-normal text-[#5B6475]">, {g.pickup.city_name}</span>}
                                </p>
                                {(note || g.pickup?.address) && <p className="mt-0.5 text-xs text-[#5B6475]">{[note && `Meet: ${note}`, g.pickup?.address].filter(Boolean).join(" · ")}</p>}
                            </div>
                            <div className="flex items-center gap-3">
                                {g.pickup?.map_url && <a href={g.pickup.map_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-[#1E4FB4] hover:underline"><MapPin size={13} />Map</a>}
                                <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-[#0F172A] ring-1 ring-[#E3E8F0]">{total} {total === 1 ? "person" : "people"}</span>
                            </div>
                        </div>
                        <ul className="divide-y divide-[#EBEFF5]">
                            {g.rows.map((r) => (
                                <li key={r.booking_id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                                    <div className="min-w-0 flex-1 basis-[15rem]">
                                        <p className="truncate text-sm font-medium text-[#0F172A]">{whoComes(r).name} <span className="font-normal text-[#5B6475]">× {r.people}</span></p>
                                        <p className="truncate text-xs text-[#5B6475]">{whoComes(r).phone ? <a href={`tel:${whoComes(r).phone}`} className="hover:underline">{whoComes(r).phone}</a> : "No phone"}</p>
                                        {r.partner_name && (
                                            <p className="text-xs text-[#5B6475]">
                                                Booked by {r.partner_name}{r.phone && <>, <a href={`tel:${r.phone}`} className="hover:underline">{r.phone}</a></>}
                                                {!r.traveller_name && " (participant not added yet)"}
                                            </p>
                                        )}
                                        {r.email && <p className="truncate text-xs text-[#5B6475]">{r.email}</p>}
                                        {r.emailed_at && <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-[#15803D]"><Check size={12} />Emailed {fmtDayTime(r.emailed_at)}</p>}
                                    </div>
                                    <div className="flex items-center gap-2">
                                        {r.phone && !canSend && (
                                            <button type="button" disabled title="Add the trip coordinator's name and phone first" className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-[#E3E8F0] px-2.5 py-1.5 text-xs font-medium text-[#9AA3B2]">
                                                <Lock size={13} />WhatsApp
                                            </button>
                                        )}
                                        {r.phone && canSend && (
                                            <a
                                                href={whatsappLink(r.phone, departureMessage(trip, r))}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E8F0] px-2.5 py-1.5 text-xs font-medium text-[#15803D] hover:bg-[#E9F6EF]"
                                            >
                                                <MessageCircle size={14} />{r.partner_name ? "WhatsApp partner" : "WhatsApp"}
                                            </a>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => onToggleSent(r)}
                                            aria-pressed={r.notified}
                                            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ${r.notified ? "bg-[#15803D] text-white" : "border border-[#E3E8F0] text-[#5B6475] hover:bg-[#F3F6FB]"}`}
                                        >
                                            <Check size={14} />{r.notified ? "Sent" : "Mark sent"}
                                        </button>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </section>
                );
            })}

            {unpaid.length > 0 && (
                <section className="rounded-2xl border border-dashed border-[#E3E8F0] p-4">
                    <h4 className="text-sm font-semibold text-[#0F172A]">Not paid yet ({unpaid.length})</h4>
                    <p className="mb-2 text-xs text-[#5B6475]">Started booking but payment isn't complete. Not counted in the roster.</p>
                    <ul className="space-y-1.5 text-sm">
                        {unpaid.map((r) => (
                            <li key={r.booking_id} className="flex flex-wrap justify-between gap-2 text-[#334155]">
                                <span>{r.name} × {r.people}</span>
                                <span className="text-xs text-[#5B6475]">{r.phone || ""} · {r.payment_status || r.booking_status || "Pending"}</span>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </div>
    );
}

function GroupMessage({ trip, onOpenDetails }) {
    const canSend = coordinatorReady(trip);
    const text = departureMessage(trip, null);
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            setCopied(false);
        }
    };
    return (
        <div className="space-y-3">
            <p className="text-sm text-[#5B6475]">For a WhatsApp group or broadcast. Each person's own message (with their pickup) is on the <b>People</b> tab.</p>
            <pre className="max-h-[50vh] overflow-auto whitespace-pre-wrap rounded-2xl border border-[#E3E8F0] bg-[#F8FAFD] p-4 font-sans text-sm leading-6 text-[#0F172A]">{text}</pre>
            {canSend ? (
                <button type="button" onClick={copy} className="inline-flex items-center gap-2 rounded-xl bg-[#0F3D91] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1E4FB4]">
                    {copied ? <Check size={15} /> : <Copy size={15} />}{copied ? "Copied" : "Copy message"}
                </button>
            ) : (
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#C2362F]/20 bg-[#C2362F]/[0.06] px-4 py-3 text-sm text-[#9F2A24]">
                    <Lock size={16} className="shrink-0" />
                    <span className="flex-1">Add the trip coordinator's name and phone before sending this message.</span>
                    <button type="button" onClick={onOpenDetails} className="rounded-lg bg-[#0F3D91] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E4FB4]">Add coordinator</button>
                </div>
            )}
        </div>
    );
}

function TripPanel({ scheduleId, onClose, onChanged }) {
    const [trip, setTrip] = useState(null);
    const [error, setError] = useState("");
    const [tab, setTab] = useState("people");

    useEffect(() => {
        let active = true;
        API.get(`/trips/${scheduleId}`)
            .then(({ data }) => { if (active) setTrip(data); })
            .catch((err) => { if (active) setError(err.response?.data?.detail || "Couldn't load this trip."); });
        return () => { active = false; };
    }, [scheduleId]);

    useEffect(() => {
        const onKey = (e) => { if (e.key === "Escape") onClose(); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);

    const toggleSent = async (row) => {
        const next = !row.notified;
        setTrip((t) => ({ ...t, roster: t.roster.map((r) => (r.booking_id === row.booking_id ? { ...r, notified: next } : r)) }));
        try {
            await API.post(`/trips/${scheduleId}/notified`, { booking_id: row.booking_id, notified: next });
            onChanged();
        } catch {
            setTrip((t) => ({ ...t, roster: t.roster.map((r) => (r.booking_id === row.booking_id ? { ...r, notified: !next } : r)) }));
        }
    };

    const emailed = (map) => {
        setTrip((t) => ({ ...t, roster: t.roster.map((r) => ({ ...r, emailed_at: map[r.booking_id] || r.emailed_at })) }));
        onChanged();
    };

    const saved = (data) => {
        setTrip(data);
        onChanged();
    };

    const [printBlocked, setPrintBlocked] = useState(false);
    const going = trip ? trip.roster.filter((r) => r.going).length : 0;
    const capacity = trip?.max_participants ? Number(trip.max_participants) : null;

    return (
        <motion.div className="fixed inset-0 z-50 flex justify-end" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-[#0F172A]/30" />
            <motion.aside
                role="dialog"
                aria-modal="true"
                aria-label="Trip details"
                initial={{ x: 40, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: 40, opacity: 0 }}
                transition={{ duration: 0.3, ease: EASE }}
                className="relative flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl"
            >
                <div className="flex items-start justify-between gap-3 border-b border-[#E3E8F0] px-5 py-4 sm:px-6">
                    <div className="min-w-0">
                        <p className="text-xs font-semibold uppercase tracking-wider text-[#1E4FB4]">Departure</p>
                        <h2 className="mt-0.5 truncate text-xl font-serif text-[#0F172A]">{trip?.event_title || "Loading…"}</h2>
                        {trip && (
                            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-[#5B6475]">
                                <span className="inline-flex items-center gap-1"><CalendarDays size={14} />{tripDates(trip)}</span>
                                <span className="inline-flex items-center gap-1"><Users size={14} />{trip.people} going{capacity ? ` of ${capacity}` : ""} · {going} {going === 1 ? "booking" : "bookings"}</span>
                            </p>
                        )}
                    </div>
                    <button type="button" onClick={onClose} className="rounded-lg p-2 text-[#5B6475] hover:bg-[#F3F6FB]" aria-label="Close"><X size={18} /></button>
                </div>

                {error && <div className="m-5 rounded-xl border border-[#C2362F]/20 bg-[#C2362F]/[0.06] px-4 py-3 text-sm text-[#C2362F]">{error}</div>}
                {!trip && !error && <div className="flex flex-1 items-center justify-center text-sm text-[#5B6475]">Loading…</div>}

                {trip && (
                    <>
                        <div className="flex flex-wrap items-center gap-2 border-b border-[#E3E8F0] px-5 py-3 sm:px-6">
                            <button type="button" onClick={() => downloadRoster(trip)} disabled={!going} className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3E8F0] px-3 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F3F6FB] disabled:opacity-40"><Download size={15} />Roster (Excel)</button>
                            <button type="button" onClick={() => setPrintBlocked(!printTripSheet(trip))} className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3E8F0] px-3 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F3F6FB]"><Printer size={15} />Print / PDF</button>
                            {trip.sheet.coordinator_phone && <a href={`tel:${trip.sheet.coordinator_phone}`} className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3E8F0] px-3 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F3F6FB]"><Phone size={15} />Call coordinator</a>}
                            {printBlocked && <span className="text-xs text-[#B42318]">Allow pop-ups to print.</span>}
                        </div>

                        <div className="flex gap-1 border-b border-[#E3E8F0] px-5 sm:px-6" role="tablist">
                            {[["people", `People (${going})`], ["details", trip.sheet.ready ? "Trip details" : "Trip details •"], ["message", "Group message"]].map(([key, label]) => (
                                <button
                                    key={key}
                                    type="button"
                                    role="tab"
                                    aria-selected={tab === key}
                                    onClick={() => setTab(key)}
                                    className={`-mb-px border-b-2 px-3 py-2.5 text-sm font-medium ${tab === key ? "border-[#0F3D91] text-[#0F3D91]" : "border-transparent text-[#5B6475] hover:text-[#0F172A]"} ${key === "details" && !trip.sheet.ready ? "text-[#B45309]" : ""}`}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>

                        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
                            {tab === "people" && <PeopleList trip={trip} scheduleId={scheduleId} onToggleSent={toggleSent} onOpenDetails={() => setTab("details")} onEmailed={emailed} />}
                            {tab === "details" && <TripDetailsForm key={trip.sheet.updated_at || "new"} trip={trip} onSaved={saved} />}
                            {tab === "message" && <GroupMessage trip={trip} onOpenDetails={() => setTab("details")} />}
                        </div>
                    </>
                )}
            </motion.aside>
        </motion.div>
    );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function TripsPage() {
    const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
    // What came back for which month; "loading" = the shown month hasn't arrived yet.
    const [result, setResult] = useState({ key: null, departures: [], error: "" });
    const [refreshTick, setRefreshTick] = useState(0);
    const [openId, setOpenId] = useState(() => new URLSearchParams(window.location.search).get("trip")); // the Dashboard links to one trip
    const key = monthKey(month);

    useEffect(() => {
        let active = true;
        API.get("/trips/calendar", { params: { month: key } })
            .then(({ data }) => { if (active) setResult({ key, departures: data.departures || [], error: "" }); })
            .catch((err) => {
                if (!active) return;
                const text = err.response?.status === 404
                    ? "The trip calendar isn't on the server yet. It starts working once this update is live."
                    : err.response?.data?.detail || "Couldn't load the calendar.";
                setResult({ key, departures: [], error: text });
            });
        return () => { active = false; };
    }, [key, refreshTick]);

    const load = useCallback(() => setRefreshTick((n) => n + 1), []);
    const loading = result.key !== key;
    const departures = useMemo(() => (loading ? [] : result.departures), [loading, result.departures]);
    const error = loading ? "" : result.error;

    const grid = useMemo(() => monthGrid(month), [month]);
    const todayKey = dayKey(new Date());
    const shift = (n) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1));
    const totalPeople = departures.reduce((s, t) => s + (t.people || 0), 0);
    const needsDetails = departures.filter((t) => t.people > 0 && !t.sheet_ready).length;
    const sortedDepartures = useMemo(() => [...departures].sort((a, b) => (parseDate(a.start_datetime) || 0) - (parseDate(b.start_datetime) || 0)), [departures]);
    const weeks = useMemo(() => weekSegments(departures, grid.map(dayKey)), [departures, grid]);
    const [view, setView] = useState(() => { try { return localStorage.getItem(VIEW_KEY) || "calendar"; } catch { return "calendar"; } });
    const chooseView = (v) => { setView(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* private mode */ } };

    return (
        <div className="min-h-screen bg-[#F3F6FB]">
            <Navbar />
            <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
                <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                    <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-[#1E4FB4]">Operations</p>
                        <h1 className="mt-1 text-3xl font-serif text-[#0F172A]">Trip calendar</h1>
                        <p className="mt-1 text-sm text-[#5B6475]">Every departure, who's going, and the details to send before the trip.</p>
                    </div>
                    <div className="flex items-center gap-2">
                        <button type="button" onClick={() => shift(-1)} className="rounded-xl border border-[#E3E8F0] bg-white p-2.5 hover:bg-[#F8FAFD]" aria-label="Previous month"><ChevronLeft size={17} /></button>
                        <p className="min-w-[9.5rem] text-center text-base font-semibold text-[#0F172A]">{month.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</p>
                        <button type="button" onClick={() => shift(1)} className="rounded-xl border border-[#E3E8F0] bg-white p-2.5 hover:bg-[#F8FAFD]" aria-label="Next month"><ChevronRight size={17} /></button>
                        <button type="button" onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); }} className="rounded-xl border border-[#E3E8F0] bg-white px-3 py-2.5 text-sm font-medium hover:bg-[#F8FAFD]">Today</button>
                    </div>
                </div>

                <RemindersDue refreshKey={refreshTick} onOpen={setOpenId} />

                {/* Summary + view switch */}
                <div className="mb-4 flex flex-wrap items-center gap-2">
                    <span className="rounded-xl bg-white px-3.5 py-2 text-sm text-[#5B6475] ring-1 ring-[#E3E8F0]"><b className="text-[#0F172A]">{departures.length}</b> departures</span>
                    <span className="rounded-xl bg-white px-3.5 py-2 text-sm text-[#5B6475] ring-1 ring-[#E3E8F0]"><b className="text-[#0F172A]">{totalPeople}</b> people going</span>
                    {needsDetails > 0 && (
                        <span className="rounded-xl bg-[#FEF4E6] px-3.5 py-2 text-sm text-[#B45309] ring-1 ring-[#D97706]/20"><b>{needsDetails}</b> {needsDetails === 1 ? "needs" : "need"} a coordinator</span>
                    )}
                    <div className="ml-auto hidden rounded-xl bg-white p-1 ring-1 ring-[#E3E8F0] md:flex" role="tablist" aria-label="View">
                        {[["calendar", "Calendar", CalendarDays], ["list", "List", List]].map(([key, label, Icon]) => (
                            <button
                                key={key}
                                type="button"
                                role="tab"
                                aria-selected={view === key}
                                onClick={() => chooseView(key)}
                                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${view === key ? "bg-[#0F3D91] text-white" : "text-[#5B6475] hover:text-[#0F172A]"}`}
                            >
                                <Icon size={15} />{label}
                            </button>
                        ))}
                    </div>
                </div>

                {error && <div className="mb-4 rounded-xl border border-[#C2362F]/20 bg-[#C2362F]/[0.06] px-4 py-3 text-sm text-[#C2362F]">{error}</div>}

                {/* Month grid (tablet and up): one bar per trip, running across its days */}
                {view === "calendar" && (
                    <div className={`hidden overflow-hidden rounded-2xl border border-[#E3E8F0] bg-white md:block ${loading ? "opacity-60" : ""}`}>
                        <div className="grid grid-cols-7 border-b border-[#E3E8F0] bg-[#F8FAFD] text-xs font-semibold text-[#5B6475]">
                            {WEEKDAYS.map((d) => <div key={d} className="px-3 py-2.5">{d}</div>)}
                        </div>
                        {weeks.map((segments, w) => {
                            const days = grid.slice(w * 7, w * 7 + 7);
                            return (
                                <div key={w} className="relative border-b border-[#EBEFF5] last:border-b-0">
                                    {/* Day backgrounds and dividers */}
                                    <div className="absolute inset-0 grid grid-cols-7" aria-hidden="true">
                                        {days.map((d) => (
                                            <div key={dayKey(d)} className={`border-r border-[#EBEFF5] last:border-r-0 ${d.getMonth() === month.getMonth() ? "" : "bg-[#F8FAFD]"}`} />
                                        ))}
                                    </div>
                                    {/* Dates */}
                                    <div className="relative grid grid-cols-7">
                                        {days.map((d) => {
                                            const k = dayKey(d);
                                            const inMonth = d.getMonth() === month.getMonth();
                                            return (
                                                <div key={k} className="px-2 pt-2">
                                                    <span className={`flex h-7 w-7 items-center justify-center rounded-full text-sm ${k === todayKey ? "bg-[#0F3D91] font-semibold text-white" : inMonth ? "font-medium text-[#0F172A]" : "text-[#A3ACBA]"}`}>{d.getDate()}</span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                    {/* Trip bars */}
                                    <div className="relative grid min-h-[5.25rem] grid-flow-row-dense auto-rows-[1.75rem] grid-cols-7 content-start gap-y-1 pb-2.5 pt-1.5">
                                        {segments.map((s) => {
                                            const t = s.trip;
                                            const st = statusOf(t);
                                            const capacity = t.max_participants ? Number(t.max_participants) : null;
                                            const night = s.starts && pickupNightKey(t) === s.startKey;
                                            return (
                                                <button
                                                    key={`${t.schedule_id}-${s.col}`}
                                                    type="button"
                                                    onClick={() => setOpenId(t.schedule_id)}
                                                    style={{ gridColumn: `${s.col + 1} / span ${s.span}` }}
                                                    title={`${t.event_title} · ${tripDates(t)} · ${t.people}${capacity ? `/${capacity}` : ""} going · ${st.label}${pickupNightKey(t) ? ` · pickup ${fmtDayTime(t.first_pickup_datetime)}` : ""}`}
                                                    className={`flex min-w-0 items-center gap-1.5 px-2 text-left text-xs transition-colors ${st.bar} ${s.starts ? "ml-1.5 rounded-l-lg" : ""} ${s.ends ? "mr-1.5 rounded-r-lg" : ""}`}
                                                >
                                                    {s.starts ? <span className={`h-2 w-2 shrink-0 rounded-full ${st.dot}`} /> : <ChevronRight size={12} className="shrink-0 opacity-50" aria-label="continues" />}
                                                    {night && <Moon size={12} className="shrink-0 opacity-70" aria-label="Pickup the night before" />}
                                                    <span className="min-w-0 flex-1 truncate font-medium">{t.event_title}</span>
                                                    {s.starts && <span className="shrink-0 tabular-nums opacity-75">{t.people}{capacity && s.span > 1 ? `/${capacity}` : ""}</span>}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            );
                        })}
                        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#E3E8F0] bg-[#F8FAFD] px-4 py-2.5 text-xs text-[#5B6475]">
                            {Object.values(STATUS).map((s) => (
                                <span key={s.label} className="inline-flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${s.dot}`} />{s.label}</span>
                            ))}
                            <span className="inline-flex items-center gap-1.5"><Moon size={12} />Pickup the night before</span>
                            <span className="ml-auto">Click a trip to open it</span>
                        </div>
                    </div>
                )}

                {/* Departure list (always on phones; on bigger screens when "List" is picked) */}
                <section className={view === "calendar" ? "md:hidden" : ""}>
                    {!loading && departures.length === 0 && !error && (
                        <div className="rounded-2xl border border-[#E3E8F0] bg-white px-5 py-10 text-center text-sm text-[#5B6475]">No trips scheduled in this month.</div>
                    )}
                    {departures.length > 0 && (
                        <ul className={`divide-y divide-[#EBEFF5] overflow-hidden rounded-2xl border border-[#E3E8F0] bg-white ${loading ? "opacity-60" : ""}`}>
                            {sortedDepartures.map((t) => {
                                const capacity = t.max_participants ? Number(t.max_participants) : null;
                                const pct = capacity ? Math.min(100, Math.round((t.people / capacity) * 100)) : null;
                                const start = parseDate(t.start_datetime);
                                return (
                                    <li key={t.schedule_id}>
                                        <button type="button" onClick={() => setOpenId(t.schedule_id)} className="flex w-full items-center gap-4 px-4 py-4 text-left hover:bg-[#F8FAFD] sm:px-5">
                                            <div className="w-14 shrink-0 rounded-xl bg-[#F3F6FB] py-1.5 text-center">
                                                <p className="text-[10px] font-semibold uppercase text-[#1E4FB4]">{start?.toLocaleDateString("en-IN", { weekday: "short" })}</p>
                                                <p className="text-xl font-semibold leading-tight text-[#0F172A]">{start?.getDate()}</p>
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <p className="line-clamp-2 text-sm font-semibold leading-snug text-[#0F172A]">{t.event_title}</p>
                                                <p className="mt-0.5 text-xs text-[#5B6475]">{tripDates(t)}{t.coordinator_name ? ` · ${t.coordinator_name}` : ""}</p>
                                                {pickupNightKey(t) && <p className="mt-1 flex items-center gap-1 text-xs text-[#B45309]"><Moon size={12} className="shrink-0" />Pickup {fmtDayTime(t.first_pickup_datetime)}</p>}
                                                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 sm:hidden">
                                                    <StatusPill trip={t} />
                                                    <span className="text-xs text-[#5B6475]"><b className="text-[#0F172A]">{t.people}</b>{capacity ? ` / ${capacity}` : ""} going{t.unpaid_people ? ` · ${t.unpaid_people} unpaid` : ""}</span>
                                                </div>
                                            </div>
                                            <div className="hidden w-40 shrink-0 sm:block">
                                                <p className="text-sm text-[#5B6475]"><b className="text-[#0F172A]">{t.people}</b>{capacity ? ` / ${capacity}` : ""} going</p>
                                                {pct !== null && (
                                                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#EBEFF5]">
                                                        <div className="h-full rounded-full bg-[#1E4FB4]" style={{ width: `${pct}%` }} />
                                                    </div>
                                                )}
                                                {t.unpaid_people ? <p className="mt-1 text-[11px] text-[#5B6475]">{t.unpaid_people} unpaid</p> : null}
                                            </div>
                                            <div className="hidden w-44 shrink-0 justify-end sm:flex"><StatusPill trip={t} /></div>
                                            <ChevronRight size={16} className="shrink-0 text-[#94A3B8]" />
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </section>
            </main>

            <AnimatePresence>
                {openId && <TripPanel key={openId} scheduleId={openId} onClose={() => setOpenId(null)} onChanged={load} />}
            </AnimatePresence>
        </div>
    );
}
