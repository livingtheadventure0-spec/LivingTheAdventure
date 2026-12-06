// "Receipt" on the profile page: downloads the payment receipt PDF made by the
// server (Backend/receipts). Works for paid bookings, also cancelled + refunded ones.
import { API_BASE_URL } from "../api/config.js";

const PAID = ["SUCCESS", "PAID", "CAPTURED", "REFUNDED", "PARTIALLY_REFUNDED"];

export const hasReceipt = (booking) =>
    PAID.includes(String(booking?.payment_status).toUpperCase())
    || String(booking?.booking_status).toUpperCase() === "CONFIRMED";

export async function downloadReceipt(user, bookingId) {
    if (!user) throw new Error("Please sign in again.");
    const token = await user.getIdToken();
    const res = await fetch(`${API_BASE_URL}/receipts/${encodeURIComponent(bookingId)}`, {
        headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
        let message = "Couldn't get the receipt. Please try again.";
        try { message = (await res.json())?.detail || message; } catch { /* not JSON */ }
        throw new Error(typeof message === "string" ? message : "Couldn't get the receipt.");
    }
    const blob = await res.blob();
    const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "")?.[1]
        || `Receipt-${String(bookingId).slice(0, 8)}.pdf`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}
