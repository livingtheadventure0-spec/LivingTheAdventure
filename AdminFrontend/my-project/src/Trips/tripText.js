import { buildXlsx } from "./xlsx";
// Text and files made from one departure: the customer message, the roster
// spreadsheet (CSV opens in Excel / Google Sheets) and the printable sheet.

export function parseDate(value) {
    if (!value) return null;
    const d = new Date(String(value).length <= 10 ? `${value}T00:00` : value);
    return Number.isNaN(d.getTime()) ? null : d;
}

export function fmtDay(value, opts = {}) {
    const d = parseDate(value);
    return d ? d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", ...opts }) : "—";
}

export function fmtTime(value) {
    const d = parseDate(value);
    return d ? d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "—";
}

export function fmtDayTime(value) {
    const d = parseDate(value);
    return d ? `${fmtDay(value, { year: undefined })}, ${fmtTime(value)}` : "—";
}

/** True when the pickup is in the evening (5 pm or later) of the day just before the trip starts. */
export function isNightBefore(pickupValue, tripStart) {
    const p = parseDate(pickupValue);
    const s = parseDate(tripStart);
    if (!p || !s) return false;
    const dayBefore = new Date(s.getFullYear(), s.getMonth(), s.getDate() - 1);
    return p.toDateString() === dayBefore.toDateString() && p.getHours() >= 17;
}

const nightNote = (trip, pickupValue) => (isNightBefore(pickupValue, trip.start_datetime) ? " — the night before the trip" : "");

export function tripDates(trip) {
    const start = fmtDay(trip.start_datetime);
    const endD = parseDate(trip.end_datetime);
    const startD = parseDate(trip.start_datetime);
    if (!endD || !startD || endD.toDateString() === startD.toDateString()) return start;
    return `${start} → ${fmtDay(trip.end_datetime)}`;
}

/** Who is really at the pickup: a travel partner's participant, or the customer who booked. */
export function whoComes(r) {
    return r.traveller_name ? { name: r.traveller_name, phone: r.traveller_phone || r.phone } : { name: r.name, phone: r.phone };
}

const bookedBy = (r) => (r.partner_name ? ` (booked by ${r.partner_name}${r.traveller_name ? "" : ", participant not added"})` : "");

/** Money kept for this booking: what was paid, less what was sent back. "" when nothing was paid online or by hand. */
const keptAmount = (r) => {
    if (r.amount_paid === null || r.amount_paid === undefined || r.amount_paid === "") return "";
    return Math.round(Math.max(0, Number(r.amount_paid) - (Number(r.refunded_amount) || 0)) * 100) / 100;
};

/** "Paid" only when nothing is left to pay. */
const paymentText = (r) => {
    if (r.payment_status === "PARTIALLY_REFUNDED") return "Partly refunded";
    if (r.payment_status === "REFUNDED") return "Refunded";
    if (r.payment_status !== "SUCCESS") return r.payment_status || "";
    return Number(r.balance_due) > 0 ? "Part paid" : "Paid";
};

/** Phone for WhatsApp links: digits only, Indian numbers get 91 in front. */
export function waNumber(phone) {
    const digits = String(phone || "").replace(/\D/g, "");
    if (digits.length === 10) return `91${digits}`;
    if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
    return digits;
}

export function pickupFor(trip, pickupUuid) {
    return trip.pickups.find((p) => p.pickup_uuid === String(pickupUuid)) || null;
}

/** WhatsApp messages can only go out once the trip has a coordinator name and a real phone number. */
export function coordinatorReady(trip) {
    const s = trip?.sheet || {};
    const digits = String(s.coordinator_phone || "").replace(/\D/g, "");
    return Boolean((s.coordinator_name || "").trim()) && digits.length >= 10;
}

/** What is still missing before messages should go out. */
export function missingDetails(trip) {
    const missing = [];
    if (!coordinatorReady(trip)) missing.push("coordinator name & phone");
    if (trip.pickups.some((p) => !p.pickup_datetime)) missing.push("a pickup time");
    return missing;
}

