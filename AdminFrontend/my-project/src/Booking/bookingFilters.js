// Rules behind the filter bar on the Bookings page. Everything is worked out in
// the browser from the loaded bookings, so each tap is instant and shows a count.

const upper = (value) => String(value || "").toUpperCase();

export const isPaid = (b) => upper(b.payment_status) === "SUCCESS";
const isCancelled = (b) => upper(b.booking_status) === "CANCELLED";
const isRefunded = (b) => ["REFUNDED", "PARTIALLY_REFUNDED"].includes(upper(b.payment_status));

export const STATUS_TABS = [
  { id: "all", label: "All", test: () => true },
  { id: "paid", label: "Paid", test: (b) => isPaid(b) && !isCancelled(b) },
  { id: "unpaid", label: "Not paid", test: (b) => !isPaid(b) && !isRefunded(b) && !isCancelled(b) },
  // The rest only appear when there is at least one such booking.
  { id: "balance", label: "Balance due", optional: true, test: (b) => Number(b.balance_due) > 0 && !isCancelled(b) },
  { id: "cancelled", label: "Cancelled", optional: true, test: isCancelled },
  { id: "refunded", label: "Refunded", optional: true, test: isRefunded },
];

// Trip times are saved as plain India time ("2026-12-20T04:00"), so compare the date text.
export const tripDay = (b) => String(b.event_start_datetime || "").slice(0, 10);
export function dayText(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function addDays(day, n) {
  const [y, m, d] = day.split("-").map(Number);
  return dayText(new Date(y, m - 1, d + n));
}

// The server saves the moment things happen (booked, paid, cancelled…) in UTC without
// saying so ("2026-10-30T18:42:50"). These turn it into India time, so a late-night
// booking doesn't show on the wrong day.
const IST = "Asia/Kolkata";
const utc = (value) => new Date(/(Z|[+-]\d\d:?\d\d)$/.test(value) ? value : `${value}Z`);
const istDay = new Intl.DateTimeFormat("en-CA", { timeZone: IST, year: "numeric", month: "2-digit", day: "2-digit" });
export const bookedDay = (b) => (b.created_at ? istDay.format(utc(b.created_at)) : "");
export const momentText = (value) => (value
  ? utc(value).toLocaleString("en-IN", { timeZone: IST, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
  : "—");
// "2026-10-31 00:12": sorts properly and is read as a date by Excel and Google Sheets.
export const momentForSheet = (value) => (value
  ? `${istDay.format(utc(value))} ${utc(value).toLocaleTimeString("en-GB", { timeZone: IST, hour: "2-digit", minute: "2-digit" })}`
  : "");
// Trip and pickup times are already India time, so only tidied.
export const tripTimeForSheet = (value) => String(value || "").slice(0, 16).replace("T", " ");
export const todayIST = () => istDay.format(new Date());

// One day (`from`), or a range when `to` is set too.
function matchesBooked(b, { from, to }) {
  if (!from) return true;
  const day = bookedDay(b);
  return day >= from && day <= (to || from);
}

export const WHEN_OPTIONS = [
  { id: "any", label: "Any trip date" },
  { id: "upcoming", label: "Upcoming trips" },
  { id: "week", label: "Next 7 days" },
  { id: "month", label: "Next 30 days" },
  { id: "past", label: "Past trips" },
  { id: "none", label: "No date set" },
];

function matchesWhen(b, when) {
  const day = tripDay(b);
  if (when === "any") return true;
  if (when === "none") return !day;
  if (!day) return false;
  if (when === "past") return day < dayText();
  if (day < dayText()) return false;
  if (when === "week") return day <= addDays(dayText(), 7);
  if (when === "month") return day <= addDays(dayText(), 30);
  return true;
}

const SEARCH_FIELDS = [
  "booking_id", "user_id", "user_name", "user_phone", "user_email", "traveller_name", "traveller_phone", "event_id", "event_title",
  "schedule_id", "razorpay_order_id", "razorpay_payment_id", "pickup_point", "pickup_city",
];

/** One plain word for where a booking stands, from its booking and payment status. */
export function statusOf(b) {
  const pay = upper(b.payment_status);
  if (pay === "REFUNDED") return { label: "Refunded", tone: "blue" };
  if (pay === "PARTIALLY_REFUNDED") return { label: "Part refunded", tone: "blue" };
  if (isCancelled(b)) return { label: isPaid(b) ? "Cancelled, not refunded" : "Cancelled", tone: "red" };
  if (Number(b.balance_due) > 0) return b.balance_overdue ? { label: "Balance overdue", tone: "red" } : { label: "Balance due", tone: "amber" };
  if (isPaid(b)) return { label: "Paid", tone: "green" };
  return pay === "FAILED" ? { label: "Payment failed", tone: "red" } : { label: "Not paid", tone: "amber" };
}

export const tripDateText = (b) => {
  const day = tripDay(b);
  return day ? new Date(`${day}T00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "No date set";
};

export const eventKey = (b) => b.event_id || b.event_title || "unknown";

export const NO_FILTERS = { search: "", status: "all", eventId: "", when: "any", from: "", to: "" };

export function isFiltering(f) {
  return Boolean(f.search.trim() || f.status !== "all" || f.eventId || f.when !== "any" || f.from);
}

// `skip` leaves one filter out, so its own buttons can show how many each choice would give.
export function applyFilters(bookings, f, skip) {
  const q = f.search.trim().toLowerCase();
  const status = STATUS_TABS.find((t) => t.id === f.status) || STATUS_TABS[0];
  return bookings.filter((b) =>
    (!q || SEARCH_FIELDS.some((field) => String(b[field] || "").toLowerCase().includes(q)))
    && (skip === "status" || status.test(b))
    && (skip === "event" || !f.eventId || eventKey(b) === f.eventId)
    && matchesWhen(b, f.when)
    && (skip === "booked" || matchesBooked(b, f)));
}

export const SORTS = [
  { id: "next", label: "Next trip first" },
  { id: "newest", label: "Newest booking first" },
  { id: "high", label: "Amount: high to low" },
  { id: "low", label: "Amount: low to high" },
];

const time = (value) => new Date(value || 0).getTime() || 0;
const amount = (b) => Number(b.final_amount || 0);

// Upcoming trips nearest first, then past trips latest first, then trips with no date.
function compareTrip(a, b) {
  const today = dayText();
  const rank = (day) => (!day ? 2 : day >= today ? 0 : 1);
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  return rank(a) === 1 ? b.localeCompare(a) : a.localeCompare(b);
}

export function sortBookings(rows, sort) {
  return [...rows].sort({
    next: (a, b) => compareTrip(tripDay(a), tripDay(b)) || time(b.created_at) - time(a.created_at),
    newest: (a, b) => time(b.created_at) - time(a.created_at),
    high: (a, b) => amount(b) - amount(a),
    low: (a, b) => amount(a) - amount(b),
  }[sort]);
}

// Bookings grouped by departure (event + date); the chosen order applies to the trips and inside them.
export function groupAndSort(rows, sort) {
  const groups = new Map();
  for (const b of sortBookings(rows, sort)) {
    const key = `${eventKey(b)}|${tripDay(b)}`;
    if (!groups.has(key)) groups.set(key, { key, event: b, bookings: [] });
    groups.get(key).bookings.push(b);
  }
  const list = [...groups.values()];
  // Each trip's first booking is its best match, so trips are already in order,
  // except for amounts, where the trip's total decides.
  if (sort === "high" || sort === "low") {
    const sum = (g) => g.bookings.reduce((n, b) => n + amount(b), 0);
    list.sort((a, b) => (sort === "high" ? sum(b) - sum(a) : sum(a) - sum(b)));
  }
  return list;
}
