// "Notify me" on a full trip date: talk to Backend/seat_alerts/api.py
import axios from "axios";
import { apiUrl } from "../../api/config.js";
import { shared } from "../../api/shared.js";

const auth = async (user) => ({ Authorization: `Bearer ${await user.getIdToken()}` });

/** My active alerts, keyed by schedule id. */
export function fetchMyAlerts(user, fresh = false) {
    return shared(`my-seat-alerts:${user.uid}`, async () => {
        const { data } = await axios.get(apiUrl("/seat-alerts/mine"), { headers: await auth(user) });
        return new Map((data?.alerts || []).map((a) => [a.schedule_id, a]));
    }, fresh ? 0 : 60_000);
}

export async function joinWaitlist(user, body) {
    const { data } = await axios.post(apiUrl("/seat-alerts"), body, { headers: await auth(user) });
    return data;
}

export async function leaveWaitlist(user, scheduleId) {
    await axios.delete(apiUrl(`/seat-alerts/${scheduleId}`), { headers: await auth(user) });
}