/** The pre-departure message for one booking (or a general one when no booking is given). */
export function departureMessage(trip, booking) {
    const s = trip.sheet || {};
    const pickup = booking ? pickupFor(trip, booking.pickup_uuid) : null;
    const lines = [];
    lines.push(booking ? `Hi ${booking.name.split(" ")[0]}! 👋` : "Hi everyone! 👋");
    lines.push(`Your trip *${trip.event_title}* is coming up on *${tripDates(trip)}*.`);
    if (booking?.traveller_name) lines.push(`🧍 *Participant:* ${booking.traveller_name}`); // a partner can have several bookings
    lines.push("");

    if (pickup) {
        lines.push(`🚌 *Pickup:* ${pickup.pickup_point}${pickup.city_name ? `, ${pickup.city_name}` : ""}`);
        lines.push(`🕒 *Time:* ${fmtDayTime(pickup.pickup_datetime)}${nightNote(trip, pickup.pickup_datetime)}${s.reporting_minutes ? ` (please reach ${s.reporting_minutes} min early)` : ""}`);
        const note = s.pickup_notes?.[pickup.pickup_uuid];
        if (note) lines.push(`📍 *Meeting spot:* ${note}`);
        if (pickup.address) lines.push(`🏠 *Address:* ${pickup.address}`);
        if (pickup.map_url) lines.push(`🗺️ *Map:* ${pickup.map_url}`);
        lines.push(`👥 *Booked for:* ${booking.people} ${booking.people === 1 ? "person" : "people"}`);
    } else {
        lines.push("🚌 *Pickup points:*");
        for (const p of trip.pickups) {
            const note = s.pickup_notes?.[p.pickup_uuid];
            lines.push(`• ${p.pickup_point}${p.city_name ? `, ${p.city_name}` : ""} — ${fmtDayTime(p.pickup_datetime)}${isNightBefore(p.pickup_datetime, trip.start_datetime) ? " (night before)" : ""}${note ? ` (${note})` : ""}`);
        }
        if (s.reporting_minutes) lines.push(`Please reach your pickup ${s.reporting_minutes} min early.`);
    }
    lines.push("");

    if (s.coordinator_name) lines.push(`🧑‍✈️ *Trip coordinator:* ${s.coordinator_name}${s.coordinator_phone ? ` — ${s.coordinator_phone}` : ""}`);
    if (s.second_coordinator_name) lines.push(`🧑‍✈️ *Co-coordinator:* ${s.second_coordinator_name}${s.second_coordinator_phone ? ` — ${s.second_coordinator_phone}` : ""}`);
    if (s.vehicle_details) lines.push(`🚐 *Vehicle:* ${s.vehicle_details}`);
    if (s.driver_name || s.driver_phone) lines.push(`👨‍🔧 *Driver:* ${[s.driver_name, s.driver_phone].filter(Boolean).join(" — ")}`);
    if (s.things_to_carry) { lines.push(""); lines.push("🎒 *Please carry:*"); lines.push(s.things_to_carry); }
    if (s.instructions) { lines.push(""); lines.push("ℹ️ *Important:*"); lines.push(s.instructions); }
    if (s.emergency_contact) { lines.push(""); lines.push(`☎️ *Emergency:* ${s.emergency_contact}`); }
    lines.push("");
    lines.push("See you soon! — Team Living The Adventure");
    return lines.join("\n");
}

