// Trip reviews: talk to Backend/reviews/api.py
import axios from "axios";
import { apiUrl } from "../../api/config.js";
import { shared } from "../../api/shared.js";

const MAX_UPLOAD_BYTES = 3.8 * 1024 * 1024; // the server takes up to 4 MB per photo
const SENDABLE = ["image/jpeg", "image/png", "image/webp"];

const auth = async (user) => ({ Authorization: `Bearer ${await user.getIdToken()}` });

/** My reviews, keyed by booking id. Shared by every booking card on the Profile page. */
export function fetchMyReviews(user, fresh = false) {
    const key = `my-reviews:${user.uid}`;
    const load = async () => {
        const { data } = await axios.get(apiUrl("/reviews/mine"), { headers: await auth(user) });
        return new Map((data?.reviews || []).map((r) => [r.booking_id, r]));
    };
    return shared(key, load, fresh ? 0 : 60_000);
}

export async function saveReview(user, body) {
    const { data } = await axios.post(apiUrl("/reviews"), body, { headers: await auth(user) });
    return data;
}

export async function fetchTripReviews(eventId) {
    return shared(`trip-reviews:${eventId}`, async () => {
        const { data } = await axios.get(apiUrl(`/reviews/event/${eventId}`));
        return data;
    }, 5 * 60_000);
}

/** Photos are sent as they are. Only very large ones (or HEIC) are made smaller so they can be sent. */
async function shrink(file) {
    if (SENDABLE.includes(file.type) && file.size <= MAX_UPLOAD_BYTES) return file;
    const bitmap = await createImageBitmap(file).catch(() => null);
    if (!bitmap) throw new Error("This photo type can't be added. Please choose a JPG or PNG.");
    for (const [side, quality] of [[3200, 0.9], [2560, 0.88], [2048, 0.85], [1600, 0.82]]) {
        const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
        if (blob && blob.size <= MAX_UPLOAD_BYTES) return new File([blob], "photo.jpg", { type: "image/jpeg" });
    }
    throw new Error("This photo is too big. Please choose another one.");
}

export async function uploadReviewPhoto(user, file) {
    const ready = await shrink(file);
    const form = new FormData();
    form.append("file", ready);
    const { data } = await axios.post(apiUrl("/reviews/photos"), form, { headers: await auth(user) });
    return data; // { key, webp_key, url }
}

// ---- Private link from the "Rate your trip" email (no sign-in) ----

const linkPath = (token) => `/reviews/link/${encodeURIComponent(token)}`;

export async function fetchLinkReview(token) {
    const { data } = await axios.get(apiUrl(linkPath(token)));
    return data; // { booking_id, first_name, event_title, event_image, start_datetime, end_datetime, problem, review }
}

export async function saveLinkReview(token, body) {
    const { data } = await axios.post(apiUrl(linkPath(token)), body);
    return data;
}

export async function uploadLinkPhoto(token, file) {
    const ready = await shrink(file);
    const form = new FormData();
    form.append("file", ready);
    const { data } = await axios.post(apiUrl(`${linkPath(token)}/photos`), form);
    return data;
}
