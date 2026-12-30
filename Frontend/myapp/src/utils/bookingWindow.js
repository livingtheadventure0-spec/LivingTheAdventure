// Booking closes 1 hour before departure, separately for each pickup (Pune can be
// closed while the base village is still open). The server decides for real: Backend/schedule/booking_window.py.
const HOUR = 3_600_000;
const PICKUP_LIMIT = 72 * HOUR; // an earlier pickup is an old date left on the form

/** Trip times are saved as India time without an offset. */
const indiaTime = (value) => {
    const text = String(value || "");
    const hasOffset = /(Z|[+-]\d{2}:?\d{2})$/.test(text.slice(10));
    return new Date(hasOffset ? text : `${text.length === 10 ? `${text}T00:00` : text}+05:30`).getTime();
};

/** When booking from one pickup closes (never later than 1 hour before the trip starts). */
export function pickupClosesAt(scheduleData, pickup) {
    const start = indiaTime(scheduleData?.basic_details?.start_datetime);
    if (!Number.isFinite(start)) return null;
    const leaves = indiaTime(pickup?.pickup_datetime);
    return (Number.isFinite(leaves) && leaves >= start - PICKUP_LIMIT ? Math.min(leaves, start) : start) - HOUR;
}

export function pickupClosed(scheduleData, pickup, now = Date.now()) {
    const closes = pickupClosesAt(scheduleData, pickup);
    return closes === null || now >= closes;
}

/** The pickups of a date that can still be booked. */
export const openPickups = (scheduleData, now = Date.now()) =>
    (scheduleData?.pickups || []).filter((pickup) => !pickupClosed(scheduleData, pickup, now));

/** Seats that can be booked on a date now. null = no limit (a base village has no vehicle). */
export function openSeats(scheduleData, now = Date.now()) {
    const open = openPickups(scheduleData, now);
    // Each pickup has its own vehicle (Backend/schedule/seats.py). Without that, the team's own number counts.
    if (!open.length || !open.every((pickup) => "room" in pickup)) {
        const seats = scheduleData?.capacity_pricing?.seats_available;
        return seats === null || seats === undefined || seats === "" || !Number.isFinite(Number(seats)) ? null : Number(seats);
    }
    const seats = open.reduce((sum, pickup) => sum + (pickup.seats_left || 0), 0);
    return !seats && open.some((pickup) => pickup.room === null) ? null : seats;
}

/** The whole date closes with its last pickup. */
export function bookingClosesAt(scheduleData) {
    const pickups = scheduleData?.pickups?.length ? scheduleData.pickups : [null];
    const times = pickups.map((pickup) => pickupClosesAt(scheduleData, pickup));
    return times.includes(null) ? null : Math.max(...times);
}

export function bookingClosed(scheduleData, now = Date.now()) {
    const closes = bookingClosesAt(scheduleData);
    return closes === null || now >= closes;
}

/** "Sat, 19 Dec, 9:00 pm" in India time. */
export const closingTime = (closesAt) => new Date(closesAt).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true,
});