export function whatsappLink(phone, text) {
    const number = waNumber(phone);
    return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

/** Bookings grouped by pickup, in pickup-time order. Unknown pickups go last. */
export function groupByPickup(trip, rows) {
    const groups = trip.pickups.map((p) => ({ pickup: p, rows: [] }));
    const other = { pickup: null, rows: [] };
    for (const r of rows) {
        const g = groups.find((x) => x.pickup.pickup_uuid === String(r.pickup_uuid));
        (g || other).rows.push(r);
    }
    return [...groups, other].filter((g) => g.rows.length);
}

function safeName(text) {
    return String(text || "trip").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
}

/** Roster rows for the Excel file: title, trip info, then people grouped by pickup. */
export function rosterRows(trip) {
    const s = trip.sheet || {};
    const going = trip.roster.filter((r) => r.going);
    const COLS = 10;
    const rows = [];
    const blank = () => rows.push([]);
    const info = (label, value) => {
        if (value === "" || value === null || value === undefined) return;
        rows.push([{ v: label, s: "label", merge: 2 }, null, { v: value, s: "value", merge: COLS - 2 }]);
    };

    rows.push([{ v: trip.event_title || "Trip", s: "title", merge: COLS }]);
    rows.push([{ v: `Roster · ${tripDates(trip)}`, s: "subtitle", merge: COLS }]);
    blank();
    info("Coordinator", [s.coordinator_name, s.coordinator_phone].filter(Boolean).join(" · ") || "Not added yet");
    info("Co-coordinator", [s.second_coordinator_name, s.second_coordinator_phone].filter(Boolean).join(" · "));
    info("Vehicle", s.vehicle_details || "");
    info("Driver", [s.driver_name, s.driver_phone].filter(Boolean).join(" · "));
    info("Emergency contact", s.emergency_contact || "");
    const bookings = going.length;
    info("People going", `${trip.people} ${trip.people === 1 ? "person" : "people"} · ${bookings} ${bookings === 1 ? "booking" : "bookings"}`);
    blank();

    rows.push(["#", "Name", "Phone", "People", "Payment", "Amount paid (₹)", "Still to pay (₹)", "Message sent", "Present ✓", "Email"].map((v) => ({ v, s: "header" })));

    let n = 0;
    for (const g of groupByPickup(trip, going)) {
        const total = g.rows.reduce((sum, r) => sum + (r.people || 0), 0);
        const note = g.pickup ? s.pickup_notes?.[g.pickup.pickup_uuid] : "";
        const title = g.pickup
            ? [
                `${fmtDayTime(g.pickup.pickup_datetime)}${isNightBefore(g.pickup.pickup_datetime, trip.start_datetime) ? " (night before)" : ""} · ${g.pickup.pickup_point}${g.pickup.city_name ? `, ${g.pickup.city_name}` : ""}`,
                `${total} ${total === 1 ? "person" : "people"}`,
                note ? `Meet: ${note}` : "",
            ].filter(Boolean).join("   |   ")
            : "Pickup not found";
        rows.push([{ v: title, s: "group", merge: COLS }]);
        for (const r of g.rows) {
            n += 1;
            rows.push([
                { v: n, s: "center" },
                { v: `${whoComes(r).name}${bookedBy(r)}`, s: "cell" },
                { v: whoComes(r).phone ? String(whoComes(r).phone) : "", s: "cell" },
                { v: r.people ?? "", s: "center" },
                { v: paymentText(r), s: "center" },
                { v: keptAmount(r), s: "money" },
                { v: Number(r.balance_due) > 0 ? Number(r.balance_due) : "", s: "money" },
                { v: r.notified ? "Yes" : "No", s: "center" },
                { v: "", s: "center" },
                { v: r.email || "", s: "muted" },
            ]);
        }
    }
    if (!going.length) rows.push([{ v: "No confirmed bookings yet.", s: "muted", merge: COLS }]);
    const paid = going.reduce((sum, r) => sum + (Number(keptAmount(r)) || 0), 0);
    const due = going.reduce((sum, r) => sum + (Number(r.balance_due) || 0), 0);
    rows.push([
        { v: "Total", s: "total", merge: 3 }, null, null,
        { v: trip.people || 0, s: "total" },
        { v: "", s: "total" },
        { v: paid, s: "totalMoney" },
        { v: due, s: "totalMoney" },
        { v: "", s: "total" }, { v: "", s: "total" }, { v: "", s: "total" },
    ]);
    return rows;
}

/** Downloads the roster as a formatted Excel file (opens in Excel, Numbers, Google Sheets). */
export function downloadRoster(trip) {
    const blob = buildXlsx({ sheetName: "Roster", rows: rosterRows(trip), widths: [6, 36, 17, 9, 16, 16, 16, 14, 12, 32] });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `roster-${safeName(trip.event_title)}-${String(trip.start_datetime || "").slice(0, 10)}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/** Opens a clean, printable trip sheet (Print → Save as PDF works too). */
export function printTripSheet(trip) {
    const s = trip.sheet || {};
    const going = trip.roster.filter((r) => r.going);
    const info = [
        ["Coordinator", [s.coordinator_name, s.coordinator_phone].filter(Boolean).join(" · ")],
        ["Co-coordinator", [s.second_coordinator_name, s.second_coordinator_phone].filter(Boolean).join(" · ")],
        ["Vehicle", s.vehicle_details],
        ["Driver", [s.driver_name, s.driver_phone].filter(Boolean).join(" · ")],
        ["Reporting", s.reporting_minutes ? `${s.reporting_minutes} min before pickup` : ""],
        ["Emergency", s.emergency_contact],
    ].filter(([, v]) => v);
    let n = 0;
    const groups = groupByPickup(trip, going).map((g) => {
        const total = g.rows.reduce((sum, r) => sum + (r.people || 0), 0);
        const note = g.pickup ? s.pickup_notes?.[g.pickup.pickup_uuid] : "";
        const rows = g.rows.map((r) => {
            n += 1;
            return `<tr><td>${n}</td><td>${esc(`${whoComes(r).name}${bookedBy(r)}`)}</td><td>${esc(whoComes(r).phone)}</td><td class="c">${r.people}</td><td class="nw">${esc(paymentText(r))}</td><td class="box"></td></tr>`;
        }).join("");
        return `<h3>${esc(g.pickup ? `${fmtDayTime(g.pickup.pickup_datetime)}${isNightBefore(g.pickup.pickup_datetime, trip.start_datetime) ? " (night before)" : ""} · ${g.pickup.pickup_point}${g.pickup.city_name ? `, ${g.pickup.city_name}` : ""}` : "Pickup not found")} <span>${total} ${total === 1 ? "person" : "people"}</span></h3>
        ${note ? `<p class="note">Meeting spot: ${esc(note)}</p>` : ""}${g.pickup?.address ? `<p class="note">${esc(g.pickup.address)}</p>` : ""}
        <table><thead><tr><th>#</th><th>Name</th><th>Phone</th><th class="c">People</th><th>Payment</th><th>Present</th></tr></thead><tbody>${rows}</tbody></table>`;
    }).join("");

    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Trip sheet – ${esc(trip.event_title)}</title>
