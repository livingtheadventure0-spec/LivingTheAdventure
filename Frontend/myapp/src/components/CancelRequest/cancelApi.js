// Cancel requests from Profile: talk to Backend/cancel_requests/api.py
import axios from "axios";
import { apiUrl } from "../../api/config.js";
import { shared } from "../../api/shared.js";

const auth = async (user) => ({ Authorization: `Bearer ${await user.getIdToken()}` });

/** My requests, keyed by booking id. Shared by every booking card on the Profile page. */
export function fetchMyCancelRequests(user, fresh = false) {
    return shared(`my-cancel-requests:${user.uid}`, async () => {
        const { data } = await axios.get(apiUrl("/cancel-requests/mine"), { headers: await auth(user) });
        return new Map((data?.requests || []).map((r) => [r.booking_id, r]));
    }, fresh ? 0 : 60_000);
}

export async function fetchCancelQuote(user, bookingId) {
    const { data } = await axios.get(apiUrl(`/cancel-requests/quote/${bookingId}`), { headers: await auth(user) });
    return data;
}

export async function sendCancelRequest(user, body) {
    const { data } = await axios.post(apiUrl("/cancel-requests"), body, { headers: await auth(user) });
    return data;
}

export async function withdrawCancelRequest(user, bookingId) {
    await axios.delete(apiUrl(`/cancel-requests/${bookingId}`), { headers: await auth(user) });
}
