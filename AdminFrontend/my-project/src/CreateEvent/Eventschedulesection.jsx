import { dayLabel, startsNightBefore } from "../utils/dayPlan";
import { useEffect, useRef, useState } from "react";
import API from "../api";
import { ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { Dialog } from "../components/AdminDialog";
import { btn, errorText } from "../components/adminUi";
import { Button, Problem, Tag } from "../components/page";
import { useFieldId } from "../components/fieldId";
import TagListInput from "./Taglistinput";
import NoteInput from "./NoteInput";

/**
 * Schedule = one departure date of an event.
 * The website shows a date only when its visibility is "active" and it has not ended yet.
 * Customers pick a pickup point and pay that pickup's price (plus any group discount).
 * The data sent to the backend is unchanged; only the form's layout and wording are simpler.
 */


const STATUS_CHOICES = [
    { value: "active", title: "Open for booking", text: "Shown on the website. Customers can book this date." },
    { value: "draft", title: "Hidden (draft)", text: "Not shown yet. Save now, finish later." },
    { value: "completed", title: "Finished", text: "This trip is done. Not shown." },
    { value: "cancelled", title: "Cancelled", text: "Not shown and can't be booked. If people have booked, use Cancel trip instead." },
];
const STATUS_LABELS = Object.fromEntries(STATUS_CHOICES.map((s) => [s.value, s.title]));

const inputClass =
    "w-full rounded-xl border border-[#E3E8F0] bg-white px-3.5 py-2.5 text-base text-[#0F172A] sm:text-sm placeholder:text-[#5B6475] outline-none transition focus:border-[#1E4FB4] focus:ring-4 focus:ring-[#1E4FB4]/10";
const textareaClass = inputClass + " resize-y min-h-[88px]";

function getAuthHeaders() {
    const token = localStorage.getItem("admin_token");
    return token ? { token } : {};
}

function emptyAddress() {
    return { street_address: "", area: "", city: "", state: "", pincode: "", google_map_url: "" };
}

function emptyDiscount() {
    return { type: "percentage", label: "", scope: "per_person", value: "", min_group_size: "" };
}

function emptyPickup(order) {
    return {
        pickup_uuid: crypto.randomUUID(),
        order_number: order,
        pickup_point: "",
        city_name: "",
        pickup_datetime: "",
        price_per_person: "",
        address: emptyAddress(),
        discounts: [],
        other_people: "",
    };
}

/* Vehicles per pickup. The server counts the seats (Backend/schedule/seats.py); these only explain them. */
const VEHICLES = [17, 20, 32, 40, 50];
const TEAM_SEATS = 2;
const hasVehicle = (p) => typeof p.own_vehicle === "boolean" ? p.own_vehicle : !`${p.city_name} ${p.pickup_point}`.toLowerCase().includes("base village");

const EMPTY_ITINERARY_DAY = (day = 1) => ({ day, title: "", description: "", note: "" });

// Schedule-specific itinerary editor. Keep the existing extra_options.itinerary API field
// so older schedules and backend contracts remain compatible.
function parseScheduleItinerary(value) {
    if (Array.isArray(value)) return value.map((item, index) => ({ ...EMPTY_ITINERARY_DAY(index + 1), ...(item || {}), day: index + 1 }));
    if (typeof value !== "string" || !value.trim()) return [EMPTY_ITINERARY_DAY()];
    try {
        const parsed = JSON.parse(value);
        if (Array.isArray(parsed)) return parsed.map((item, index) => ({ ...EMPTY_ITINERARY_DAY(index + 1), ...(item || {}), day: index + 1 }));
    } catch {
        // Preserve compatibility with older plain-text itinerary values.
    }
    return value.split(/[;\n]+/).map((line) => line.trim()).filter(Boolean).map((line, index) => ({ ...EMPTY_ITINERARY_DAY(index + 1), title: line }));
}
function emptyScheduleForm() {
    return {
        status: "active",
        basic_details: { start_datetime: "", end_datetime: "", duration_days: "", timezone: "Asia/Kolkata" },
        capacity_pricing: { base_price_per_person: "", max_participants: "", seats_available: "", team_seats: TEAM_SEATS, currency: "INR" },
        extra_options: { inclusions: [], exclusions: [], custom_notes: "", itinerary: "" },
        pickups: [],
    };
}

/** Calendar days from start to end, counting both days ("Sat → Sun" = 2). */
function daysBetween(start, end) {
    const a = new Date(start);
    const b = new Date(end);
    if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime()) || b < a) return "";
    const dayA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
    const dayB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
    return String(Math.round((dayB - dayA) / 86400000) + 1);
}

function Field({ label, hint, required, full, children }) {
    const [id, inside] = useFieldId(children);
    return (
        <div className={full ? "md:col-span-2" : ""}>
            {label && (
                <label htmlFor={id} className="mb-2 block text-sm font-medium text-[#0F172A]">
                    {label}
                    {required && <span className="ml-0.5 text-[#B42318]">*</span>}
                </label>
            )}
            {inside}
            {hint && <p className="mt-1.5 text-xs leading-5 text-[#5B6475]">{hint}</p>}
        </div>
    );
}

function Step({ step, title, description, optional, children }) {
    return (
        <section className="rounded-2xl border border-[#E3E8F0] bg-white p-5 md:p-6">
            <div className="mb-5 flex items-start gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EAF0FB] text-sm font-semibold text-[#0F3D91]">
                    {step}
                </span>
                <div>
                    <h4 className="flex flex-wrap items-center gap-2 text-base font-semibold text-[#0F172A]">
                        {title}
                        {optional && (
                            <span className="rounded-full bg-[#F3F6FB] px-2 py-0.5 text-[11px] font-medium text-[#5B6475]">Optional</span>
                        )}
                    </h4>
                    {description && <p className="mt-1 text-sm leading-6 text-[#5B6475]">{description}</p>}
                </div>
            </div>
            {children}
        </section>
    );
}

/** Plain sentence for a discount, e.g. "10% off when 4 or more people book". */
function describeDiscount(d) {
    const value = Number(d.value) || 0;
    if (!value) return "";
    const amount = d.type === "percentage"
        ? `${value}% off`
        : `₹${value.toLocaleString("en-IN")} off ${d.scope === "per_person" ? "for each person" : "the whole booking"}`;
    const min = Number(d.min_group_size) || 0;
    return min > 1 ? `${amount} when ${min} or more people book together` : `${amount} on every booking`;
}

/* ---------- Pickup + discount editing (used inside the form) ---------- */

