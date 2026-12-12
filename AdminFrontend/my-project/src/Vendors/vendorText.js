// The messages sent from the Vendors page: a trip date's details for a vendor or
// driver, and a new event's deal for a B2B client.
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
export function emailLink(email, subject, text) {
  // Email shows WhatsApp's *bold* marks as plain stars, so take them out.
  const body = text.replace(/\*([^*\n]+)\*/g, "$1").replace(/\n/g, "\r\n");
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

const SITE = "https://www.livingtheadventure.in";
const rupees = (n) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;
const range = ([low, high]) => (Math.round(low) === Math.round(high) ? rupees(low) : `${rupees(low)} to ${rupees(high)}`);

export const eventPageLink = (event) => `${SITE}/eventDetails/${event.page_id}`;

/** "10% per person" or "₹300 per person". */
export function commissionText(type, value) {
  if (!type || !(Number(value) > 0)) return "";
  return type === "percent" ? `${Number(value)}% per person` : `₹${Number(value).toLocaleString("en-IN")} per person`;
}

/** Dates of this event that can be booked now, soonest first, and its price range. */
export function eventOffer(event, departures) {
  const dates = departures.filter((d) => d.event_id === event.event_id && d.prices);
  const prices = dates.length ? [Math.min(...dates.map((d) => d.prices[0])), Math.max(...dates.map((d) => d.prices[1]))] : null;
  return { dates, prices };
}

/** "We launched this event, here is your deal": for one B2B client. `deal` = { type, value }. */
export function dealMessage(event, offer, client, deal, note = "") {
  const lines = [
    `Hello ${(client.contact_name || client.name).trim()},`,
    "We have launched a new event:",
    "",
    `*${event.title}*`,
  ];
  if (event.location) lines.push(`*Place:* ${event.location}`);
  if (offer.dates.length) {
    const shown = offer.dates.slice(0, 5).map((d) => tripDates(d));
    lines.push(`*${shown.length === 1 ? "Date" : "Dates"}:* ${shown.join(" | ")}${offer.dates.length > 5 ? ` and ${offer.dates.length - 5} more` : ""}`);
    lines.push(`*Price:* ${range(offer.prices)} per person`);
  }
  const value = Number(deal.value) || 0;
  if (value > 0) {
    lines.push("", "*Your deal*");
    if (deal.type === "percent") {
      const worth = offer.prices ? ` (${range(offer.prices.map((p) => (p * value) / 100))})` : "";
      lines.push(`${value}% commission for each person you book${worth}`);
    } else {
      lines.push(`₹${value.toLocaleString("en-IN")} commission for each person you book`);
    }
  }
  if (note.trim()) lines.push("", note.trim());
  lines.push("", `*Event link:* ${eventPageLink(event)}`, "", "To book for your clients, reply to this message.", "Team Living The Adventure");
  return lines.join("\n");
}
