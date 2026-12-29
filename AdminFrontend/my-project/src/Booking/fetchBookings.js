import API from "../api";

/** Every booking (the server gives at most 100 at a time), so searches and totals cover all of them. */
export async function fetchAllBookings() {
  const getPage = (page) => API.get("/payments/get-all-bookings", { params: { page, limit: 100 } }).then((r) => r.data);
  const first = await getPage(1);
  const pages = Math.ceil((first.total || 0) / 100);
  const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, i) => getPage(i + 2)));
  // A booking made while loading can move another onto the next page: keep each one once.
  return [...new Map([first, ...rest].flatMap((d) => d.bookings || []).map((b) => [b.booking_id, b])).values()];
}
