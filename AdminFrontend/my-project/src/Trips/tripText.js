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

export function tripDates(trip) {
    const start = fmtDay(trip.start_datetime);
    const endD = parseDate(trip.end_datetime);
    const startD = parseDate(trip.start_datetime);
    if (!endD || !startD || endD.toDateString() === startD.toDateString()) return start;
    return `${start} → ${fmtDay(trip.end_datetime)}`;
}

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

/** What is still missing before messages should go out. */
export function missingDetails(trip) {
    const s = trip.sheet || {};
    const missing = [];
    if (!s.coordinator_name || !s.coordinator_phone) missing.push("coordinator name & phone");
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
    lines.push("");

    if (pickup) {
        lines.push(`🚌 *Pickup:* ${pickup.pickup_point}${pickup.city_name ? `, ${pickup.city_name}` : ""}`);
        lines.push(`🕒 *Time:* ${fmtDayTime(pickup.pickup_datetime)}${s.reporting_minutes ? ` (please reach ${s.reporting_minutes} min early)` : ""}`);
        const note = s.pickup_notes?.[pickup.pickup_uuid];
        if (note) lines.push(`📍 *Meeting spot:* ${note}`);
        if (pickup.address) lines.push(`🏠 *Address:* ${pickup.address}`);
        if (pickup.map_url) lines.push(`🗺️ *Map:* ${pickup.map_url}`);
        lines.push(`👥 *Booked for:* ${booking.people} ${booking.people === 1 ? "person" : "people"}`);
    } else {
        lines.push("🚌 *Pickup points:*");
        for (const p of trip.pickups) {
            const note = s.pickup_notes?.[p.pickup_uuid];
            lines.push(`• ${p.pickup_point}${p.city_name ? `, ${p.city_name}` : ""} — ${fmtDayTime(p.pickup_datetime)}${note ? ` (${note})` : ""}`);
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

const csvCell = (v) => {
    const text = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

function safeName(text) {
    return String(text || "trip").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
}

export function downloadRosterCsv(trip) {
    const s = trip.sheet || {};
    const going = trip.roster.filter((r) => r.going);
    const rows = [
        ["Trip", trip.event_title],
        ["Dates", tripDates(trip)],
        ["Coordinator", [s.coordinator_name, s.coordinator_phone].filter(Boolean).join(" - ")],
        ["Co-coordinator", [s.second_coordinator_name, s.second_coordinator_phone].filter(Boolean).join(" - ")],
        ["Vehicle", s.vehicle_details || ""],
        ["Driver", [s.driver_name, s.driver_phone].filter(Boolean).join(" - ")],
        ["People going", trip.people],
        [],
        ["#", "Pickup time", "Pickup point", "City", "Meeting spot", "Name", "Phone", "Email", "People", "Payment", "Amount paid (INR)", "Message sent", "Present", "Booking ID"],
    ];
    let n = 0;
    for (const g of groupByPickup(trip, going)) {
        for (const r of g.rows) {
            n += 1;
            rows.push([
                n,
                g.pickup ? fmtDayTime(g.pickup.pickup_datetime) : "",
                g.pickup?.pickup_point || "Unknown pickup",
                g.pickup?.city_name || "",
                g.pickup ? s.pickup_notes?.[g.pickup.pickup_uuid] || "" : "",
                r.name, r.phone || "", r.email || "", r.people,
                r.payment_status === "SUCCESS" ? "Paid" : r.payment_status || "", r.amount_paid ?? "",
                r.notified ? "Yes" : "No", "", r.booking_id,
            ]);
        }
    }
    const csv = "﻿" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `roster-${safeName(trip.event_title)}-${String(trip.start_datetime || "").slice(0, 10)}.csv`;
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
            return `<tr><td>${n}</td><td>${esc(r.name)}</td><td>${esc(r.phone)}</td><td class="c">${r.people}</td><td>${esc(r.payment_status === "SUCCESS" ? "Paid" : r.payment_status || "")}</td><td class="box"></td></tr>`;
        }).join("");
        return `<h3>${esc(g.pickup ? `${fmtTime(g.pickup.pickup_datetime)} · ${g.pickup.pickup_point}${g.pickup.city_name ? `, ${g.pickup.city_name}` : ""}` : "Pickup not found")} <span>${total} ${total === 1 ? "person" : "people"}</span></h3>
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
th{background:#F3F6FB;font-weight:600;font-size:12px}.c{text-align:center}.box{width:60px}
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
