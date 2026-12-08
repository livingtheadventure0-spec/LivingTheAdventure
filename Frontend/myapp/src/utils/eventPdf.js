// "Download PDF" on the event page: builds a designed A4 event guide in the
// browser and downloads it as a real .pdf file (no print dialog, no pop-ups).
// The PDF library is loaded only when the button is tapped.
import whiteLogo from "../assets/livinglogowhite.png";
import { apiUrl } from "../api/config.js";

const SITE_URL = "https://www.livingtheadventure.in";
const PHONE_DISPLAY = "+91 93077 85807";
const WHATSAPP_NUMBER = "919307785807";
const CONTACT_EMAIL = "info@livingtheadventure.in";
const BUSINESS_ADDRESS = "Benkar Nagar, Dhayari, Pune, Khadewadi, Maharashtra 411041, India";

// Keep only characters the PDF font can draw (Latin, punctuation, ₹); drops emoji and symbols like ▶.
const clean = (value) => String(value ?? "")
    .replace(/[^\u0020-\u024F\u2000-\u206F\u20B9\u2122]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const readable = (value) => {
    if (value === null || value === undefined || value === "") return "";
    if (Array.isArray(value)) return value.map(readable).filter(Boolean).join(", ");
    if (typeof value === "object") {
        return clean(value.name || value.title || value.label || value.text || value.description
            || Object.values(value).map(readable).filter(Boolean).join(" · "));
    }
    return clean(value);
};

const toList = (value) => (Array.isArray(value) ? value.map(readable).filter(Boolean) : []);

/** Turn a free-text field (new lines, bullets, or a comma list) into bullet points. */
function textToBullets(text) {
    if (!text) return [];
    const lines = String(text)
        .split(/\r?\n+/)
        .map((line) => clean(line).replace(/^(?:[•*\-–▪●]|\d+[.)])\s*/, "").trim())
        .filter((line) => line && /[\p{L}\p{N}]/u.test(line));
    if (lines.length === 1 && (lines[0].match(/,/g) || []).length >= 3 && !/[.!?]\s/.test(lines[0])) {
        return lines[0].split(",").map((item) => item.trim()).filter(Boolean);
    }
    // Short lines ending in ":" ("7 to 14 Days Prior to Departure:") are sub-headings.
    return lines.map((line) => (line.length <= 70 && /:$/.test(line) && lines.length > 1
        ? { heading: true, text: line.replace(/:$/, "") }
        : line));
}

function parseItinerary(value) {
    if (Array.isArray(value)) return value;
    if (!value || typeof value !== "string") return [];
    try {
        const parsed = JSON.parse(value);
        if (Array.isArray(parsed)) return parsed;
    } catch { /* older plain-text format */ }
    return value
        .split(/[;\n]+/)
        .map((title, index) => ({ day: index + 1, title: title.trim(), description: "", activities: [] }))
        .filter((day) => day.title);
}

const TIME_RE = /^(\d{1,2}(?:[:.]\d{2})?\s*(?:AM|PM|am|pm)|\d{1,2}[:.]\d{2})\s*[-–—:]?\s*(.+)$/;

/** Steps for one day: [{time, text}] or {heading, text} for lines like "Pune". */
function stepsFor(day) {
    if (Array.isArray(day.activities) && day.activities.length) {
        const steps = day.activities
            .map((item) => (typeof item === "string"
                ? { time: "", text: clean(item) }
                : { time: clean(item.time), text: clean(item.activity || item.description || item.title) }))
            .filter((step) => step.time || step.text);
        const notes = textToBullets(day.description).map((item) => (typeof item === "object" ? { heading: true, text: item.text } : { time: "", text: item }));
        return [...steps, ...notes];
    }
    return String(day.description || "")
        .split(/\r?\n+/)
        .map((line) => clean(line).replace(/^[•*\-–▪●]\s*/, "").trim())
        .filter((line) => line && /[\p{L}\p{N}]/u.test(line))
        .map((line) => {
            const match = line.match(TIME_RE);
            if (match) return { time: match[1].toUpperCase().replace(/\s+/g, " "), text: match[2].trim() };
            if (line.length <= 32 && !/[.!?]$/.test(line)) return { heading: true, text: line };
            return { time: "", text: line };
        });
}