function DiscountRow({ discount, onChange, onRemove }) {
    const set = (key) => (e) => onChange({ ...discount, [key]: e.target.value });
    const summary = describeDiscount(discount);
    return (
        <div className="rounded-xl border border-[#E3E8F0] bg-[#F8FAFD] p-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <Field label="Name">
                    <input value={discount.label} onChange={set("label")} placeholder="Group discount" className={inputClass} />
                </Field>
                <Field label="Discount">
                    <div className="flex gap-2">
                        <input type="number" min="0" value={discount.value} onChange={set("value")} placeholder="10" className={inputClass} />
                        <select value={discount.type} onChange={set("type")} className={`${inputClass} w-28 shrink-0`} aria-label="Discount kind">
                            <option value="percentage">% off</option>
                            <option value="fixed">₹ off</option>
                        </select>
                    </div>
                </Field>
                <Field label="Min. people">
                    <input type="number" min="0" value={discount.min_group_size} onChange={set("min_group_size")} placeholder="4" className={inputClass} />
                </Field>
                <Field label="₹ off applies to">
                    <select value={discount.scope} onChange={set("scope")} className={inputClass} disabled={discount.type === "percentage"} title={discount.type === "percentage" ? "Not needed for % discounts" : undefined}>
                        <option value="per_person">Each person</option>
                        <option value="total_amount">Whole booking</option>
                    </select>
                </Field>
            </div>
            <div className="mt-2 flex items-center justify-between gap-3">
                <p className="text-xs text-[#15803D]">{summary}</p>
                <button type="button" onClick={onRemove} className="shrink-0 text-xs font-medium text-[#B42318] hover:underline">
                    Remove discount
                </button>
            </div>
        </div>
    );
}

function PickupCard({ pickup, index, onChange, onRemove }) {
    const set = (key) => (e) => onChange({ ...pickup, [key]: e.target.value });
    const setAddr = (key) => (e) =>
        onChange({ ...pickup, address: { ...pickup.address, [key]: e.target.value } });

    const setDiscounts = (discounts) => onChange({ ...pickup, discounts });
    const updateDiscount = (i, d) => {
        const next = [...pickup.discounts];
        next[i] = d;
        setDiscounts(next);
    };
    const removeDiscount = (i) => setDiscounts(pickup.discounts.filter((_, idx) => idx !== i));
    const addDiscount = () => setDiscounts([...pickup.discounts, emptyDiscount()]);
    const hasAddress = Object.values(pickup.address || {}).some((v) => String(v || "").trim());

    return (
        <div className="rounded-2xl border border-[#E3E8F0] p-4 md:p-5">
            <div className="mb-4 flex items-center justify-between">
                <p className="text-sm font-semibold text-[#0F172A]">Pickup {index + 1}</p>
                <button type="button" onClick={onRemove} className="text-xs font-medium text-[#B42318] hover:underline">
                    Remove pickup
                </button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field label="Pickup point" hint="Where customers get on, e.g. a station or landmark.">
                    <input value={pickup.pickup_point} onChange={set("pickup_point")} placeholder="Dadar Station (East)" className={inputClass} />
                </Field>
                <Field label="City">
                    <input value={pickup.city_name} onChange={set("city_name")} placeholder="Mumbai" className={inputClass} />
                </Field>
                <Field label="Pickup date & time" hint="Can be the night before the trip, e.g. 10:00 pm the previous day. Customers see this date and time. Booking from this pickup closes 1 hour before it. For a base village, put the time the group leaves there.">
                    <input type="datetime-local" value={pickup.pickup_datetime} onChange={set("pickup_datetime")} className={inputClass} />
                </Field>
                <Field label="Price per person (₹)" hint="The price customers pay from this pickup. The lowest one shows on the event card.">
                    <input type="number" min="0" value={pickup.price_per_person} onChange={set("price_per_person")} placeholder="1499" className={inputClass} />
                </Field>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                <label className="flex items-start gap-3 rounded-xl border border-[#E3E8F0] px-4 py-3">
                    <input type="checkbox" checked={hasVehicle(pickup)} onChange={(e) => onChange({ ...pickup, own_vehicle: e.target.checked })} className="mt-1 h-4 w-4 accent-[#1E4FB4]" />
                    <span>
                        <span className="block text-sm font-medium text-[#0F172A]">Our vehicle goes from here</span>
                        <span className="mt-0.5 block text-xs leading-5 text-[#5B6475]">{hasVehicle(pickup) ? "Seats follow the vehicle size." : "People come on their own, so there is no seat limit here."}</span>
                    </span>
                </label>
                {hasVehicle(pickup) && (
                    <Field label="Seats sold outside the website" hint="Only for people who are not in Bookings. Leave empty if there are none.">
                        <input type="number" min="0" value={pickup.other_people} onChange={set("other_people")} placeholder="0" className={inputClass} />
                    </Field>
                )}
            </div>

            <details className="group mt-4 rounded-xl border border-[#E3E8F0]" open={hasAddress || undefined}>
                <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium text-[#0F172A] marker:hidden">
                    <span className="mr-1 inline-block transition-transform group-open:rotate-90">›</span>
                    Address & map link <span className="font-normal text-[#5B6475]">(optional)</span>
                </summary>
                <div className="grid grid-cols-1 gap-3 border-t border-[#E3E8F0] p-4 md:grid-cols-3">
                    <input value={pickup.address.street_address} onChange={setAddr("street_address")} placeholder="Street address" className={`md:col-span-3 ${inputClass}`} />
                    <input value={pickup.address.area} onChange={setAddr("area")} placeholder="Area" className={inputClass} />
                    <input value={pickup.address.city} onChange={setAddr("city")} placeholder="City" className={inputClass} />
                    <input value={pickup.address.state} onChange={setAddr("state")} placeholder="State" className={inputClass} />
                    <input value={pickup.address.pincode} onChange={setAddr("pincode")} placeholder="Pincode" className={inputClass} />
                    <input value={pickup.address.google_map_url} onChange={setAddr("google_map_url")} placeholder="Google Maps link (customers can open it)" className={`md:col-span-2 ${inputClass}`} />
                </div>
            </details>

            <div className="mt-4">
                <div className="mb-2 flex items-center justify-between">
                    <p className="text-sm font-medium text-[#0F172A]">
                        Group discounts <span className="font-normal text-[#5B6475]">(optional)</span>
                    </p>
                    <button type="button" onClick={addDiscount} className="text-xs font-medium text-[#1E4FB4] hover:underline">
                        + Add discount
                    </button>
                </div>
                {pickup.discounts.length === 0 && (
                    <p className="text-xs text-[#5B6475]">No discount. When a group qualifies for several, the website gives the biggest one.</p>
                )}
                <div className="space-y-2">
                    {pickup.discounts.map((d, i) => (
                        <DiscountRow key={i} discount={d} onChange={(next) => updateDiscount(i, next)} onRemove={() => removeDiscount(i)} />
                    ))}
                </div>
            </div>
        </div>
    );
}

/* ---------- Schedule form ---------- */

function toDateTimeInput(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value).slice(0, 16);
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
}

