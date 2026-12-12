// The slides of a service's PDF and PPT: one design, drawn by pdf.js and ppt.js.
// A slide is a background colour and a list of boxes, photos and texts, in inches.
import QRCode from "qrcode";
import whiteLogo from "../../../assets/livinglogowhite.png";
import { apiUrl } from "../../../api/config.js";
import { DISPLAY_PHONE, libraryPhotos, PHONE, photoSrc, servicePageUrl, sizeOf } from "../development.js";

export const WIDTH = 13.333;
export const HEIGHT = 7.5;
const EDGE = 0.7;
const INNER = WIDTH - EDGE * 2;

const BLACK = "#000000";
const PANEL = "#1C1C1C";
const WHITE = "#FFFFFF";
const GREY = "#BDBDBD";
const AMBER = "#FCD34D";

const box = (x, y, w, h, fill) => ({ type: "box", x, y, w, h, fill });
const image = (x, y, w, h, data) => ({ type: "image", x, y, w, h, data });
/** `size` is the largest size in points; the text gets smaller when it doesn't fit. */
const text = (x, y, w, h, value, size, more = {}) => ({ type: "text", x, y, w, h, text: String(value || ""), size, color: WHITE, ...more });
const heading = (x, y, w, h, value, size, more) => text(x, y, w, h, value, size, { head: true, ...more });

const chunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

function loadImage(url) {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = url;
    });
}

/** Reads a photo so it can be drawn. `i` is its place in the list the server knows (see /file-photo). */
async function readPhoto(url, slug, i) {
    if (!url) return null;
    for (const address of [photoSrc(url), apiUrl(`/services/${slug}/file-photo?i=${i}`)]) {
        try {
            const response = await fetch(address, { cache: "no-store" });
            if (!response.ok) continue;
            const local = URL.createObjectURL(await response.blob());
            const img = await loadImage(local);
            URL.revokeObjectURL(local);
            if (img) return img;
        } catch { /* try the next address */ }
    }
    return null; // a missing photo must never stop the file
}