const dateLabel = (date) => date.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const timeLabel = (date) => date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase();

function buildBatches(schedules) {
    const rows = [];
    let discount = null;
    for (const schedule of schedules) {
        const data = schedule?.schedule_data || {};
        const start = new Date(data.basic_details?.start_datetime);
        const pickups = Array.isArray(data.pickups) && data.pickups.length ? data.pickups : [null];
        pickups.forEach((pickup, index) => {
            const when = pickup?.pickup_datetime ? new Date(pickup.pickup_datetime) : start;
            const valid = !Number.isNaN(when.getTime());
            const startValid = !Number.isNaN(start.getTime());
            // Show the pickup's own date (it can be the night before the trip), else the trip start.
            const day = valid ? when : start;
            const nightBefore = valid && startValid
                && new Date(when.getFullYear(), when.getMonth(), when.getDate()) < new Date(start.getFullYear(), start.getMonth(), start.getDate());
            rows.push({
                sortKey: (valid ? when.getTime() : startValid ? start.getTime() : 0) + (pickup?.order_number ?? index) / 1000,
                date: valid || startValid ? dateLabel(day) : "—",
                pickup: pickup ? [clean(pickup.city_name), clean(pickup.pickup_point)].filter(Boolean).join(" · ") || "—" : "—",
                time: pickup && valid ? timeLabel(when) : "—",
                // Night pickups: say so, with the day the trip itself happens.
                tripDate: nightBefore ? start.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }) : "",
                price: Number(pickup?.price_per_person) > 0 ? Number(pickup.price_per_person) : null,
            });
            const offer = (pickup?.discounts || []).find((item) => Number(item?.value) > 0);
            if (offer && !discount) {
                discount = {
                    label: clean(offer.label) || "Discount",
                    value: Number(offer.value),
                    isPercent: String(offer.type).toLowerCase().startsWith("percent"),
                    min: Number(offer.min_group_size) || 0,
                };
            }
        });
    }
    rows.sort((a, b) => a.sortKey - b.sortKey);
    return { rows: rows.slice(0, 14), discount };
}

/** Load any image (also WebP) and re-encode it as a compact JPEG/PNG data URL the PDF can embed.
 * The photo CDN sometimes answers without CORS headers (the browser then blocks the
 * photo and the PDF had an empty cover); `fallback` is our API's copy of the same photo. */
async function toDataUrl(url, { maxWidth = 1400, type = "image/jpeg", quality = 0.82, fallback } = {}) {
    const direct = url ? await encodeImage(url, { maxWidth, type, quality }) : null;
    return direct || (fallback ? encodeImage(fallback, { maxWidth, type, quality }) : null);
}

