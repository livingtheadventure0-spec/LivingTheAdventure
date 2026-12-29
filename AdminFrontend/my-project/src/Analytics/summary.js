import { PERIODS as DASHBOARD_PERIODS, addDays, addMonths, between, dayWords, frame, months, plural, rupees } from "../Dashboard/numbers";

export const PERIODS = [...DASHBOARD_PERIODS.slice(1), { key: "all", label: "All time" }];

export const MEASURES = [
    { key: "money", label: "Money received", money: true },
    { key: "bookings", label: "Paid bookings" },
    { key: "people", label: "Travellers" },
    { key: "average", label: "Average booking", money: true },
];

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const HOURS = ["12 to 4 am", "4 to 8 am", "8 am to 12", "12 to 4 pm", "4 to 8 pm", "8 pm to 12"];
const EARLY = [[7, "Less than a week"], [14, "1 to 2 weeks"], [30, "2 to 4 weeks"], [60, "1 to 2 months"], [Infinity, "More than 2 months"]];
const GROUPS = [[1, "Alone"], [2, "2 people"], [4, "3 to 4 people"], [Infinity, "5 or more"]];
const METHODS = { upi: "UPI", cash: "Cash", card: "Card", netbanking: "Net banking", wallet: "Wallet", bank_transfer: "Bank transfer", other: "Other" };

const sum = (rows, pick) => rows.reduce((total, r) => total + pick(r), 0);
const totals = (paid) => {
    const money = sum(paid, (b) => b.money);
    return { money, bookings: paid.length, people: sum(paid, (b) => b.people), average: paid.length ? money / paid.length : 0 };
};
/** Rows counted by a name: [{ label, value }], biggest first. */
const countBy = (rows, name, amount = () => 1) => {
    const counts = new Map();
    for (const r of rows) counts.set(name(r), (counts.get(name(r)) || 0) + amount(r));
    return [...counts].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
};
const inSteps = (rows, steps, size) => steps.map(([most, label], i) => ({ label, value: rows.filter((r) => size(r) <= most && (i === 0 || size(r) > steps[i - 1][0])).length }));
const daysBetween = (a, b) => (Date.parse(b) - Date.parse(a)) / 86400000;