/** Cuts a photo to the size of its box, with a dark shade where text goes on top. */
function cut(img, w, h, shade) {
    if (!img) return null;
    const canvas = document.createElement("canvas");
    const dots = Math.min(150, 1600 / w);
    canvas.width = Math.round(w * dots);
    canvas.height = Math.round(h * dots);
    const ctx = canvas.getContext("2d");
    const iw = img.naturalWidth || 1200;
    const ih = img.naturalHeight || 800;
    const scale = Math.max(canvas.width / iw, canvas.height / ih);
    ctx.drawImage(img, (canvas.width - iw * scale) / 2, (canvas.height - ih * scale) * 0.4, iw * scale, ih * scale);
    if (shade) {
        const gradient = shade === "left" ? ctx.createLinearGradient(0, 0, canvas.width, 0) : ctx.createLinearGradient(0, canvas.height, 0, 0);
        gradient.addColorStop(0, "rgba(0,0,0,0.94)");
        gradient.addColorStop(0.45, "rgba(0,0,0,0.68)");
        gradient.addColorStop(shade === "left" ? 1 : 0.85, "rgba(0,0,0,0)");
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    return canvas.toDataURL("image/jpeg", 0.82);
}

function coverSlide(service, photo) {
    return { bg: BLACK, items: [
        photo && image(0, 0, WIDTH, HEIGHT, cut(photo, WIDTH, HEIGHT, "left")),
        heading(EDGE, 2.05, 8.6, 2.75, service.name, 88, { valign: "bottom" }),
        text(EDGE, 5.05, 7.2, 0.95, service.tagline, 22),
        box(EDGE, 6.35, 0.9, 0.06, AMBER),
        text(EDGE, 6.55, 8, 0.35, `Living The Adventure, Pune   |   ${DISPLAY_PHONE}`, 14, { color: GREY }),
    ] };
}

function introSlide(service, photo) {
    const facts = service.facts.slice(0, 4);
    const step = 5.6 / Math.max(facts.length, 1);
    return { bg: BLACK, items: [
        heading(EDGE, 0.95, 6.4, 1, "At a glance", 48),
        text(EDGE, 2.2, 6.5, 4.6, service.description, 24),
        ...(facts.length ? [
            box(8.1, 0, WIDTH - 8.1, HEIGHT, AMBER),
            ...facts.flatMap((f, i) => [
                heading(8.8, 0.95 + i * step, 3.9, step * 0.62, f.value, f.value.length > 8 ? 38 : 66, { color: BLACK, valign: "bottom" }),
                text(8.8, 0.95 + i * step + step * 0.65, 3.9, 0.35, f.label, 16, { color: BLACK }),
            ]),
        ] : [photo && image(8.1, 0, WIDTH - 8.1, HEIGHT, cut(photo, WIDTH - 8.1, HEIGHT))]),
    ] };
}

/** A heading with up to six photos, each with its name and text on it. */
function photoSlide(section, items) {
    const gap = 0.16;
    const rows = items.length <= 4 ? [items] : chunks(items, 3);
    const top = 2;
    const h = (6.9 - top - gap * (rows.length - 1)) / rows.length;
    return { bg: BLACK, items: [
        heading(EDGE, 0.6, 6.4, 1.15, section.title, 48, { valign: "bottom" }),
        text(7.4, 0.6, WIDTH - EDGE - 7.4, 1.1, section.text, 15, { color: GREY, valign: "bottom" }),
        ...rows.flatMap((row, r) => {
            const w = (INNER - gap * (row.length - 1)) / row.length;
            return row.flatMap(({ photo, name, text: about }, i) => {
                const x = EDGE + i * (w + gap);
                const y = top + r * (h + gap);
                const pad = 0.22;
                const textHeight = about ? Math.min(1, h * 0.36) : 0;
                return [
                    photo ? image(x, y, w, h, cut(photo, w, h, "bottom")) : box(x, y, w, h, PANEL),
                    text(x + pad, y + pad, w - pad * 2, h - pad * 2 - textHeight - 0.06, name, 17, { bold: true, valign: "bottom" }),
                    about && text(x + pad, y + h - pad - textHeight, w - pad * 2, textHeight, about, 12),
                ];
            });
        }),
    ] };
}

function planSlide(sections) {
    const sessions = new Map();
    for (const item of sections.flatMap((section) => section.items)) if (item.session) sessions.set(item.session, [...(sessions.get(item.session) || []), item.name]);
    if (sessions.size < 2) return [];
    return chunks([...sessions].sort(([a], [b]) => a - b), 4).map((group) => {
        const w = (INNER - 0.4 * (group.length - 1)) / group.length;
        return { bg: AMBER, items: [
            heading(EDGE, 0.9, INNER, 1, "How the sessions run", 54, { color: BLACK }),
            ...group.flatMap(([number, names], i) => {
                const x = EDGE + i * (w + 0.4);
                return [
                    box(x, 2.5, w, 0.03, BLACK),
                    heading(x, 2.7, w, 0.6, `Session ${number}`, 30, { color: BLACK }),
                    text(x, 3.5, w, 3.2, names.join("\n"), 17, { color: BLACK, loose: true }),
                ];
            }),
        ] };
    });
}

function attractionSlide(title, group) {
    const gap = 0.22;
    const w = (INNER - gap * (Math.max(group.length, 3) - 1)) / Math.max(group.length, 3);
    const top = 1.75;
    const photoHeight = 2.6;
    const bottom = 6.95;
    return { bg: BLACK, items: [
        heading(EDGE, 0.55, INNER, 0.95, title, 48, { valign: "bottom" }),
        ...group.flatMap(({ photo, name, text: about, facts }, i) => {
            const x = EDGE + i * (w + gap);
            const inner = w - 0.5;
            const [lead, ...rest] = facts;
            return [
                box(x, top, w, bottom - top, PANEL),
                photo && image(x, top, w, photoHeight, cut(photo, w, photoHeight)),
                text(x + 0.25, top + photoHeight + 0.18, inner - 1.05, 0.62, name, 17, { bold: true }),
                lead && heading(x + w - 0.25 - 1.1, top + photoHeight + 0.15, 1.1, 0.4, lead.value.replace(/^About /i, ""), 22, { color: AMBER, align: "right" }),
                lead && text(x + w - 0.25 - 1.1, top + photoHeight + 0.53, 1.1, 0.25, lead.label, 10, { color: GREY, align: "right" }),
                text(x + 0.25, top + photoHeight + 0.88, inner, 0.85, about, 12, { color: "#E5E5E5" }),
                rest.length > 0 && text(x + 0.25, bottom - 0.2 - 0.56, inner, 0.56, rest.map((f) => `${f.label}: ${f.value}`).join("\n"), 10, { color: GREY, valign: "bottom" }),
            ];
        }),
    ] };
}

/** The same drawing to scale as on the website. */
function scaleSlide(attractions) {
    const measure = (labels) => attractions.map((a) => ({ name: a.name, size: sizeOf(a, labels) })).filter((a) => a.size).sort((a, b) => a.size.metres - b.size.metres);
    const tall = measure(/^(height|tower)/i).slice(-4);
    const long = measure(/^length/i).slice(-4);
    if (tall.length < 2 || long.length < 2) return [];
    const ground = 6.75;
    const perMetre = 3.35 / tall[tall.length - 1].size.metres;
    const column = 4.6 / tall.length;
    const longest = long[long.length - 1].size.metres;
    const lengths = [{ name: "A cricket pitch", size: { metres: 20, text: "20 m" } }, ...long];
    const step = 4.2 / lengths.length;
    return [{ bg: AMBER, items: [
        heading(EDGE, 0.6, INNER, 0.9, "How big is it?", 54, { color: BLACK }),
        text(EDGE, 1.55, INNER, 0.4, "Our attractions, drawn to scale", 16, { color: BLACK }),
        box(EDGE, ground, 5.5, 0.03, BLACK),
        text(EDGE, ground - 1.7 * perMetre - 0.32, 0.6, 0.28, "You", 11, { color: BLACK, align: "center" }),
        box(EDGE + 0.23, ground - 1.7 * perMetre, 0.14, 1.7 * perMetre, BLACK),
        ...tall.flatMap((a, i) => {
            const x = EDGE + 0.85 + i * column;
            const h = a.size.metres * perMetre;
            return [
                heading(x, ground - h - 0.95, column, 0.42, a.size.text, 26, { color: BLACK, align: "center" }),
                text(x, ground - h - 0.5, column, 0.4, a.name, 11, { color: BLACK, align: "center" }),
                box(x + column / 2 - 0.2, ground - h, 0.4, h, BLACK),
            ];
        }),
        ...lengths.flatMap((a, i) => {
            const y = 2.55 + i * step;
            return [
                heading(7.3, y, 1.2, 0.42, a.size.text, 26, { color: BLACK }),
                text(8.5, y + 0.08, 4, 0.32, a.name, 13, { color: BLACK }),
                box(7.3, y + 0.5, 5.3 * (a.size.metres / longest), 0.12, BLACK),
            ];
        }),
    ] }];
}

function safetySlide(safety) {
    const step = Math.min(1.75, 5.6 / safety.length);
    return { bg: BLACK, items: [
        heading(EDGE, 0.95, 4.2, 2.4, "Safety comes first", 60),
        ...safety.flatMap((s, i) => [
            box(5.6, 1.15 + i * step, 0.16, 0.16, AMBER),
            text(6.05, 1 + i * step, WIDTH - EDGE - 6.05, step - 0.15, s.text, 24),
        ]),
    ] };
}

function contactSlide(service, qr, photoNote) {
    const url = servicePageUrl(service.slug);
    return { bg: BLACK, items: [
        heading(EDGE, 0.95, 7.8, 1.65, "Tell us your idea", 88, { valign: "bottom" }),
        text(EDGE, 2.9, 6.6, 0.8, "Your name and phone number are enough to start. We will call you to plan the rest.", 18, { color: GREY }),
        text(EDGE, 4.1, 7, 0.3, "Call or WhatsApp", 14, { color: GREY }),
        heading(EDGE, 4.4, 7, 0.65, DISPLAY_PHONE, 40, { color: AMBER, link: `tel:${PHONE}` }),
        text(EDGE, 5.2, 7, 0.32, "info@livingtheadventure.in", 16, { link: "mailto:info@livingtheadventure.in" }),
        text(EDGE, 5.6, 7, 0.32, url.replace("https://www.", ""), 16, { link: url }),
        qr && box(9.2, 1.6, 3.3, 3.3, WHITE),
        qr && image(9.3, 1.7, 3.1, 3.1, qr),
        qr && text(9.2, 5.05, 3.3, 0.35, "Scan to send an enquiry", 14, { align: "center", color: GREY }),
        photoNote && text(EDGE, 6.55, INNER, 0.5, photoNote, 9, { color: "#8F8F8F", valign: "bottom" }),
    ] };
}

export async function makeDeck(service) {
    const items = service.sections.flatMap((section) => section.items);
    const urls = [service.cover_url, ...items.map((item) => item.photo_url), ...service.attractions.map((a) => a.photo_url)];
    const [logo, qr, cover, ...photos] = await Promise.all([
        loadImage(whiteLogo),
        QRCode.toDataURL(`${servicePageUrl(service.slug)}#enquiry`, { margin: 1, width: 600 }).catch(() => null),
        ...urls.map((url, i) => readPhoto(url, service.slug, i)),
    ]);
    const photoOf = new Map([...items, ...service.attractions].map((thing, i) => [thing, photos[i]]));
    const withPhoto = (thing) => ({ ...thing, photo: photoOf.get(thing) });

    const groups = new Map();
    for (const a of service.attractions) groups.set(a.group_name, [...(groups.get(a.group_name) || []), withPhoto(a)]);

    const { any, credits } = libraryPhotos(urls);
    const photoNote = any && `Some photos show the kind of activity and were not taken at our camps or parks.${credits.length
        ? ` Photos by ${credits.map((c) => `${c.by} (${c.url})`).join(" and ")}, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/), cropped and shaded.` : ""}`;

    const slides = [
        coverSlide(service, cover),
        (service.description || service.facts.length > 0) && introSlide(service, cover),
        ...service.sections.flatMap((section) => chunks(section.items.map(withPhoto), 6).map((part) => photoSlide(section, part))),
        ...planSlide(service.sections),
        ...[...groups].flatMap(([name, group]) => chunks(group, group.length === 4 ? 4 : 3).map((part) => attractionSlide(name || "Attractions", part))),
        ...scaleSlide(service.attractions),
        ...chunks(service.safety, 7).map(safetySlide),
        contactSlide(service, qr, photoNote),
    ].filter(Boolean);

    if (logo) {
        const canvas = document.createElement("canvas");
        canvas.width = logo.naturalWidth;
        canvas.height = logo.naturalHeight;
        canvas.getContext("2d").drawImage(logo, 0, 0);
        slides[0].items.push(image(EDGE, 0.6, 1.3, 1.3 * (logo.naturalHeight / logo.naturalWidth), canvas.toDataURL("image/png")));
    }
    return slides.map((slide) => ({ ...slide, items: slide.items.filter((item) => item && (item.type !== "image" || item.data) && (item.type !== "text" || item.text.trim())) }));
}

