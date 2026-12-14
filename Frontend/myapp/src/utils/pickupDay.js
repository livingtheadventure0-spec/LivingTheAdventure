// When the group leaves compared with the trip day. The admin and server use the same
// rule: Trips/tripText.js (isNightBefore) and Backend/schedule/booking_window.py.
const EVENING = 17;

/** Whole calendar days from the pickup to the trip start (0 = same day); null if a date is missing. */
function daysBefore(pickupValue, startValue) {
    if (!pickupValue || !startValue) return null;
    const p = new Date(pickupValue);
    const s = new Date(startValue);
    if (Number.isNaN(p.getTime()) || Number.isNaN(s.getTime())) return null;
    return Math.round((new Date(s.getFullYear(), s.getMonth(), s.getDate()) - new Date(p.getFullYear(), p.getMonth(), p.getDate())) / 86_400_000);
}

/** The pickup is on an earlier date than the trip, so the trip date needs showing too. */
export const pickupOnEarlierDay = (pickupValue, startValue) => daysBefore(pickupValue, startValue) > 0;

/** The pickup is in the evening (5 pm or later) of the day just before the trip. */
export const isNightBefore = (pickupValue, startValue) =>
    daysBefore(pickupValue, startValue) === 1 && new Date(pickupValue).getHours() >= EVENING;