<style>
body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#0F172A;margin:28px;font-size:13px}
h1{font-size:22px;margin:0 0 4px}h2{font-size:14px;font-weight:500;color:#5B6475;margin:0 0 14px}
.info{display:grid;grid-template-columns:repeat(2,1fr);gap:4px 24px;border:1px solid #E3E8F0;border-radius:10px;padding:12px 14px;margin-bottom:8px}
.info b{display:inline-block;min-width:110px;color:#5B6475;font-weight:500}
h3{font-size:14px;margin:20px 0 4px;display:flex;justify-content:space-between;border-bottom:2px solid #0F3D91;padding-bottom:4px}
h3 span{font-weight:500;color:#5B6475}.note{margin:2px 0;color:#5B6475}
table{width:100%;border-collapse:collapse;margin-top:6px}th,td{border:1px solid #E3E8F0;padding:6px 8px;text-align:left}
th{background:#F3F6FB;font-weight:600;font-size:12px}.c{text-align:center}.box{width:60px}.nw{white-space:nowrap}
.total{margin-top:18px;font-weight:600}.block{margin-top:14px;white-space:pre-wrap}
@media print{body{margin:12mm}}
</style></head><body>
<h1>${esc(trip.event_title)}</h1>
<h2>${esc(tripDates(trip))}${trip.event_location ? ` · ${esc(trip.event_location)}` : ""}</h2>
${info.length ? `<div class="info">${info.map(([k, v]) => `<div><b>${esc(k)}</b>${esc(v)}</div>`).join("")}</div>` : ""}
${groups || "<p>No confirmed bookings yet.</p>"}
<p class="total">Total going: ${trip.people} ${trip.people === 1 ? "person" : "people"} · ${going.length} ${going.length === 1 ? "booking" : "bookings"}</p>
${s.things_to_carry ? `<div class="block"><b>Things to carry</b>\n${esc(s.things_to_carry)}</div>` : ""}
${s.instructions ? `<div class="block"><b>Instructions</b>\n${esc(s.instructions)}</div>` : ""}
<script>window.onload=function(){window.print()}</script>
</body></html>`;
    const w = window.open("", "_blank");
    if (!w) return false;
    w.document.open();
    w.document.write(html);
    w.document.close();
    return true;
}