const LINE = { head: 1, body: 1.25, loose: 1.6 };
export const lineHeight = (item) => (item.head ? LINE.head : item.loose ? LINE.loose : LINE.body);

/** The largest size that fits the text's box, and the text (shortened only if even 9 points is too big). */
export function fit(item, font) {
    const ctx = document.createElement("canvas").getContext("2d");
    const value = item.head ? item.text.toUpperCase() : item.text;
    const fits = (words, size) => {
        ctx.font = `${item.bold ? "700 " : ""}${size}px ${font}`;
        const width = item.w * 72 * 0.97;
        let lines = 0;
        for (const paragraph of words.split("\n")) {
            let line = "";
            lines += 1;
            for (const word of paragraph.split(" ")) {
                if (ctx.measureText(word).width > width) return false;
                const longer = line ? `${line} ${word}` : word;
                if (ctx.measureText(longer).width > width) { lines += 1; line = word; } else line = longer;
            }
        }
        return lines * size * lineHeight(item) <= item.h * 72 + 1;
    };
    for (let size = item.size; size >= 9; size -= size > 30 ? 2 : 1) if (fits(value, size)) return { size, text: value };
    let words = value.split(" ");
    while (words.length > 1 && !fits(`${words.join(" ")}…`, 9)) words = words.slice(0, -1);
    return { size: 9, text: words.length < value.split(" ").length ? `${words.join(" ")}…` : value };
}
