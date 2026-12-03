import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
    AlertTriangle, CalendarDays, Check, ChevronLeft, ChevronRight, Copy, Download, MapPin, MessageCircle,
    Phone, Printer, Save, Users, X,
} from "lucide-react";
import API from "../api";
import Navbar from "../components/Navbar/NavBar";
import {
    departureMessage, downloadRosterCsv, fmtDayTime, fmtTime, groupByPickup, missingDetails, parseDate,
    printTripSheet, tripDates, whatsappLink,
} from "./tripText";

/**
 * Trip calendar: every departure (event date) in a month. Open one to see who is
 * going by pickup point, fill in the trip details (coordinator, vehicle…),
 * download the roster and send the pre-departure message on WhatsApp.
 * Backend: GET /trips/calendar, GET /trips/{id}, PUT /trips/{id}/sheet, POST /trips/{id}/notified.
 */

const EASE = [0.16, 1, 0.3, 1];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const inputClass = "w-full rounded-xl border border-[#E3E8F0] bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-[#5B6475]/60 outline-none transition focus:border-[#1E4FB4] focus:ring-4 focus:ring-[#1E4FB4]/10";

const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const dayKey = (d) => `${monthKey(d)}-${String(d.getDate()).padStart(2, "0")}`;

function monthGrid(month) {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const start = new Date(first);
    start.setDate(1 - ((first.getDay() + 6) % 7)); // back to Monday
    return Array.from({ length: 42 }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        return d;
    });
}

function daysOf(trip) {
    const start = parseDate(trip.start_datetime);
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

function StatusDot({ trip }) {
    if (trip.people === 0) return <span className="h-2 w-2 shrink-0 rounded-full bg-[#CBD5E1]" title="No one booked yet" />;
    return trip.sheet_ready
        ? <span className="h-2 w-2 shrink-0 rounded-full bg-[#15803D]" title="Trip details ready" />
        : <span className="h-2 w-2 shrink-0 rounded-full bg-[#D97706]" title="Coordinator not added yet" />;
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

function TripDetailsForm({ trip, onSaved }) {
    const [form, setForm] = useState(() => ({ ...trip.sheet, pickup_notes: { ...(trip.sheet.pickup_notes || {}) } }));
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState(null);
    const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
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
                things_to_carry: form.things_to_carry || null,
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
                <h4 className="mb-3 text-sm font-semibold text-[#0F172A]">Coordinators</h4>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="Trip coordinator *"><input value={form.coordinator_name || ""} onChange={set("coordinator_name")} placeholder="Full name" className={inputClass} /></Field>
                    <Field label="Coordinator phone *"><input type="tel" value={form.coordinator_phone || ""} onChange={set("coordinator_phone")} placeholder="98765 43210" className={inputClass} /></Field>
                    <Field label="Co-coordinator"><input value={form.second_coordinator_name || ""} onChange={set("second_coordinator_name")} placeholder="Optional" className={inputClass} /></Field>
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
                            <Field key={p.pickup_uuid} label={`${fmtTime(p.pickup_datetime)} · ${p.pickup_point}${p.city_name ? `, ${p.city_name}` : ""}`}>
                                <input value={form.pickup_notes?.[p.pickup_uuid] || ""} onChange={setNote(p.pickup_uuid)} placeholder="e.g. Outside McDonald's, east exit" className={inputClass} />
                            </Field>
                        ))}
                    </div>
                </section>
            )}

            <section className="grid grid-cols-1 gap-3">
                <h4 className="text-sm font-semibold text-[#0F172A]">For customers</h4>
                <Field label="Things to carry"><textarea rows={3} value={form.things_to_carry || ""} onChange={set("things_to_carry")} placeholder={"2 litres of water, torch, rain jacket, ID card"} className={inputClass} /></Field>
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

