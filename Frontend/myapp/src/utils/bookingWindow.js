// Booking closes 1 hour before the group leaves (the first pickup, often the night
// before the trip). The server decides for real: Backend/schedule/booking_window.py.
const HOUR = 3_600_000;
const PICKUP_LIMIT = 72 * HOUR; // an earlier pickup is an old date left on the form

/** Trip times are saved as India time without an offset. */
const indiaTime = (value) => {
    const text = String(value || "");
    const hasOffset = /(Z|[+-]\d{2}:?\d{2})$/.test(text.slice(10));
    return new Date(hasOffset ? text : `${text.length === 10 ? `${text}T00:00` : text}+05:30`).getTime();
};

export function bookingClosesAt(scheduleData) {
    const start = indiaTime(scheduleData?.basic_details?.start_datetime);
    if (!Number.isFinite(start)) return null;
    const pickups = (scheduleData.pickups || [])
        .map((p) => indiaTime(p?.pickup_datetime))
        .filter((time) => Number.isFinite(time) && time >= start - PICKUP_LIMIT);
    return Math.min(start, ...pickups) - HOUR;
}

export function bookingClosed(scheduleData, now = Date.now()) {
    const closes = bookingClosesAt(scheduleData);
    return closes === null || now >= closes;
}

/** "Sat, 19 Dec, 9:00 pm" in India time. */
export const closingTime = (scheduleData) => new Date(bookingClosesAt(scheduleData)).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true,
});