async function encodeImage(url, { maxWidth, type, quality }) {
    try {
        const response = await fetch(url, { mode: "cors", cache: "no-store" });
        if (!response.ok) return null;
        const bitmap = await createImageBitmap(await response.blob());
        const scale = Math.min(1, maxWidth / bitmap.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close?.();
        return canvas.toDataURL(type, quality);
    } catch {
        return null; // a missing photo should never stop the PDF
    }
}

const fileNameFor = (title) => `${String(title || "event").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "event"}-Living-The-Adventure.pdf`;

/**
 * Build and download the event guide.
 * @param event      the event from the API
 * @param schedules  upcoming schedules (array) or a single schedule
 */
export async function downloadEventPdf(event, schedules = []) {
    if (!event) return;
    const scheduleList = (Array.isArray(schedules) ? schedules : [schedules]).filter((item) => item?.schedule_data);

    const [{ pdf }, { default: EventPdfDocument }, QRCode, React] = await Promise.all([
        import("@react-pdf/renderer"),
        import("./eventPdfDocument.jsx"),
        import("qrcode"),
        import("react"),
    ]);

    const eventUrl = `${SITE_URL}/eventDetails/${event.id ?? event.event_id ?? ""}`;
    const title = clean(event.title) || "Event details";
    const heroUrl = event.cover_image_url || event.poster_horizontal_1_url || event.poster_vertical_3_url;
    // Keep each photo's place in the event's gallery list (the API fallback asks for it by number).
    const galleryUrls = (Array.isArray(event.gallery_image_urls) ? event.gallery_image_urls : [])
        .map((url, index) => ({ url, index }))
        .filter(({ url }) => url && url !== heroUrl)
        .slice(0, 6);
    const viaApi = (which, i = 0) => (event.id ? apiUrl(`/events/${event.id}/pdf-image?which=${which}&i=${i}&v=2`) : null);

    const [hero, logo, qr, ...gallery] = await Promise.all([
        toDataUrl(heroUrl, { maxWidth: 1600, fallback: heroUrl && viaApi("hero") }),
        toDataUrl(new URL(whiteLogo, window.location.origin).href, { maxWidth: 400, type: "image/png" }),
        QRCode.toDataURL(eventUrl, { margin: 1, width: 360, color: { dark: "#0B0F14", light: "#FFFFFF" } }).catch(() => null),
        ...galleryUrls.map(({ url, index }) => toDataUrl(url, { maxWidth: 700, quality: 0.78, fallback: viaApi("gallery", index) })),
    ]);

    const { rows: batches, discount } = buildBatches(scheduleList);
    const prices = batches.map((row) => row.price).filter(Boolean);
    const days = Number(event.duration_days) || 0;
    const nights = Number(event.duration_nights) || 0;
    const duration = days || nights ? (nights ? `${days} Days / ${nights} Nights`.replace(/^1 Days/, "1 Day").replace(/ 1 Nights$/, " 1 Night") : `${days} ${days === 1 ? "Day" : "Days"}`) : "";
    const difficulty = clean(event.trek_difficulty_level || event.adventure_difficulty_level || event.peak_difficulty_level);

    const facts = [
        ["Duration", duration],
        ["Difficulty", difficulty],
        ["Activity", clean(event.adventure_activity_category || event.event_type)],
        ["Minimum age", event.age_requirement ? `${event.age_requirement}+ years` : ""],
        ["Group size", event.max_participants_allowed ? `Up to ${event.max_participants_allowed}` : ""],
        ["Status", clean(event.state)],
    ].filter(([, value]) => value);

    const data = {
        title,
        location: clean(event.location).replace(/\.$/, ""),
        eventType: clean(event.event_type),
        description: clean(event.short_description || event.seo_description),
        chips: [clean(event.event_type), clean(event.adventure_activity_category), difficulty && `${difficulty} level`]
            .filter(Boolean)
            .filter((chip, index, all) => all.findIndex((other) => other.toLowerCase() === chip.toLowerCase()) === index),
        facts,
        price: prices.length ? Math.min(...prices) : null,
        nextBatch: batches[0]?.date && batches[0].date !== "—" ? batches[0].date : "",
        batches,
        discount,
        itinerary: parseItinerary(event.itinerary).map((day, index) => ({
            title: clean(day.title) || `Day ${index + 1}`,
            steps: stepsFor(day),
        })),
        highlights: toList(event.highlights),
        included: toList(event.included_services),
        excluded: toList(event.excluded_services),
        thingsToCarry: textToBullets(event.things_to_carry_text),
        fitness: [...textToBullets(event.fitness_requirement), event.age_requirement ? `Minimum age: ${event.age_requirement} years` : ""].filter(Boolean),
        safety: textToBullets(event.safety_guidelines_text),
        cancellation: textToBullets(event.cancellation_policy_text),
        images: { hero, gallery: gallery.filter(Boolean) },
        logo,
        qr,
        eventUrl,
        whatsappUrl: `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(`Hi Living The Adventure, I'm interested in ${title}: ${eventUrl}`)}`,
        phone: PHONE_DISPLAY,
        email: CONTACT_EMAIL,
        address: BUSINESS_ADDRESS,
    };

    const blob = await pdf(React.createElement(EventPdfDocument, { data })).toBlob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileNameFor(title);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    return blob;
}
