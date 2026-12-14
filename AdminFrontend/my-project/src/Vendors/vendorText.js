// The messages sent from the Vendors page: a trip date's details for a vendor or
// driver, and a new event's deal for a travel partner.
import { fmtDay, fmtDayTime, tripDates, whoComes } from "../Trips/tripText";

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
      const who = whoComes(r);
      lines.push(`${i + 1}. ${who.name} (${people(r.people || 0)})${include.phones && who.phone ? ` ${who.phone}` : ""}`);
    });
  }

  if (note.trim()) lines.push("", note.trim());
  lines.push("", "Please reply to confirm.", "Team Living The Adventure");
  return lines.join("\n");
}

const SITE = "https://www.livingtheadventure.in";
const rupees = (n) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;
/** [low, high] after a deal: { commission_type, commission_value }. Same sums as the server. */
export const afterDeal = (prices, deal) => prices.map((p) => p - (deal.commission_type === "percent" ? (p * deal.commission_value) / 100 : deal.commission_value));
export const priceRange = ([low, high]) => (Math.round(low) === Math.round(high) ? rupees(low) : `${rupees(low)} to ${rupees(high)}`);

export const DASHBOARD = `${SITE}/partner`;

/** Sent to a travel partner so they can open their dashboard. */
export function signInMessage(client) {
  return [
    `Hello ${(client.contact_name || client.name).trim()},`,
    "Your travel partner dashboard with Living The Adventure is ready.",
    "",
    `1. Open ${DASHBOARD}`,
    `2. Sign in with this number: ${client.phone}`,
    "3. Type the code you get by SMS",
    "",
    "You will see your price on each trip, your bookings and payments, and you can send pickup reminders and message us.",
    "Team Living The Adventure",
  ].join("\n");
}

export const eventPageLink = (event) => `${SITE}/eventDetails/${event.page_id}`;

/** "10% per person" or "₹300 per person". */
export function commissionText(type, value) {
  if (!type || !(Number(value) > 0)) return "";
  return type === "percent" ? `${Number(value)}% per person` : `₹${Number(value).toLocaleString("en-IN")} per person`;
}

/** "pay ₹500 per person when you book, the rest by 7 days before the trip" */
export const partText = (share) => `pay ${rupees(share.part_advance)} per person when you book, the rest by ${share.part_due_days} ${share.part_due_days === 1 ? "day" : "days"} before the trip`;

/** Dates of this event that can be booked now, soonest first, and its price range. */
export function eventOffer(event, departures) {
  const dates = departures.filter((d) => d.event_id === event.event_id && d.prices);
  const prices = dates.length ? [Math.min(...dates.map((d) => d.prices[0])), Math.max(...dates.map((d) => d.prices[1]))] : null;
  const lastDay = dates.map((d) => String(d.start_datetime).slice(0, 10)).sort().pop() || ""; // the last trip that can be booked
  return { dates, prices, lastDay };
}

/** A first idea for a client's coupon on one event: "Sample Travels" + "Kalu Waterfall" = "SAMPLE-KALU10". */
export function suggestCode(client, event, value, taken = []) {
  const word = (text) => (text.toUpperCase().split(/[^A-Z0-9]+/).find((w) => /^[A-Z]{3,}$/.test(w)) || "").slice(0, 10);
  const base = `${[word(client.name) || "B2B", word(event.title) || `EVENT${event.page_id}`].join("-")}${Math.round(Number(value)) || ""}`;
  let code = base;
  for (let n = 2; taken.includes(code); n += 1) code = `${base}-${n}`;
  return code;
}

/**
 * "We launched this event, here is your deal": for one travel partner. `deal` = { type, value }.
 * With `coupon` ({ code, ends_on }, theirs for this event) the commission comes off when they book on the website.
 */
export function dealMessage(event, offer, client, deal, note = "", coupon = null) {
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
    lines.push(`*Price:* ${priceRange(offer.prices)} per person`);
  }
  const value = Number(deal.value) || 0;
  const earns = coupon ? "off" : "commission";
  if (value > 0) {
    lines.push("", "*Your deal*");
    if (deal.type === "percent") {
      const worth = offer.prices ? ` (${priceRange(offer.prices.map((p) => (p * value) / 100))})` : "";
      lines.push(`${value}% ${earns} for each person you book${worth}`);
    } else {
      lines.push(`₹${value.toLocaleString("en-IN")} ${earns} for each person you book`);
    }
  }
  if (coupon) {
    lines.push(
      "",
      `*Your coupon code:* ${coupon.code}`,
      `*Valid till:* ${fmtDay(coupon.ends_on)}`,
      ...(coupon.part_advance ? [`*Part payment:* ${partText(coupon)}`] : []),
      `Open your dashboard and sign in with ${client.phone}. Your price is taken by itself when you book. It works only on your account, as many times as you want.`,
      `*Your dashboard:* ${DASHBOARD}`,
    );
  }
  if (note.trim()) lines.push("", note.trim());
  lines.push("", `*Event link:* ${eventPageLink(event)}`, "");
  if (!coupon) lines.push("To book for your clients, reply to this message.");
  lines.push("Team Living The Adventure");
  return lines.join("\n");
}
