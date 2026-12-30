// "Download PDF" on the event page: builds a designed A4 event guide in the
// browser and downloads it as a real .pdf file (no print dialog, no pop-ups).
// The PDF library is loaded only when the button is tapped.
import { dayLabel, dayTitle, startsNightBefore } from "./dayPlan.js";
import whiteLogo from "../assets/livinglogowhite.png";
import { apiUrl } from "../api/config.js";
import { isNightBefore, pickupOnEarlierDay } from "./pickupDay.js";
import { COVER } from "./pdfCover.js";
import { saveFile } from "./saveFile.js";
import { serviceList } from "./serviceList.js";

const SITE_URL = "https://www.livingtheadventure.in";
const PHONE_DISPLAY = "+91 93077 85807";
const WHATSAPP_NUMBER = "919307785807";
const CONTACT_EMAIL = "info@livingtheadventure.in";
const BUSINESS_ADDRESS = "Benkar Nagar, Dhayari, Pune, Khadewadi, Maharashtra 411041, India";

// Keep only characters the PDF font can draw (Latin, punctuation, ₹); drops emoji and symbols like ▶.
const clean = (value) => String(value ?? "")
    .replace(/\*\*/g, "")
    .replace(/\s*[→➜➔]\s*/g, " – ")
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

/** A list without its own dashes, empty rows and repeated rows. */
const toList = (value) => (Array.isArray(value)
    ? [...new Set(value.map((item) => readable(item).replace(/^[•*\-–]\s*/, "")).filter(Boolean))]
    : []);

/** A note keeps its own lines. */
const cleanLines = (value) => String(value ?? "").split(/\r?\n/).map(clean).filter(Boolean).join("\n");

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
            rows.push({
                sortKey: (valid ? when.getTime() : startValid ? start.getTime() : 0) + (pickup?.order_number ?? index) / 1000,
                date: valid || startValid ? dateLabel(day) : "—",
                pickup: pickup ? [clean(pickup.city_name), clean(pickup.pickup_point)].filter(Boolean).join(" · ") || "—" : "—",
                time: pickup && valid ? timeLabel(when) : "—",
                // Pickup on an earlier day: also show the day the trip itself happens.
                nightBefore: isNightBefore(pickup?.pickup_datetime, data.basic_details?.start_datetime),
                tripDate: pickupOnEarlierDay(pickup?.pickup_datetime, data.basic_details?.start_datetime) ? start.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }) : "",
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

async function loadBitmap(url) {
    try {
        const response = await fetch(url, { mode: "cors", cache: "no-store" });
        return response.ok ? await createImageBitmap(await response.blob()) : null;
    } catch {
        return null; // a missing photo should never stop the PDF
    }
}

function newCanvas(width, height) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width);
    canvas.height = Math.round(height);
    return [canvas, canvas.getContext("2d")];
}

async function encodeImage(url, { maxWidth, type, quality }) {
    const bitmap = await loadBitmap(url);
    if (!bitmap) return null;
    const scale = Math.min(1, maxWidth / bitmap.width);
    const [canvas, ctx] = newCanvas(bitmap.width * scale, bitmap.height * scale);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    return canvas.toDataURL(type, quality);
}

/** The first of `urls` that loads. */
async function firstBitmap(urls) {
    for (const url of urls.filter(Boolean)) {
        const bitmap = await loadBitmap(url);
        if (bitmap) return bitmap;
    }
    return null;
}

/** The cover photo, cut to the cover's shape and shaded so it melts into the black page. */
async function coverImage(urls, { width, height }) {
    const bitmap = await firstBitmap(urls);
    if (!bitmap) return null;
    const [canvas, ctx] = newCanvas(1500, (1500 * height) / width);
    const scale = Math.max(canvas.width / bitmap.width, canvas.height / bitmap.height);
    const w = bitmap.width * scale;
    const h = bitmap.height * scale;
    ctx.drawImage(bitmap, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    bitmap.close?.();
    const shade = ctx.createLinearGradient(0, 0, 0, canvas.height);
    [[0, 0.6], [0.25, 0.15], [0.5, 0.2], [0.8, 0.8], [1, 1]].forEach(([stop, dark]) => shade.addColorStop(stop, `rgba(10,10,10,${dark})`));
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.84);
}

