// The message a vendor or driver gets about one trip date.
import { fmtDayTime, tripDates } from "../Trips/tripText";

const people = (n) => `${n} ${n === 1 ? "person" : "people"}`;

/**
 * `trip` is GET /trips/{id}. `include` switches parts on: pickups, coordinator,
 * names and phones (customer details are only added when an admin ticks them).
 */
export function vendorMessage(trip, vendor, include, note = "") {
  const s = trip.sheet || {};
  const going = trip.roster.filter((r) => r.going);
  const hello = (vendor.contact_name || vendor.name || "").trim();
  const lines = [
    `Hello ${hello},`,
    "Trip details from Living The Adventure:",
    "",
    `*${trip.event_title}*`,
    `*Date:* ${tripDates(trip)}`,
  ];
  if (trip.event_location) lines.push(`*Place:* ${trip.event_location}`);
  lines.push(`*Total:* ${people(trip.people || 0)}`);

  if (include.pickups && trip.pickups.length) {
    lines.push("", "*Pickups*");
    trip.pickups.forEach((p, i) => {
      const count = going.filter((r) => String(r.pickup_uuid) === p.pickup_uuid).reduce((sum, r) => sum + (r.people || 0), 0);
      lines.push(`${i + 1}. ${[p.pickup_point, p.city_name].filter(Boolean).join(", ")}`);
      lines.push(`   ${fmtDayTime(p.pickup_datetime)} · ${people(count)}`);
      const spot = s.pickup_notes?.[p.pickup_uuid];
      if (spot) lines.push(`   Meet at: ${spot}`);
      if (p.address) lines.push(`   ${p.address}`);
      if (p.map_url) lines.push(`   ${p.map_url}`);
    });
  }

  if (include.coordinator && s.coordinator_name) {
    lines.push("", `*Our coordinator:* ${[s.coordinator_name, s.coordinator_phone].filter(Boolean).join(", ")}`);
  }

  if (include.names && going.length) {
    lines.push("", "*Customers*");
    going.forEach((r, i) => {
      lines.push(`${i + 1}. ${r.name} (${people(r.people || 0)})${include.phones && r.phone ? ` ${r.phone}` : ""}`);
    });
  }

  if (note.trim()) lines.push("", note.trim());
  lines.push("", "Please reply to confirm.", "Team Living The Adventure");
  return lines.join("\n");
}

/** Opens the admin's own email app with the message ready. */
export function emailLink(vendor, trip, text) {
  const subject = `${trip.event_title}: ${tripDates(trip)}`;
  // Email shows WhatsApp's *bold* marks as plain stars, so take them out.
  const body = text.replace(/\*([^*\n]+)\*/g, "$1").replace(/\n/g, "\r\n");
  return `mailto:${encodeURIComponent(vendor.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
