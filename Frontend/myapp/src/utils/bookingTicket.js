// "Download ticket" on the profile page: builds a one-page PDF ticket for a booking
// in the browser. The PDF library is loaded only when the button is tapped.
import whiteLogo from "../assets/livinglogowhite.png";
import { saveFile } from "./saveFile.js";

export const SITE_URL = "https://www.livingtheadventure.in";
export const WHATSAPP_NUMBER = "919307785807";
const PHONE_DISPLAY = "+91 93077 85807";
const CONTACT_EMAIL = "info@livingtheadventure.in";
const BUSINESS_ADDRESS = "Benkar Nagar, Dhayari, Pune, Maharashtra 411041";

// Keep only characters the PDF font can draw.
const clean = (value) => String(value ?? "")
    .replace(/[^\u0020-\u024F\u2000-\u206F\u20B9\u2122]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const dateTime = (value) => {
    if (!value) return "To be confirmed";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return clean(value);
    return date.toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true })
        .replace(/\b(am|pm)\b/, (m) => m.toUpperCase());
};

export const money = (amount, currency = "INR") => {
    const value = Number(amount || 0);
    if ((currency || "INR") === "INR") return `₹${value.toLocaleString("en-IN", { maximumFractionDigits: value % 1 ? 2 : 0 })}`;
    return `${currency} ${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const pretty = (value, fallback) => {
    const text = String(value || fallback).replaceAll("_", " ").toLowerCase();
    return text.charAt(0).toUpperCase() + text.slice(1);
};

/** A booking counts as confirmed once it is confirmed or its payment succeeded. */
export const isConfirmedBooking = (booking) =>
    String(booking?.booking_status).toUpperCase() === "CONFIRMED"
    || ["SUCCESS", "PAID", "CAPTURED"].includes(String(booking?.payment_status).toUpperCase());

async function logoDataUrl() {
    try {
        const response = await fetch(new URL(whiteLogo, window.location.origin).href);
        if (!response.ok) return null;
        const blob = await response.blob();
        return await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(blob);
        });
    } catch {
        return null;
    }
}

/** `hidePrices`: for the person travelling on a travel partner's booking. */
export async function downloadBookingTicket(booking, { hidePrices = false } = {}) {
    if (!booking) return;
    const [{ pdf }, { default: BookingTicketDocument }, QRCode, React] = await Promise.all([
        import("@react-pdf/renderer"),
        import("./bookingTicketDocument.jsx"),
        import("qrcode"),
        import("react"),
    ]);

    const reference = String(booking.booking_id);
    const [logo, qr] = await Promise.all([
        logoDataUrl(),
        QRCode.toDataURL(reference, { margin: 1, width: 320, color: { dark: "#0A0A0A", light: "#FFFFFF" } }).catch(() => null),
    ]);

    const people = Number(booking.number_of_people) || 1;
    const currency = booking.currency || "INR";
    const payment = [];
    if (Number(booking.price_per_person) > 0) payment.push([{ amount: money(booking.price_per_person, currency), text: ` x ${people} ${people === 1 ? "person" : "people"}` }, money(booking.subtotal || booking.price_per_person * people, currency)]);
    if (Number(booking.discount_amount) > 0) payment.push([{ text: "Discount" }, `- ${money(booking.discount_amount, currency)}`]);
    // Pay part now, rest later: show what's paid and what's left.
    if (Number(booking.balance_due) > 0) {
        const due = new Date(`${booking.balance_due_by}T00:00:00`);
        const dueText = Number.isNaN(due.getTime()) ? "before the trip" : due.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
        payment.push([{ text: "Paid so far" }, money(booking.amount_paid, currency)]);
        payment.push([{ text: `Balance due by ${dueText}` }, money(booking.balance_due, currency)]);
    }

    // Pickup on an earlier calendar day than the trip start = leaves the night before.
    const pickupAt = new Date(booking.pickup_datetime);
    const startAt = new Date(booking.start_datetime);
    const nightBefore = !Number.isNaN(pickupAt.getTime()) && !Number.isNaN(startAt.getTime())
        && new Date(pickupAt.getFullYear(), pickupAt.getMonth(), pickupAt.getDate()) < new Date(startAt.getFullYear(), startAt.getMonth(), startAt.getDate());
    const tripDay = (value) => new Date(value).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

    const pickup = [clean(booking.pickup_point), clean(booking.pickup_city)].filter(Boolean).join(", ");
    const title = clean(booking.event_title) || "Adventure event";

    const data = {
        title,
        location: clean(booking.event_location).replace(/\.$/, ""),
        status: pretty(booking.booking_status, "Confirmed"),
        details: [
            ...(booking.traveller_name ? [["Participant", clean(booking.traveller_name)]] : []),
            // The pickup date/time is what travellers need (it can be the night before the trip).
            booking.pickup_datetime
                ? ["Pickup date & time", dateTime(booking.pickup_datetime) + (nightBefore ? "\nNight before the trip" : "")]
                : ["Departure", dateTime(booking.start_datetime)],
            ...(nightBefore ? [["Trip date", tripDay(booking.start_datetime)]] : []),
            ["Pickup point", pickup || "Not specified"],
            ["Return", dateTime(booking.end_datetime)],
            ["Travellers", `${people} ${people === 1 ? "person" : "people"}`],
            ...(hidePrices ? [] : [["Payment", pretty(booking.payment_status, "Unknown")]]),
        ],
        payment: hidePrices ? null : payment,
        total: money(booking.final_amount, currency),
        reference,
        qr,
        logo,
        bookedOn: booking.created_at ? new Date(booking.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—",
        phone: PHONE_DISPLAY,
        email: CONTACT_EMAIL,
        address: BUSINESS_ADDRESS,
        eventUrl: `${SITE_URL}/eventDetails/${booking.event_id ?? ""}`,
    };

    const blob = await pdf(React.createElement(BookingTicketDocument, { data })).toBlob();
    await saveFile(blob, `Ticket-${title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "")}-${reference.slice(0, 8)}.pdf`);
}