/** The name picture chosen in the admin, with a soft shadow: { src, width, height } in PDF points. */
async function titlePicture(urls) {
    const bitmap = await firstBitmap(urls);
    if (!bitmap) return null;
    // The same share of the cover as the name picture has in the website's banner.
    const fit = Math.min(210 / bitmap.width, 84 / bitmap.height);
    const width = bitmap.width * fit;
    const height = bitmap.height * fit;
    const sharp = Math.min(4, 1 / fit); // pixels for each point
    const [canvas, ctx] = newCanvas(width * sharp, height * sharp);
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 5 * sharp;
    ctx.shadowOffsetY = 1.5 * sharp;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    return { src: canvas.toDataURL("image/png"), width, height };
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
    const art = event.title_art?.show === "image" ? event.title_art : null;
    // Wide photos first, like the top of the trip page: tall posters can have the name printed on them.
    const heroUrl = event.poster_horizontal_1_url || event.cover_image_url || event.poster_vertical_3_url;
    // Keep each photo's place in the event's gallery list (the API fallback asks for it by number).
    const galleryUrls = (Array.isArray(event.gallery_image_urls) ? event.gallery_image_urls : [])
        .map((url, index) => ({ url, index }))
        .filter(({ url }) => url && url !== heroUrl)
        .slice(0, 6);
    const viaApi = (which, i = 0) => (event.id ? apiUrl(`/events/${event.id}/pdf-image?which=${which}&i=${i}&v=2`) : null);

    const [hero, titleArt, logo, qr, ...gallery] = await Promise.all([
        coverImage([event.banner_url && apiUrl(event.banner_url), event.id && apiUrl(`/events/${event.id}/banner/wide.webp`), heroUrl, heroUrl && viaApi("hero")], COVER),
        art ? titlePicture([art.url, event.id && apiUrl(`/events/${event.id}/card/name.webp`)]) : null,
        toDataUrl(new URL(whiteLogo, window.location.origin).href, { maxWidth: 400, type: "image/png" }),
        QRCode.toDataURL(eventUrl, { margin: 1, width: 360, color: { dark: "#0A0A0A", light: "#FFFFFF" } }).catch(() => null),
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
        ["Activity", clean(event.adventure_activity_category) || ({ trip: "Tour", trek: "Trek", adventure: "Adventure", peak: "Peak expedition" }[event.event_type] ?? clean(event.event_type))],
        ["Minimum age", event.age_requirement ? `${event.age_requirement}+ years` : ""],
        ["Group size", event.max_participants_allowed ? `Up to ${event.max_participants_allowed}` : ""],
        ["Status", clean(event.state)],
    ].filter(([, value]) => value);

    const data = {
        title,
        location: clean(event.location).replace(/\.$/, ""),
        description: clean(event.short_description || event.seo_description),
        chips: [clean(event.event_type), clean(event.adventure_activity_category), difficulty && `${difficulty} level`]
            .filter(Boolean)
            .filter((chip, index, all) => all.findIndex((other) => other.toLowerCase() === chip.toLowerCase()) === index),
        facts,
        price: prices.length ? Math.min(...prices) : null,
        nextBatch: batches[0]?.date && batches[0].date !== "—" ? batches[0].date : "",
        batches,
        discount,
        itinerary: parseItinerary(event.itinerary).map((day, index, all) => ({
            label: dayLabel(index, startsNightBefore(all, event), event),
            title: clean(dayTitle(day.title)),
            steps: stepsFor(day),
            note: cleanLines(day.note),
        })),
        note: textToBullets(event.general_note),
        highlights: toList(event.highlights),
        included: toList(serviceList(event.included_services)),
        excluded: toList(serviceList(event.excluded_services)),
        thingsToCarry: textToBullets(event.things_to_carry_text),
        fitness: [...textToBullets(event.fitness_requirement), event.age_requirement ? `Minimum age: ${event.age_requirement} years` : ""].filter(Boolean),
        safety: textToBullets(event.safety_guidelines_text),
        cancellation: textToBullets(event.cancellation_policy_text),
        images: { hero, gallery: gallery.filter(Boolean) },
        titleArt,
        logo,
        qr,
        eventUrl,
        whatsappUrl: `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(`Hi Living The Adventure, I'm interested in ${title}: ${eventUrl}`)}`,
        phone: PHONE_DISPLAY,
        email: CONTACT_EMAIL,
        address: BUSINESS_ADDRESS,
    };

    const make = async (spacing) => {
        let pages = 0;
        EventPdfDocument.setSpacing(spacing);
        const file = await pdf(React.createElement(EventPdfDocument, { data: { ...data, onPages: (count) => { pages = count; } } })).toBlob();
        return { file, pages };
    };
    // A little less air between the lines, when that saves a (nearly empty) last page.
    let best = await make("normal");
    for (const spacing of ["tight", "tighter"]) {
        const next = await make(spacing);
        if (next.pages && next.pages < best.pages) best = next;
    }
    const blob = best.file;
    await saveFile(blob, fileNameFor(title));
    return blob;
}