function timeFrame(period, data) {
    if (period.key !== "all") return frame(period, data.today);
    const first = data.bookings.reduce((day, b) => (b.day < day ? b.day : day), data.today);
    const from = addMonths(first, 0);
    const count = (Number(data.today.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(data.today.slice(5, 7)) - Number(from.slice(5, 7)) + 1;
    return { columns: months(from, count), from, before: null };
}

/** Everything the page shows, for one time and one kind of trip ("" = all). */
export function analyse(data, period, type) {
    const { columns, from, before } = timeFrame(period, data);
    const trips = new Map(data.trips.map((t) => [t.id, t]));
    const ofType = (row) => !type || trips.get(row.event_id)?.type === type;
    const now = (rows) => between(rows, from, data.today).filter(ofType);

    const started = now(data.bookings);
    const allPaid = data.bookings.filter((b) => b.status === "paid" && ofType(b));
    const paid = between(allPaid, from, data.today);
    const unpaid = started.filter((b) => b.status === "unpaid");
    const paidBefore = before ? between(allPaid, before.from, before.to) : null;

    // The same column, one period earlier.
    const earlier = (c) => {
        const shift = (day) => (period.key === "year" ? addMonths(day, -12) : addDays(day, -period.days));
        const to = period.key === "year" ? addDays(addMonths(c.from, -11), -1) : shift(c.to);
        return totals(between(allPaid, shift(c.from), to < before.to ? to : before.to));
    };

    const seats = now(data.dates);
    const reviews = now(data.reviews);
    const enquiries = now(data.enquiries);
    const byTrip = new Map();
    for (const b of paid) byTrip.set(b.event_id, [...(byTrip.get(b.event_id) || []), b]);
    const rows = [...byTrip].map(([id, list]) => {
        const dates = seats.filter((d) => d.event_id === id);
        const stars = data.reviews.filter((r) => r.event_id === id);
        const room = sum(dates, (d) => d.seats);
        return {
            title: "Deleted event", ...trips.get(id), id, ...totals(list),
            filled: room ? sum(dates, (d) => d.people) / room : null,
            rating: stars.length ? sum(stars, (r) => r.rating) / stars.length : null,
            ratings: stars.length,
        };
    });

    // Refunded bookings are not in "money received"; they count on the day the money went back.
    const back = data.bookings.filter((b) => b.status === "refunded" && ofType(b) && (b.refund_day || b.day) >= from);
    const price = sum(paid, (b) => b.price);
    const parts = { group: sum(paid, (b) => b.group_discount), coupon: sum(paid, (b) => b.coupon_discount), toPay: sum(paid, (b) => b.to_pay) };
    const money = totals(paid);

    const online = paid.filter((b) => !b.by_team);
    const heat = WEEKDAYS.map((day) => ({ day, hours: HOURS.map(() => 0) }));
    for (const b of online) heat[(new Date(`${b.started.slice(0, 10)}T00:00:00Z`).getUTCDay() + 6) % 7].hours[Math.floor(Number(b.started.slice(11, 13)) / 4)] += 1;

    const people = new Set(paid.map((b) => b.customer));
    const firstPaid = new Map();
    for (const b of data.bookings) if (b.status === "paid" && (firstPaid.get(b.customer) || "9") > b.day) firstPaid.set(b.customer, b.day);
    const returning = [...people].filter((c) => firstPaid.get(c) < from).length;
    const dated = paid.filter((b) => b.trip_day && b.trip_day >= b.started.slice(0, 10));

    return {
        now: money,
        before: paidBefore && totals(paidBefore),
        columns: columns.map((c) => ({ ...c, ...totals(between(paid, c.from, c.to)), before: before && earlier(c) })),
        funnel: { started: online.length + unpaid.length + started.filter((b) => b.status === "refunded" && !b.by_team).length, paid: online.length + started.filter((b) => b.status === "refunded" && !b.by_team).length, unpaid: unpaid.length, unpaidMoney: sum(unpaid, (b) => b.price - b.group_discount - b.coupon_discount), byTeam: paid.length - online.length },
        price: { full: price, ...parts, other: price - parts.group - parts.coupon - parts.toPay - money.money, received: money.money },
        refunds: { count: back.length, money: sum(back, (b) => b.refunded), kept: sum(back, (b) => b.money - b.refunded) },
        trips: rows,
        unsold: data.trips.filter((t) => t.live && (!type || t.type === type) && !byTrip.has(t.id)).sort((a, b) => a.title.localeCompare(b.title)),
        heat,
        early: inSteps(dated, EARLY, (b) => daysBetween(b.started.slice(0, 10), b.trip_day) + 0.5),
        groups: inSteps(paid, GROUPS, (b) => b.people),
        cities: countBy(paid, (b) => b.city || "Not given", (b) => b.people).slice(0, 6),
        methods: countBy(paid, (b) => (b.method ? METHODS[b.method] || b.method : b.by_team ? "Added by the team" : "Online (Razorpay)")).slice(0, 5),
        coupons: countBy(paid.filter((b) => b.coupon), (b) => b.coupon).slice(0, 5).map((c) => ({ ...c, money: sum(paid.filter((b) => b.coupon === c.label), (b) => b.coupon_discount) })),
        customers: { total: people.size, returning, joined: type ? null : sum(between(data.customers.new, from, data.today), (d) => d.count) },
        enquiries: { total: enquiries.length, booked: enquiries.filter((e) => e.status === "BOOKED").length, waiting: enquiries.filter((e) => e.status === "NEW").length },
        reviews: { total: reviews.length, average: reviews.length ? sum(reviews, (r) => r.rating) / reviews.length : null, stars: [5, 4, 3, 2, 1].map((n) => ({ label: `${n} star${n > 1 ? "s" : ""}`, value: reviews.filter((r) => r.rating === n).length })) },
    };
}

/** Up to three plain sentences about what stands out. Nothing below 5 bookings: that would be chance. */
export function standsOut(s) {
    const out = [];
    if (s.now.bookings < 5) return out;
    const best = [...s.trips].sort((a, b) => b.money - a.money)[0];
    if (s.trips.length > 1) out.push({ key: "trip", title: best.title, text: `brings in ${Math.round((best.money / s.now.money) * 100)}% of the money (${rupees(best.money)})` });
    const spots = s.heat.flatMap(({ day, hours }) => hours.map((n, i) => ({ day, hour: HOURS[i], n }))).sort((a, b) => b.n - a.n);
    if (spots[0].n > 1 && spots[0].n > spots[1].n) out.push({ key: "time", title: `${spots[0].day}, ${spots[0].hour}`, text: `is when most people book (${plural(spots[0].n, "booking")})` });
    const early = s.early.reduce((a, b) => (b.value > a.value ? b : a));
    if (early.value) out.push({ key: "early", title: `${early.label} before the trip`, text: `is when ${Math.round((early.value / sum(s.early, (e) => e.value)) * 100)}% of bookings are made` });
    return out;
}

/** "1 Dec 2026 to 30 Dec 2026" */
export function periodDates(period, data) {
    const day = (d) => dayWords(d, { day: "numeric", month: "short", year: "numeric" });
    return `${day(timeFrame(period, data).from)} to ${day(data.today)}`;
}