function PeopleList({ trip, onToggleSent }) {
    const going = trip.roster.filter((r) => r.going);
    const unpaid = trip.roster.filter((r) => !r.going);
    const missing = missingDetails(trip);
    const sentCount = going.filter((r) => r.notified).length;

    if (!trip.roster.length) {
        return <div className="rounded-2xl border border-dashed border-[#E3E8F0] px-5 py-10 text-center text-sm text-[#5B6475]">No bookings for this date yet.</div>;
    }

    return (
        <div className="space-y-5">
            {missing.length > 0 && going.length > 0 && (
                <div className="flex gap-2.5 rounded-xl border border-[#D97706]/25 bg-[#FEF4E6] px-4 py-3 text-sm text-[#92400E]">
                    <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                    <span>Before sending messages, add the {missing.join(" and ")} in <b>Trip details</b>.</span>
                </div>
            )}
            {going.length > 0 && (
                <p className="text-xs text-[#5B6475]">Message sent to {sentCount} of {going.length} bookings. Tap <b>WhatsApp</b> to open a ready message, then tick it as sent.</p>
            )}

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
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm font-medium text-[#0F172A]">{r.name} <span className="font-normal text-[#5B6475]">× {r.people}</span></p>
                                        <p className="text-xs text-[#5B6475]">{r.phone ? <a href={`tel:${r.phone}`} className="hover:underline">{r.phone}</a> : "No phone"}{r.email ? ` · ${r.email}` : ""}</p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        {r.phone && (
                                            <a
                                                href={whatsappLink(r.phone, departureMessage(trip, r))}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E8F0] px-2.5 py-1.5 text-xs font-medium text-[#15803D] hover:bg-[#E9F6EF]"
                                            >
                                                <MessageCircle size={14} />WhatsApp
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

function GroupMessage({ trip }) {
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
            <button type="button" onClick={copy} className="inline-flex items-center gap-2 rounded-xl bg-[#0F3D91] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1E4FB4]">
                {copied ? <Check size={15} /> : <Copy size={15} />}{copied ? "Copied" : "Copy message"}
            </button>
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
        } catch {
            setTrip((t) => ({ ...t, roster: t.roster.map((r) => (r.booking_id === row.booking_id ? { ...r, notified: !next } : r)) }));
        }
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
                            <button type="button" onClick={() => downloadRosterCsv(trip)} disabled={!going} className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3E8F0] px-3 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F3F6FB] disabled:opacity-40"><Download size={15} />Roster (Excel)</button>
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
                            {tab === "people" && <PeopleList trip={trip} onToggleSent={toggleSent} />}
                            {tab === "details" && <TripDetailsForm key={trip.sheet.updated_at || "new"} trip={trip} onSaved={saved} />}
                            {tab === "message" && <GroupMessage trip={trip} />}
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
    const [openId, setOpenId] = useState(null);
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

    const byDay = useMemo(() => {
        const map = {};
        for (const t of departures) for (const k of daysOf(t)) (map[k] ||= []).push(t);
        return map;
    }, [departures]);

    const grid = useMemo(() => monthGrid(month), [month]);
    const todayKey = dayKey(new Date());
    const shift = (n) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1));
    const totalPeople = departures.reduce((s, t) => s + (t.people || 0), 0);
    const needsDetails = departures.filter((t) => t.people > 0 && !t.sheet_ready).length;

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

                <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[#5B6475]">
                    <span><b className="text-[#0F172A]">{departures.length}</b> departures</span>
                    <span><b className="text-[#0F172A]">{totalPeople}</b> people going</span>
                    {needsDetails > 0 && <span className="text-[#B45309]"><b>{needsDetails}</b> need a coordinator</span>}
                    <span className="ml-auto flex flex-wrap items-center gap-3 text-xs">
                        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#15803D]" />Details ready</span>
                        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#D97706]" />Needs coordinator</span>
                        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#CBD5E1]" />No bookings</span>
                    </span>
                </div>

                {error && <div className="mb-4 rounded-xl border border-[#C2362F]/20 bg-[#C2362F]/[0.06] px-4 py-3 text-sm text-[#C2362F]">{error}</div>}

                {/* Month grid (tablet and up) */}
                <div className={`hidden overflow-hidden rounded-2xl border border-[#E3E8F0] bg-white md:block ${loading ? "opacity-60" : ""}`}>
                    <div className="grid grid-cols-7 border-b border-[#E3E8F0] bg-[#F8FAFD] text-xs font-semibold text-[#5B6475]">
                        {WEEKDAYS.map((d) => <div key={d} className="px-2 py-2 text-center">{d}</div>)}
                    </div>
                    <div className="grid grid-cols-7">
                        {grid.map((d) => {
                            const key = dayKey(d);
                            const inMonth = d.getMonth() === month.getMonth();
                            const items = byDay[key] || [];
                            return (
                                <div key={key} className={`min-h-[7.5rem] border-b border-r border-[#EBEFF5] p-1.5 [&:nth-child(7n)]:border-r-0 ${inMonth ? "" : "bg-[#F8FAFD]/70"}`}>
                                    <div className={`mb-1 flex h-6 w-6 items-center justify-center rounded-full text-xs ${key === todayKey ? "bg-[#0F3D91] font-semibold text-white" : inMonth ? "text-[#0F172A]" : "text-[#94A3B8]"}`}>{d.getDate()}</div>
                                    <div className="space-y-1">
                                        {items.slice(0, 3).map((t) => {
                                            const starts = daysOf(t)[0] === key;
                                            return (
                                                <button
                                                    key={t.schedule_id}
                                                    type="button"
                                                    onClick={() => setOpenId(t.schedule_id)}
                                                    title={`${t.event_title} · ${t.people} going`}
                                                    className={`flex w-full items-center gap-1.5 rounded-lg px-1.5 py-1 text-left text-[11px] leading-tight transition-colors ${starts ? "bg-[#EAF0FB] text-[#0F172A] hover:bg-[#DCE6F8]" : "bg-[#F3F6FB] text-[#5B6475] hover:bg-[#EAF0FB]"}`}
                                                >
                                                    <StatusDot trip={t} />
                                                    <span className="min-w-0 flex-1 truncate font-medium">{t.event_title}</span>
                                                    {starts && <span className="shrink-0 text-[#5B6475]">{t.people}</span>}
                                                </button>
                                            );
                                        })}
                                        {items.length > 3 && <p className="px-1.5 text-[11px] text-[#5B6475]">+{items.length - 3} more</p>}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* Departure list (all sizes) */}
                <section className="mt-6">
                    <h2 className="mb-2 px-1 text-sm font-semibold text-[#0F172A]">Departures this month</h2>
                    {!loading && departures.length === 0 && !error && (
                        <div className="rounded-2xl border border-[#E3E8F0] bg-white px-5 py-10 text-center text-sm text-[#5B6475]">No trips scheduled in this month.</div>
                    )}
                    <ul className="divide-y divide-[#EBEFF5] overflow-hidden rounded-2xl border border-[#E3E8F0] bg-white">
                        {departures.map((t) => {
                            const capacity = t.max_participants ? Number(t.max_participants) : null;
                            return (
                                <li key={t.schedule_id}>
                                    <button type="button" onClick={() => setOpenId(t.schedule_id)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-[#F8FAFD] sm:px-5">
                                        <div className="w-14 shrink-0 rounded-xl bg-[#F3F6FB] py-1.5 text-center">
                                            <p className="text-[10px] font-semibold uppercase text-[#1E4FB4]">{parseDate(t.start_datetime)?.toLocaleDateString("en-IN", { month: "short" })}</p>
                                            <p className="text-lg font-semibold leading-tight text-[#0F172A]">{parseDate(t.start_datetime)?.getDate()}</p>
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-sm font-semibold text-[#0F172A]">{t.event_title}</p>
                                            <p className="text-xs text-[#5B6475]">{tripDates(t)}{t.coordinator_name ? ` · Coordinator: ${t.coordinator_name}` : ""}</p>
                                        </div>
                                        <div className="shrink-0 text-right">
                                            <p className="text-sm font-semibold text-[#0F172A]">{t.people}{capacity ? <span className="font-normal text-[#5B6475]">/{capacity}</span> : null}</p>
                                            <p className="text-[11px] text-[#5B6475]">going{t.unpaid_people ? ` · ${t.unpaid_people} unpaid` : ""}</p>
                                        </div>
                                        <StatusDot trip={t} />
                                        <ChevronRight size={16} className="shrink-0 text-[#94A3B8]" />
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </section>
            </main>

            <AnimatePresence>
                {openId && <TripPanel key={openId} scheduleId={openId} onClose={() => setOpenId(null)} onChanged={load} />}
            </AnimatePresence>
        </div>
    );
}
