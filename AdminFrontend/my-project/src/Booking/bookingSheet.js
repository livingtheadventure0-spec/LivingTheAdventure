import { momentForSheet, tripTimeForSheet } from "./bookingFilters";

const COLUMNS = [
  ["Event", (b) => b.event_title], ["Event date", (b) => tripTimeForSheet(b.event_start_datetime)], ["Booking ID", (b) => b.booking_id],
  ["User name", (b) => b.user_name], ["User ID", (b) => b.user_id], ["Phone", (b) => b.user_phone], ["Email", (b) => b.user_email],
  ["People", (b) => b.number_of_people], ["Pickup point", (b) => b.pickup_point], ["Pickup city", (b) => b.pickup_city], ["Pickup time", (b) => tripTimeForSheet(b.pickup_datetime)],
  ["Price per person", (b) => b.price_per_person], ["Subtotal", (b) => b.subtotal], ["Discount label", (b) => b.discount_label], ["Discount amount", (b) => b.discount_amount],
  ["Coupon code", (b) => b.coupon_code], ["Coupon discount", (b) => b.coupon_discount], ["Final amount", (b) => b.final_amount], ["Amount paid", (b) => b.amount_paid],
  ["Balance due", (b) => b.balance_due], ["Currency", (b) => b.currency], ["Booking status", (b) => b.booking_status], ["Payment status", (b) => b.payment_status], ["Payment method", (b) => b.payment_method],
  ["Razorpay order ID", (b) => b.razorpay_order_id], ["Razorpay payment ID", (b) => b.razorpay_payment_id], ["Refunded", (b) => b.refunded_amount],
  ["Came on trip", (b) => (b.attended == null ? "" : b.attended ? "Yes" : "No")], ["Added in admin", (b) => (b.source === "OFFLINE" ? "Yes" : "")],
  ["Cancel reason", (b) => b.cancel_reason], ["Booked at", (b) => momentForSheet(b.created_at)], ["Participant", (b) => b.traveller_name], ["Participant phone", (b) => b.traveller_phone],
];

// A name typed as "=..." would run as a formula in Excel, so it is made plain text.
const cell = (value) => { const text = String(value ?? ""); return `"${(/^[=@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`; };

/** Saves these bookings as a file for Excel / Google Sheets. */
export function downloadBookings(rows, name) {
  const lines = [COLUMNS.map(([title]) => cell(title)), ...rows.map((b) => COLUMNS.map(([, value]) => cell(value(b))))].map((line) => line.join(","));
  // The mark at the start makes Excel show Marathi and Hindi names correctly.
  const url = URL.createObjectURL(new Blob([`\ufeff${lines.join("\n")}`], { type: "text/csv;charset=utf-8;" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${String(name || "trip").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}${name === "bookings" ? "" : "-bookings"}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