function formFromSchedule(schedule) {
    const data = schedule?.schedule_data || {};
    const basic = data.basic_details || {};
    const capacity = data.capacity_pricing || {};
    const extra = data.extra_options || {};
    return {
        status: schedule?.status || "active",
        basic_details: { ...emptyScheduleForm().basic_details, ...basic, start_datetime: toDateTimeInput(basic.start_datetime), end_datetime: toDateTimeInput(basic.end_datetime), duration_days: basic.duration_days ?? "" },
        capacity_pricing: { ...emptyScheduleForm().capacity_pricing, ...capacity, base_price_per_person: capacity.base_price_per_person ?? "", max_participants: capacity.max_participants ?? "", seats_available: capacity.seats_available ?? "" },
        extra_options: { ...emptyScheduleForm().extra_options, ...extra, inclusions: Array.isArray(extra.inclusions) ? extra.inclusions : [], exclusions: Array.isArray(extra.exclusions) ? extra.exclusions : [], itinerary: extra.itinerary || "" },
        pickups: Array.isArray(data.pickups) ? data.pickups.map((pickup, index) => ({
            ...emptyPickup(index + 1), ...pickup, pickup_datetime: toDateTimeInput(pickup.pickup_datetime), price_per_person: pickup.price_per_person ?? "", other_people: pickup.other_people || "",
            address: { ...emptyAddress(), ...(pickup.address || {}) },
            discounts: Array.isArray(pickup.discounts) ? pickup.discounts.map(discount => ({ ...emptyDiscount(), ...discount, value: discount.value ?? "", min_group_size: discount.min_group_size ?? "" })) : [],
        })) : [],
    };
}

/** What the backend stores for one date. */
function buildPayload(form, eventId, scheduleId) {
    return {
        event_id: eventId,
        schedule_id: scheduleId || crypto.randomUUID(),
        status: form.status,
        schedule_data: {
            basic_details: {
                ...form.basic_details,
                duration_days: Number(form.basic_details.duration_days) || 0,
            },
            capacity_pricing: {
                currency: form.capacity_pricing.currency,
                team_seats: Math.min(Math.max(Math.round(Number(form.capacity_pricing.team_seats)) || 0, 0), VEHICLES[0] - 1),
                seats_available: Number(form.capacity_pricing.seats_available) || 0,
                max_participants: Number(form.capacity_pricing.max_participants) || 0,
                base_price_per_person: Number(form.capacity_pricing.base_price_per_person) || 0,
            },
            // Store only completed itinerary days; an empty departure itinerary stays empty
            // so legacy events can continue using their general itinerary as a fallback.
            extra_options: {
                ...form.extra_options,
                itinerary: (() => {
                    const all = parseScheduleItinerary(form.extra_options.itinerary)
                        .map((day) => ({ day: day.day, title: (day.title || "").trim(), description: (day.description || "").trim(), note: (day.note || "").trim() }));
                    // Only notes: they go with the same days of the event's main plan, so empty days are kept.
                    const notesOnly = !all.some((day) => day.title || day.description);
                    const days = notesOnly
                        ? (all.some((day) => day.note) ? all : [])
                        : all.filter((day) => day.title || day.description || day.note).map((day, index) => ({ ...day, day: index + 1 }));
                    return days.length ? JSON.stringify(days) : "";
                })(),
            },
            pickups: form.pickups.map((p, i) => ({
                ...p,
                order_number: i + 1,
                price_per_person: Number(p.price_per_person) || 0,
                own_vehicle: hasVehicle(p),
                other_people: Math.max(Math.round(Number(p.other_people)) || 0, 0),
                discounts: p.discounts.map((d) => ({
                    ...d,
                    value: Number(d.value) || 0,
                    min_group_size: Number(d.min_group_size) || 0,
                })),
            })),
        },
    };
}

/* ---------- Add another date: copy the last one, only the date changes ---------- */

const dayOf = (value) => String(value || "").slice(0, 10);
const dayNumber = (day) => {
    const [y, m, d] = day.split("-").map(Number);
    return Date.UTC(y, m - 1, d) / 86400000;
};
/** Move "2026-12-19T22:00" by whole days, keeping its time. */
function shiftDays(value, days) {
    if (!value) return "";
    return new Date((dayNumber(dayOf(value)) + days) * 86400000).toISOString().slice(0, 10) + value.slice(10);
}

/**
 * The same trip starting on another day: pickups, end, prices, discounts and plan
 * stay the same, and every time moves by the same number of days (so a pickup the
 * night before stays the night before). All seats are open again.
 */
function copyForDate(source, day) {
    const form = formFromSchedule(source);
    const days = dayNumber(day) - dayNumber(dayOf(form.basic_details.start_datetime));
    return {
        ...form,
        status: "active",
        basic_details: {
            ...form.basic_details,
            start_datetime: shiftDays(form.basic_details.start_datetime, days),
            end_datetime: shiftDays(form.basic_details.end_datetime, days),
        },
        capacity_pricing: {
            ...form.capacity_pricing,
            seats_available: Number(form.capacity_pricing.max_participants) || form.capacity_pricing.seats_available,
        },
        pickups: form.pickups.map((p) => ({ ...p, pickup_uuid: crypto.randomUUID(), other_people: "", pickup_datetime: shiftDays(p.pickup_datetime, days) })),
    };
}

const startOf = (s) => String(s.schedule_data?.basic_details?.start_datetime || "");
const showDay = (value) => new Date(value).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const showTime = (value) => new Date(value).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
/** Booking from a pickup closes 1 hour before it leaves (same rule: Backend/schedule/booking_window.py). */
const closesText = (start, pickup) => {
    const trip = new Date(start).getTime();
    const leaves = new Date(pickup).getTime();
    if (!Number.isFinite(trip)) return "";
    const at = Number.isFinite(leaves) && leaves >= trip - 72 * 3_600_000 ? Math.min(leaves, trip) : trip;
    return `Booking ${Date.now() >= at - 3_600_000 ? "closed" : "closes"} ${showTime(at - 3_600_000)}`;
};
/** "17 seater, 5 booked, 10 seats left. Changes to a 20 seater at 12 people." */
const vehicleText = (p) => {
    if (!("room" in p)) return "";
    const people = (p.people || 0) + (Number(p.other_people) || 0);
    if (!p.vehicle_seats) return `No vehicle, ${people} booked, no seat limit`;
    const next = VEHICLES[VEHICLES.indexOf(p.vehicle_seats) + 1];
    const now = `${p.vehicle_seats} seater, ${people} booked, ${p.seats_left} ${p.seats_left === 1 ? "seat" : "seats"} left.`;
    return next ? `${now} Changes to a ${next} seater at ${p.grows_at} people.` : `${now} This is the biggest vehicle.`;
};
const rupees = (value) => `₹${(Number(value) || 0).toLocaleString("en-IN")}`;

