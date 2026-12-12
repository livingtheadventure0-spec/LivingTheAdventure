import axios from "axios";

import { apiUrl } from "./config.js";

// Offers this signed-in customer can use (coupons the team chose to show them).
// With eventId: only the ones that work on that trip. Never throws: no offers on error.
export const fetchMyCoupons = async (token, eventId) => {
    try {
        const { data } = await axios.get(apiUrl("/coupons/mine"), {
            params: eventId ? { event_id: eventId } : {},
            headers: { Authorization: `Bearer ${token}` },
        });
        return data?.coupons || [];
    } catch {
        return [];
    }
};

// "Min 2 people · Booking ₹10,000+ · Valid till 31 Dec 2026"
export const couponRules = (c, { withTrips = false } = {}) => {
    const parts = [];
    if (withTrips) {
        if (c.event_titles?.length === 1) parts.push(`Only on ${c.event_titles[0]}`);
        else if (c.event_titles?.length > 1) parts.push(`On ${c.event_titles.length} trips`);
        else parts.push("Any trip");
    }
    if (c.min_people) parts.push(`Min ${c.min_people} people`);
    if (c.min_amount) parts.push(`Booking ₹${Math.round(c.min_amount).toLocaleString("en-IN")}+`);
    if (c.part_payment) parts.push(`Part payment: ₹${c.part_payment.advance_per_person.toLocaleString("en-IN")} per person first`);
    if (c.ends_text) parts.push(c.ends_text);
    return parts.join(" · ");
};
