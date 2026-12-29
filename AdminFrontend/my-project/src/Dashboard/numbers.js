/** Periods and sums for the Dashboard. Days are "2026-12-30" texts in India time, as the server sends them. */
const DAY = 86400000;
const toMs = (day) => Date.parse(`${day}T00:00:00Z`);
const toDay = (ms) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (day, n) => toDay(toMs(day) + n * DAY);
export const addMonths = (day, n) => { const d = new Date(toMs(day)); return toDay(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)); };
export const dayWords = (day, options) => new Date(toMs(day)).toLocaleDateString("en-IN", { timeZone: "UTC", ...options });
const short = (day) => dayWords(day, { day: "numeric", month: "short" });

export const PERIODS = [
    { key: "7", label: "7 days", before: "the 7 days before", days: 7, step: 1 },
    { key: "30", label: "30 days", before: "the 30 days before", days: 30, step: 1 },
    { key: "91", label: "3 months", before: "the 3 months before", days: 91, step: 7 },
    { key: "year", label: "12 months", before: "the year before" },
];

/** One column per month, starting with the month of `from`. */
export const months = (from, count) => Array.from({ length: count }, (_, i) => {
    const start = addMonths(from, i);
    return { from: start, to: addDays(addMonths(start, 1), -1), label: dayWords(start, { month: "long", year: "numeric" }), tick: dayWords(start, { month: "short" }) };
});

/** The columns of a period ({ from, to, label, tick }), and the same length of time before it. */
export function frame(period, today) {
    if (period.key === "year") {
        const from = addMonths(today, -11);
        const lastYear = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`.replace("-02-29", "-02-28");
        return { columns: months(from, 12), from, before: { from: addMonths(from, -12), to: lastYear } };
    }
    const from = addDays(today, 1 - period.days);
    const columns = Array.from({ length: period.days / period.step }, (_, i) => {
        const start = addDays(from, i * period.step);
        const end = addDays(start, period.step - 1);
        return { from: start, to: end, label: period.step > 1 ? `${short(start)} to ${short(end)}` : dayWords(start, { weekday: "short", day: "numeric", month: "short" }), tick: short(start) };
    });
    return { columns, from, before: { from: addDays(from, -period.days), to: addDays(from, -1) } };
}

const total = (rows) => rows.reduce((sum, r) => ({ money: sum.money + r.money, bookings: sum.bookings + r.bookings, people: sum.people + r.people }), { money: 0, bookings: 0, people: 0 });
export const between = (rows, from, to) => rows.filter((r) => r.day >= from && r.day <= to);
const newPeople = (rows, from, to) => between(rows, from, to).reduce((sum, r) => sum + r.count, 0);

export function summarise(data, period) {
    const { columns, from, before } = frame(period, data.today);
    const rows = between(data.sales, from, data.today);
    const trips = new Map();
    for (const r of rows) {
        const trip = trips.get(r.event_id) || { id: r.event_id, money: 0, bookings: 0, people: 0, title: "Deleted event", ...data.trips[r.event_id] };
        trip.money += r.money;
        trip.bookings += r.bookings;
        trip.people += r.people;
        trips.set(r.event_id, trip);
    }
    return {
        now: { ...total(rows), customers: newPeople(data.customers.new, from, data.today) },
        before: { ...total(between(data.sales, before.from, before.to)), customers: newPeople(data.customers.new, before.from, before.to) },
        columns: columns.map((c) => ({ ...c, ...total(between(rows, c.from, c.to)) })),
        trips: [...trips.values()].sort((a, b) => b.money - a.money).slice(0, 5),
    };
}

export const rupees = (value) => `₹${Math.round(value || 0).toLocaleString("en-IN")}`;
export const shortRupees = (value) => {
    const cut = (n) => String(Number(n.toFixed(1)));
    if (value >= 10000000) return `₹${cut(value / 10000000)}Cr`;
    if (value >= 100000) return `₹${cut(value / 100000)}L`;
    if (value >= 1000) return `₹${cut(value / 1000)}k`;
    return `₹${Math.round(value)}`;
};
export const plural = (n, one, many = `${one}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;

/** The top of the chart's scale: 1, 2, 3, 4, 6 or 8 times a power of ten. */
export function niceTop(max) {
    const power = 10 ** Math.floor(Math.log10(max));
    return [1, 2, 3, 4, 6, 8, 10].map((n) => n * power).find((n) => n >= max);
}

export const dayText = (iso) => new Date(iso).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
export const timeText = (iso) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

/** "Today", "Tomorrow", "In 5 days" for a trip date (India time, no offset). */
export function daysUntil(iso, today) {
    const n = Math.round((toMs(iso.slice(0, 10)) - toMs(today)) / DAY);
    return n <= 0 ? "Today" : n === 1 ? "Tomorrow" : `In ${n} days`;
}

/** "5 min ago", "3 h ago", then the date. */
export function ago(iso, now = Date.now()) {
    const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
    if (minutes < 60) return minutes < 1 ? "Just now" : `${minutes} min ago`;
    if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
    return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}