/** When a pickup is, compared with the trip's start. */
function pickupNote(start, pickup) {
    const diff = dayNumber(dayOf(start)) - dayNumber(dayOf(pickup));
    return diff === 0 ? "same day" : diff === 1 ? "day before" : diff > 1 ? `${diff} days before` : "after the start";
}

/** The same box in another page (the Dashboard): it loads the trip's dates itself. `pageLink`: the event's page. */
export function QuickDate({ eventId, pageLink, onCancel, onSaved }) {
    const [schedules, setSchedules] = useState(null);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;
        API.get(`/event-schedules/by-event/${eventId}`, { headers: getAuthHeaders() })
            .then(({ data }) => { if (active) setSchedules((Array.isArray(data) ? data : [data]).filter(startOf)); })
            .catch((err) => { if (active) setError(errorText(err, "Couldn't load this trip's dates. Please try again.")); });
        return () => { active = false; };
    }, [eventId]);

    if (error || schedules?.length === 0) {
        return (
            <p role={error ? "alert" : undefined} className="text-sm text-[#B42318]">
                {error || "There is no earlier date to copy."} <a href={pageLink} className="font-medium text-[#1E4FB4] hover:underline">Open the event</a>
            </p>
        );
    }
    if (!schedules) return <div role="status" aria-label="Loading" className="h-24 animate-pulse rounded-xl bg-[#EEF2F6]" />;
    return <QuickDateForm eventId={eventId} schedules={schedules} pageLink={pageLink} onCancel={onCancel} onSaved={onSaved} />;
}

function QuickDateForm({ eventId, schedules, pageLink = null, onCancel, onEdit, onBlank, onSaved }) {
    const small = Boolean(pageLink); // inside a card of the Dashboard
    const dateBox = useRef(null);
    // The calendar opens by itself where the browser allows it.
    useEffect(() => { if (small) try { dateBox.current?.showPicker?.(); } catch { /* the box is there to tap */ } }, [small]);
    // Dates that can be copied, latest first; open ones before hidden or cancelled ones.
    const sources = schedules.filter(startOf).sort((a, b) =>
        (b.status === "active") - (a.status === "active") || startOf(b).localeCompare(startOf(a)));
    const [sourceId, setSourceId] = useState(sources[0].id);
    const [day, setDay] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [today] = useState(() => toDateTimeInput(new Date()).slice(0, 10));

    const source = sources.find((s) => s.id === sourceId) || sources[0];
    const complete = /^\d{4}-\d\d-\d\d$/.test(day);
    const past = complete && day < today;
    const taken = complete && schedules.some((s) => dayOf(startOf(s)) === day && s.status !== "cancelled");
    const ready = complete && !past && !taken;
    const copy = complete && !past ? copyForDate(source, day) : null;

    const save = async (e) => {
        e.preventDefault();
        if (!ready || saving) return;
        setSaving(true);
        setError("");
        try {
            const res = await API.post("/event-schedules/", buildPayload(copy, eventId), { headers: getAuthHeaders() });
            onSaved(res.data);
        } catch (err) {
            const detail = err.readableMessage || err.response?.data?.detail;
            setError(typeof detail === "string" ? detail : "Couldn't save the date. Please try again.");
            setSaving(false);
        }
    };

    return (
        <form onSubmit={save} className={small ? "rounded-xl border border-[#1E4FB4]/30 bg-[#F8FAFD] p-3" : "mb-5 rounded-2xl border border-[#1E4FB4]/30 bg-[#F8FAFD] p-4 md:p-5"}>
            {!small && (
                <>
                    <h4 className="text-base font-semibold text-[#0F172A]">Add another date</h4>
                    <p className="mt-0.5 text-sm text-[#5B6475]">Choose the new date. Pickups, prices and everything else are copied.</p>
                </>
            )}

            <div className={`grid grid-cols-1 ${small ? "gap-3" : "mt-4 gap-4 md:grid-cols-2"}`}>
                <Field label="New trip date" required>
                    <input ref={dateBox} type="date" min={today} value={day} onChange={(e) => setDay(e.target.value)} className={inputClass} aria-label="New trip date" autoFocus />
                </Field>
                {sources.length > 1 ? (
                    <Field label="Copy details from">
                        <select value={sourceId} onChange={(e) => setSourceId(Number(e.target.value))} className={inputClass} aria-label="Copy details from">
                            {sources.map((s) => (
                                <option key={s.id} value={s.id}>
                                    {showDay(startOf(s))}{s.status === "active" ? "" : ` (${STATUS_LABELS[s.status] || s.status})`}
                                </option>
                            ))}
                        </select>
                    </Field>
                ) : (
                    <p className={`text-sm text-[#5B6475] ${small ? "" : "self-end pb-2.5"}`}>Copied from {showDay(startOf(source))}</p>
                )}
            </div>

            {past && <p role="alert" className="mt-3 text-sm text-[#B42318]">This date has passed. Choose a coming date.</p>}
            {taken && !past && <p role="alert" className="mt-3 text-sm text-[#B42318]">This event already has {showDay(day)}. Choose another date{small ? "" : ", or edit that one below"}.</p>}

            {copy && !taken && (
                <div className="mt-4 rounded-xl border border-[#E3E8F0] bg-white p-4">
                    <dl className={`grid grid-cols-2 gap-x-4 gap-y-3 text-sm ${small ? "" : "md:grid-cols-4"}`}>
                        {[
                            ["Starts", showTime(copy.basic_details.start_datetime)],
                            ["Ends", copy.basic_details.end_datetime ? showTime(copy.basic_details.end_datetime) : "—"],
                            ["Vehicle", copy.pickups.some(hasVehicle) ? `${VEHICLES[0]} seater per pickup` : "—"],
                            ["Starting price", rupees(copy.capacity_pricing.base_price_per_person)],
                        ].map(([label, value]) => (
                            <div key={label}>
                                <dt className="text-xs text-[#5B6475]">{label}</dt>
                                <dd className="mt-0.5 font-medium text-[#0F172A]">{value}</dd>
                            </div>
                        ))}
                    </dl>
                    <p className="mt-4 text-xs text-[#5B6475]">Pickups</p>
                    {copy.pickups.length === 0 && <p className="mt-1 text-sm text-[#B45309]">No pickup points to copy. {small ? "Open the event" : "Use “Edit details”"} to add one, or customers can't book.</p>}
                    <ul className="mt-1 divide-y divide-[#E3E8F0]">
                        {copy.pickups.map((p) => (
                            <li key={p.pickup_uuid} className="flex items-start justify-between gap-3 py-2 text-sm">
                                <span className="min-w-0">
                                    <span className="block font-medium text-[#0F172A]">{[p.pickup_point, p.city_name].filter(Boolean).join(", ")}</span>
                                    <span className="block text-xs text-[#5B6475]">
                                        {p.pickup_datetime ? `${showTime(p.pickup_datetime)} (${pickupNote(copy.basic_details.start_datetime, p.pickup_datetime)})` : "No pickup time"}
                                    </span>
                                </span>
                                <span className="shrink-0 font-medium text-[#0F172A]">{rupees(p.price_per_person)}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {error && <p role="alert" className="mt-3 text-sm text-[#B42318]">{error}</p>}

            <div className="mt-4 flex flex-wrap items-center gap-2">
                <button type="submit" disabled={!ready || saving} className="rounded-xl bg-[#0F3D91] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1E4FB4] disabled:opacity-50">
                    {saving ? "Saving…" : "Save date"}
                </button>
                {!small && <button type="button" disabled={!ready || saving} onClick={() => onEdit(copy)} className="rounded-xl border border-[#E3E8F0] bg-white px-4 py-2.5 text-sm font-medium text-[#0F172A] transition-colors hover:bg-[#0F3D91]/[0.04] disabled:opacity-50">
                    Edit details
                </button>}
                <button type="button" onClick={onCancel} className="px-3 py-2.5 text-sm font-medium text-[#5B6475] hover:text-[#B42318]">Cancel</button>
                {small
                    ? <a href={pageLink} className="ml-auto py-2.5 text-xs font-medium text-[#1E4FB4] hover:underline">Open the event</a>
                    : <button type="button" onClick={onBlank} className="ml-auto py-2.5 text-xs font-medium text-[#1E4FB4] hover:underline">Start with an empty form</button>}
            </div>
            <p className="mt-2 text-xs text-[#5B6475]">“Save date” opens it for booking on the website straight away.</p>
        </form>
    );
}

// `initial` is a filled-in form for a new date (copied from another one).
function ScheduleForm({ onCancel, onSaved, eventId, trip = null, schedule = null, initial = null }) {
    const [form, setForm] = useState(() => initial || formFromSchedule(schedule));
    const top = useRef(null);
    // The form opens below the list of dates: bring it into view.
    useEffect(() => { top.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, []);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [openedAt] = useState(() => Date.now());

    const setBasic = (key) => (e) =>
        setForm((f) => {
            const basic = { ...f.basic_details, [key]: e.target.value };
            // Fill "number of days" from the dates when it is still empty.
            if ((key === "start_datetime" || key === "end_datetime") && String(basic.duration_days ?? "") === "") {
                basic.duration_days = daysBetween(basic.start_datetime, basic.end_datetime);
            }
            return { ...f, basic_details: basic };
        });
    const setCapacity = (key) => (e) =>
        setForm((f) => ({ ...f, capacity_pricing: { ...f.capacity_pricing, [key]: e.target.value } }));
    const setExtra = (key) => (e) =>
        setForm((f) => ({ ...f, extra_options: { ...f.extra_options, [key]: e.target.value } }));
    const setExtraList = (key) => (values) =>
        setForm((f) => ({ ...f, extra_options: { ...f.extra_options, [key]: values } }));
    const setItinerary = (days) => setExtra("itinerary")({ target: { value: JSON.stringify(days) } });

    // A new pickup starts with the trip's start time and starting price, ready to adjust.
    const addPickup = () =>
        setForm((f) => ({
            ...f,
            pickups: [...f.pickups, {
                ...emptyPickup(f.pickups.length + 1),
                pickup_datetime: f.basic_details.start_datetime || "",
                price_per_person: f.capacity_pricing.base_price_per_person ?? "",
            }],
        }));
    const updatePickup = (i, next) =>
        setForm((f) => {
            const pickups = [...f.pickups];
            pickups[i] = next;
            return { ...f, pickups };
        });
    const removePickup = (i) =>
        setForm((f) => ({ ...f, pickups: f.pickups.filter((_, idx) => idx !== i) }));

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");
        setSubmitting(true);

        const startTime = new Date(form.basic_details.start_datetime).getTime();
        const endTime = new Date(form.basic_details.end_datetime).getTime();
        if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime < startTime) {
            setError("Please enter a valid start and end date/time. The end must be on or after the start.");
            setSubmitting(false);
            return;
        }

        const payload = buildPayload(form, eventId, schedule?.schedule_id);
        // Seats as they were when this form opened, so saving doesn't undo bookings made since.
        const seatsSeen = schedule?.schedule_data?.capacity_pricing?.seats_available;
        if (Number.isInteger(seatsSeen)) payload.seats_seen = seatsSeen;

        try {
            const res = schedule?.id
                ? await API.put(`/event-schedules/${schedule.id}`, payload, { headers: getAuthHeaders() })
                : await API.post("/event-schedules/", payload, { headers: getAuthHeaders() });
            onSaved(res.data);
        } catch (err) {
            setError(
                err.readableMessage ||
                err.response?.data?.detail ||
                err.response?.data?.message ||
                "Couldn't save the schedule. Check the fields and try again."
            );
            setSubmitting(false);
        }
    };

    const status = String(form.status || "").toLowerCase();
    const statusChoices = STATUS_CHOICES.some((s) => s.value === status) || !form.status
        ? STATUS_CHOICES
        : [...STATUS_CHOICES, { value: form.status, title: form.status, text: "Saved earlier with this value. Not shown on the website." }];
    const itineraryDays = parseScheduleItinerary(form.extra_options.itinerary);
    // The days are called what customers see. With only notes, they belong to the event's main plan.
    const mainDays = parseScheduleItinerary(trip?.itinerary);
    const ownPlan = itineraryDays.some((day) => day.title || day.description);
    const nightBefore = startsNightBefore(ownPlan ? itineraryDays : mainDays, trip, mainDays);
    const hasExtras = form.extra_options.inclusions.length > 0 || form.extra_options.exclusions.length > 0 || String(form.extra_options.custom_notes || "").trim();
    const endsInPast = Number.isFinite(new Date(form.basic_details.end_datetime).getTime()) && new Date(form.basic_details.end_datetime).getTime() < openedAt;

    return (
        <form ref={top} onSubmit={handleSubmit} className="scroll-mt-20 mt-2 space-y-4 border-t border-[#E3E8F0] pt-6">
            <div>
                <h4 className="text-base font-semibold text-[#0F172A]">{schedule ? "Edit this date" : "Add a new date"}</h4>
                <p className="mt-0.5 text-sm text-[#5B6475]">One schedule = one departure. Add another schedule for each new date.</p>
            </div>

            {error && (
                <div className="rounded-xl border border-[#B42318]/20 bg-[#FDECEA] px-4 py-3">
                    <p className="text-sm text-[#B42318]">
                        {typeof error === "string" ? error : JSON.stringify(error)}
                    </p>
                </div>
            )}

            <Step step={1} title="Dates" description="When this trip starts and ends.">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <Field label="Starts" required>
                        <input type="datetime-local" value={form.basic_details.start_datetime} onChange={setBasic("start_datetime")} className={inputClass} />
                    </Field>
                    <Field label="Ends" required hint={endsInPast ? "This date has passed, so the website no longer shows it." : "The website hides the date after it ends."}>
                        <input type="datetime-local" value={form.basic_details.end_datetime} onChange={setBasic("end_datetime")} className={inputClass} />
                    </Field>
                    <Field label="Number of days" hint="Filled from the dates. Shown on the event page.">
                        <input type="number" min="0" value={form.basic_details.duration_days} onChange={setBasic("duration_days")} className={inputClass} />
                    </Field>
                </div>
            </Step>

            <Step step={2} title="Show on website?" description="Only “Open for booking” dates appear on the event page and can be booked.">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {statusChoices.map((choice) => {
                        const selected = status === String(choice.value).toLowerCase();
                        return (
                            <button
                                key={choice.value}
                                type="button"
                                onClick={() => setForm((f) => ({ ...f, status: choice.value }))}
                                aria-pressed={selected}
                                className={`rounded-xl border px-4 py-3 text-left transition ${selected
                                    ? "border-[#1E4FB4] bg-[#EAF0FB] ring-2 ring-[#1E4FB4]/15"
                                    : "border-[#E3E8F0] bg-white hover:border-[#1E4FB4]/40"}`}
                            >
                                <span className="block text-sm font-semibold text-[#0F172A]">{choice.title}</span>
                                <span className="mt-0.5 block text-xs leading-5 text-[#5B6475]">{choice.text}</span>
                            </button>
                        );
                    })}
                </div>
            </Step>

            <Step step={3} title="Seats & starting price">
                <p className="mb-4 rounded-xl bg-[#F3F6FB] px-4 py-3 text-sm leading-6 text-[#334155]">
                    Seats are counted for you. Each pickup starts with a {VEHICLES[0]} seater. When it is 80% full, it changes to a {VEHICLES.slice(1, -1).join(", ")} and then {VEHICLES.at(-1)} seater.
                </p>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <Field label="Team seats in each vehicle" hint={`For your leaders. Customers can book the other seats: ${VEHICLES[0] - (Number(form.capacity_pricing.team_seats) || 0)} in a ${VEHICLES[0]} seater.`}>
                        <input type="number" min="0" max={VEHICLES[0] - 1} value={form.capacity_pricing.team_seats} onChange={setCapacity("team_seats")} className={inputClass} />
                    </Field>
                    <Field label="Starting price per person (₹)" hint="New pickups start with this price. Customers pay the pickup price.">
                        <input type="number" min="0" value={form.capacity_pricing.base_price_per_person} onChange={setCapacity("base_price_per_person")} placeholder="1499" className={inputClass} />
                    </Field>
                </div>
            </Step>

            <Step step={4} title="Pickup points & prices" description="Customers choose one pickup when booking and pay its price.">
                {form.pickups.length === 0 && (
                    <div className="mb-4 rounded-xl border border-[#E3E8F0] bg-[#FEF4E6] px-4 py-3 text-sm text-[#B45309]">
                        Add at least one pickup point. Without one, customers can't pick a price, and no price shows on the event card.
                    </div>
                )}
                <div className="space-y-4">
                    {form.pickups.map((p, i) => (
                        <PickupCard key={p.pickup_uuid} pickup={p} index={i} onChange={(next) => updatePickup(i, next)} onRemove={() => removePickup(i)} />
                    ))}
                </div>
                <button
                    type="button"
                    onClick={addPickup}
                    className="mt-4 w-full rounded-xl border border-dashed border-[#1E4FB4]/40 px-4 py-3 text-sm font-medium text-[#1E4FB4] transition hover:bg-[#1E4FB4]/[0.05]"
                >
                    + Add pickup point
                </button>
            </Step>

            <Step step={5} title="Day-by-day plan for this date" optional description="Leave empty to use the event's main day-by-day plan. If you fill only a note, it is added to the main plan for this date. Fill titles and details only if this date's plan is different.">
                <div className="space-y-3">
                    {itineraryDays.map((day, index, days) => (
                        <div key={index} className="rounded-xl border border-[#E3E8F0] bg-[#F8FAFD] p-3 md:p-4">
                            <div className="mb-3 flex items-center justify-between">
                                <span className="text-sm font-semibold text-[#0F3D91]">{dayLabel(index, nightBefore, trip)}</span>
                                <button type="button" disabled={days.length === 1} onClick={() => setItinerary(days.filter((_, dayIndex) => dayIndex !== index).map((item, dayIndex) => ({ ...item, day: dayIndex + 1 })))} className="text-xs font-medium text-[#B42318] disabled:cursor-not-allowed disabled:opacity-40">Remove day</button>
                            </div>
                            <div className="space-y-3">
                                <input value={day.title || ""} onChange={(event) => setItinerary(days.map((item, dayIndex) => dayIndex === index ? { ...item, title: event.target.value } : item))} placeholder="Day title (e.g. Trek begins)" className={inputClass} />
                                <textarea value={day.description || ""} onChange={(event) => setItinerary(days.map((item, dayIndex) => dayIndex === index ? { ...item, description: event.target.value } : item))} placeholder="Timings, activities, meals and travel for this day..." className={textareaClass} />
                                <NoteInput label={`Note for ${dayLabel(index, nightBefore, trip).replace(/^[DN]/, (letter) => letter.toLowerCase())}`} placeholder="Carry a torch, the trek starts in the dark." value={day.note} onChange={(note) => setItinerary(days.map((item, dayIndex) => dayIndex === index ? { ...item, note } : item))} />
                            </div>
                        </div>
                    ))}
                </div>
                <button type="button" onClick={() => setItinerary([...itineraryDays, EMPTY_ITINERARY_DAY(itineraryDays.length + 1)])} className="mt-3 rounded-xl border border-[#1E4FB4]/40 px-3 py-2 text-xs font-medium text-[#173E8C] hover:bg-[#1E4FB4]/[0.08]">+ Add day</button>
            </Step>

            <details className="group rounded-2xl border border-[#E3E8F0] bg-white" open={hasExtras || undefined}>
                <summary className="cursor-pointer list-none p-5 md:px-6 marker:hidden">
                    <span className="flex items-start gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EAF0FB] text-sm font-semibold text-[#0F3D91]">6</span>
                        <span>
                            <span className="flex flex-wrap items-center gap-2 text-base font-semibold text-[#0F172A]">
                                Notes for your team
                                <span className="rounded-full bg-[#F3F6FB] px-2 py-0.5 text-[11px] font-medium text-[#5B6475]">Optional</span>
                                <span className="text-sm font-normal text-[#1E4FB4] group-open:hidden">Show</span>
                            </span>
                            <span className="mt-1 block text-sm leading-6 text-[#5B6475]">Not shown on the website. Customers see the event's own “What's included” list.</span>
                        </span>
                    </span>
                </summary>
                <div className="space-y-4 border-t border-[#E3E8F0] p-5 md:p-6">
                    <TagListInput label="Included for this date" values={form.extra_options.inclusions} onChange={setExtraList("inclusions")} placeholder="Accommodation" />
                    <TagListInput label="Not included for this date" values={form.extra_options.exclusions} onChange={setExtraList("exclusions")} placeholder="Personal expenses" />
                    <Field label="Notes">
                        <textarea value={form.extra_options.custom_notes} onChange={setExtra("custom_notes")} placeholder="Carry warm clothes, water bottles, and ID proof" className={textareaClass} />
                    </Field>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <Field label="Timezone" hint="Leave as Asia/Kolkata.">
                            <input value={form.basic_details.timezone} onChange={setBasic("timezone")} className={inputClass} />
                        </Field>
                        <Field label="Currency" hint="Leave as INR.">
                            <input value={form.capacity_pricing.currency} onChange={setCapacity("currency")} className={inputClass} />
                        </Field>
                    </div>
                </div>
            </details>

            <div className="flex flex-col-reverse gap-3 rounded-2xl border border-[#E3E8F0] bg-[#F8FAFD] p-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-[#5B6475]">
                    {status === "active"
                        ? endsInPast ? "Open for booking, but the date has passed, so it stays hidden." : "Will show on the website after saving."
                        : "Will stay hidden from the website."}
                </p>
                <div className="flex items-center justify-end gap-3">
                    <button type="button" onClick={onCancel} className="px-5 py-2.5 text-sm font-medium text-[#0F172A] transition-colors hover:text-[#B42318]">
                        Cancel
                    </button>
                    <button
                        type="submit"
                        disabled={submitting}
                        className="flex items-center gap-2 rounded-xl bg-[#0F3D91] px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1E4FB4] disabled:cursor-not-allowed disabled:bg-[#0F3D91]/40"
                    >
                        {submitting && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-[#F3F6FB]" />}
                        {submitting ? "Saving" : schedule ? "Save changes" : "Save date"}
                    </button>
                </div>
            </div>
        </form>
    );
}


/* ---------- One saved date ---------- */

const isOver = (schedule) => {
    const basic = schedule.schedule_data?.basic_details || {};
    const end = String(basic.end_datetime || basic.start_datetime || "");
    // A date without a time lasts until the end of that day.
    return Boolean(end) && new Date(end.length <= 10 ? `${end}T23:59:59` : end) < new Date();
};

function ScheduleCard({ schedule, onEdit, onDelete }) {
    const { basic_details: basic = {}, capacity_pricing: capacity = {}, extra_options: extra = {}, pickups = [] } = schedule.schedule_data || {};
    const prices = [...pickups.map((p) => Number(p.price_per_person)), Number(capacity.base_price_per_person)].filter((n) => n > 0);
    const start = startOf(schedule);
    const over = isOver(schedule);
    const noLimit = capacity.seats_available === null && pickups.length > 0; // only the base village is still open
    const seats = Number(capacity.seats_available) || 0;
    const [tone, status] = schedule.status !== "active"
        ? [schedule.status === "cancelled" ? "red" : "grey", STATUS_LABELS[schedule.status] || schedule.status]
        : over ? ["grey", "Finished"] : seats === 0 && !noLimit ? ["red", "Full"] : ["green", "Open for booking"];

    return (
        <li className="p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium text-[#0F172A]">{start ? showDay(start) : "No date"} <Tag tone={tone}>{status}</Tag></p>
                    <p className="mt-1 text-sm text-[#5B6475]">
                        {[start && `Starts ${showTime(start)}`, basic.end_datetime && `ends ${showTime(basic.end_datetime)}`].filter(Boolean).join(", ")}
                    </p>
                    <p className="mt-1 text-sm text-[#334155]">
                        {[prices.length ? `From ${rupees(Math.min(...prices))} per person` : "No price yet", noLimit ? "No seat limit" : `${seats} ${seats === 1 ? "seat" : "seats"} left`, `${pickups.length} ${pickups.length === 1 ? "pickup" : "pickups"}`].join(" · ")}
                    </p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Button icon={Pencil} onClick={onEdit}>Edit</Button>
                    {schedule.schedule_id && !over && schedule.status !== "cancelled" && <Button href={`/admin/cancel-trip?date=${schedule.schedule_id}`}>Cancel trip</Button>}
                    <Button icon={Trash2} onClick={onDelete} title="Delete this date" aria-label={`Delete ${start ? showDay(start) : "this date"}`} />
                </div>
            </div>
            {!over && schedule.status === "active" && pickups.length === 0 && <p className="mt-3 text-sm text-[#B45309]">No pickup point yet, so customers can&apos;t book this date. Use Edit to add one.</p>}

            {(pickups.length > 0 || extra.custom_notes || extra.inclusions?.length > 0 || extra.exclusions?.length > 0) && (
                <details className="group mt-3">
                    <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-sm font-medium text-[#1E4FB4] [&::-webkit-details-marker]:hidden">
                        Pickups and notes <ChevronDown size={16} aria-hidden="true" className="transition-transform group-open:rotate-180" />
                    </summary>
                    <ul className="mt-2 divide-y divide-[#EBEFF5]">
                        {pickups.map((p, i) => (
                            <li key={p.pickup_uuid || i} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                                <span className="min-w-0">
                                    <span className="block font-medium text-[#0F172A]">{[p.pickup_point, p.city_name].filter(Boolean).join(", ") || "Pickup without a name"}</span>
                                    <span className="block text-[#5B6475]">{p.pickup_datetime ? showTime(p.pickup_datetime) : "No pickup time"}</span>
                                    <span className="block text-[#5B6475]">{closesText(basic.start_datetime, p.pickup_datetime)}</span>
                                    {vehicleText(p) && <span className="block text-[#334155]">{vehicleText(p)}</span>}
                                    {p.address && <span className="block text-[#5B6475]">{[p.address.street_address, p.address.area, p.address.city, p.address.state, p.address.pincode].filter(Boolean).join(", ")}</span>}
                                    {(p.discounts || []).map((d, k) => describeDiscount(d) && <span key={k} className="block text-[#15803D]">{d.label ? `${d.label}: ` : ""}{describeDiscount(d)}</span>)}
                                </span>
                                <span className="shrink-0 font-medium text-[#0F172A]">{rupees(p.price_per_person)}</span>
                            </li>
                        ))}
                    </ul>
                    {[["Included for this date", extra.inclusions?.join(", ")], ["Not included for this date", extra.exclusions?.join(", ")], ["Team notes", extra.custom_notes]].map(([label, text]) => text && (
                        <p key={label} className="mt-2 whitespace-pre-wrap text-sm text-[#334155]"><span className="text-[#5B6475]">{label}: </span>{text}</p>
                    ))}
                </details>
            )}
        </li>
    );
}

/** "Delete this date?". A booked date can't be deleted: then it offers the right page instead. */
function DeleteDate({ schedule, onClose, onDeleted }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [booked, setBooked] = useState(false);
    const start = startOf(schedule);

    const remove = async () => {
        setBusy(true);
        setError("");
        try {
            await API.delete("/event-schedules/" + schedule.id, { headers: getAuthHeaders() });
            onDeleted();
        } catch (err) {
            setBooked(err.response?.status === 409);
            setError(err.readableMessage || errorText(err, "Couldn't delete this date."));
            setBusy(false);
        }
    };
    return (
        <Dialog title="Delete this date?" onClose={onClose}>
            <p className="mb-3 text-sm leading-relaxed">{start ? showDay(start) : "This date"} will be removed for good. The event itself stays.</p>
            <Problem>{error}</Problem>
            <div className="bk-dialog-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" style={btn()} onClick={onClose}>Keep it</button>
                {booked
                    ? <button type="button" style={btn("primary")} onClick={() => window.location.assign("/admin/cancel-trip?date=" + schedule.schedule_id)}>Open Cancel a trip</button>
                    : <button type="button" style={btn("dangerSolid")} disabled={busy} onClick={remove}>{busy ? "Deleting…" : "Delete date"}</button>}
            </div>
        </Dialog>
    );
}

/* ---------- Top-level exported section ---------- */

export default function EventScheduleSection({ eventId, event = null }) {
    const [schedules, setSchedules] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [showForm, setShowForm] = useState(false);
    const [editingSchedule, setEditingSchedule] = useState(null);
    const [quickAdd, setQuickAdd] = useState(false); // the small "only choose the date" box
    const [copied, setCopied] = useState(null); // its details, opened in the full form

    const openForm = (schedule = null, details = null) => {
        setQuickAdd(false);
        setEditingSchedule(schedule);
        setCopied(details);
        setShowForm(true);
    };
    const canCopy = schedules.some(startOf);
    const [deleting, setDeleting] = useState(null); // the date in the "Delete this date?" window
    // Coming dates first, nearest on top; finished ones are folded away.
    const byStart = [...schedules].sort((x, y) => startOf(x).localeCompare(startOf(y)));
    const coming = byStart.filter((s) => !isOver(s));
    const finished = byStart.filter(isOver).reverse();

    const loadSchedules = async () => {
        setLoading(true);
        setError("");
        try {
            const res = await API.get(`/event-schedules/by-event/${eventId}`, {
                headers: getAuthHeaders(),
            });
            setSchedules(Array.isArray(res.data) ? res.data : res.data ? [res.data] : []);
        } catch (err) {
            if (err.response?.status === 404) {
                setSchedules([]);
            } else {
                setError(
                    err.readableMessage ||
                    err.response?.data?.detail ||
                    err.response?.data?.message ||
                    "Could not load the schedule for this event."
                );
            }
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (eventId) loadSchedules();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [eventId]);

    const list = (items) => (
        <ul className="divide-y divide-[#EBEFF5] overflow-hidden rounded-xl border border-[#E3E8F0]">
            {items.map((s) => <ScheduleCard key={s.schedule_id || s.id} schedule={s} onEdit={() => openForm(s)} onDelete={() => setDeleting(s)} />)}
        </ul>
    );

    return (
        <section className="mb-5 rounded-2xl border border-[#E3E8F0] bg-white p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-lg font-semibold tracking-tight text-[#0F172A]">Dates and prices</h2>
                    <p className="mt-0.5 text-sm text-[#5B6475]">Each date has its own seats, pickup points and prices.</p>
                </div>
                {!showForm && !quickAdd && !loading && (
                    <Button kind="primary" icon={Plus} onClick={() => (canCopy ? setQuickAdd(true) : openForm())}>{schedules.length === 0 ? "Add a date" : "Add another date"}</Button>
                )}
            </div>

            {quickAdd && canCopy && (
                <QuickDateForm
                    eventId={eventId}
                    schedules={schedules}
                    onCancel={() => setQuickAdd(false)}
                    onEdit={(details) => openForm(null, details)}
                    onBlank={() => openForm()}
                    onSaved={() => { setQuickAdd(false); loadSchedules(); }}
                />
            )}

            {loading && <div role="status" aria-label="Loading" className="h-24 animate-pulse rounded-xl bg-[#EEF2F6]" />}
            {!loading && <Problem>{error}</Problem>}

            {!loading && !error && coming.length === 0 && !showForm && !quickAdd && (
                <p className="rounded-xl bg-[#FEF4E6] px-4 py-3 text-sm text-[#B45309]">
                    {finished.length ? "All dates have passed, so customers can't book. Add the next date." : "No dates yet. Add one so customers can book this event."}
                </p>
            )}
            {!loading && !error && coming.length > 0 && list(coming)}
            {!loading && !error && finished.length > 0 && (
                <details className="group mt-4">
                    <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-sm font-medium text-[#1E4FB4] [&::-webkit-details-marker]:hidden">
                        Finished dates ({finished.length}) <ChevronDown size={16} aria-hidden="true" className="transition-transform group-open:rotate-180" />
                    </summary>
                    <div className="mt-2">{list(finished)}</div>
                </details>
            )}
            {deleting && (
                <DeleteDate schedule={deleting} onClose={() => setDeleting(null)} onDeleted={() => {
                    setSchedules((current) => current.filter((item) => item.id !== deleting.id));
                    if (editingSchedule?.id === deleting.id) { setEditingSchedule(null); setShowForm(false); }
                    setDeleting(null);
                }} />
            )}

            {showForm && (
                <ScheduleForm
                    trip={event}
                    key={editingSchedule?.id || "new-schedule"}
                    schedule={editingSchedule}
                    initial={copied}
                    eventId={eventId}
                    onCancel={() => { setShowForm(false); setEditingSchedule(null); }}
                    onSaved={() => {
                        setShowForm(false);
                        setEditingSchedule(null);
                        loadSchedules();
                    }}
                />
            )}
        </section>
    );
}
