import { apiUrl } from "../../api/config.js";
import { peek, shared } from "../../api/shared.js";

export const PHONE = "+919307785807";
export const DISPLAY_PHONE = "+91 93077 85807";

async function getJson(path) {
    const response = await fetch(apiUrl(path));
    if (!response.ok) {
        const error = new Error(`Request failed (${response.status})`);
        error.status = response.status;
        throw error;
    }
    return response.json();
}

const LIST = "services";
export const loadServices = () => shared(LIST, () => getJson("/services"), 5 * 60_000);
export const peekServices = () => peek(LIST);

export const loadService = (slug, preview) => (preview
    ? getJson(`/services/${encodeURIComponent(slug)}?preview=${encodeURIComponent(preview)}`)
    : shared(`service:${slug}`, () => getJson(`/services/${encodeURIComponent(slug)}`), 5 * 60_000));
export const peekService = (slug, preview) => (preview ? undefined : peek(`service:${slug}`));

/** The Marathi text of a field when Marathi is chosen and written, otherwise the English. */
export const inLanguage = (lang) => (thing, field) => (lang === "mr" && thing?.[`${field}_mr`]) || thing?.[field] || "";

/** True when the service has enough Marathi for the language switch to make sense. */
export const hasMarathi = (service) => Boolean(service?.name_mr && (service.tagline_mr || service.description_mr));

/** Headings: the site's display font has no Marathi letters, and spacing would break them apart. */
export const headingClass = (lang) => (lang === "mr" ? "font-bold leading-snug" : "font-bebas uppercase leading-[0.95] tracking-[0.015em]!");

export function whatsappLink(text) {
    return `https://wa.me/${PHONE.slice(1)}?text=${encodeURIComponent(text)}`;
}

/** The coming 12 months as "April 2027", for the preferred month list. */
export function comingMonths(now = new Date()) {
    return Array.from({ length: 12 }, (_, i) => {
        const date = new Date(now.getFullYear(), now.getMonth() + i, 1);
        return {
            value: date.toLocaleDateString("en-IN", { month: "long", year: "numeric" }),
            mr: date.toLocaleDateString("mr-IN", { month: "long", year: "numeric" }),
        };
    });
}

/** Sets the browser tab's title and the page description while a page is open. */
export function describePage(title, description) {
    const previousTitle = document.title;
    const meta = document.querySelector('meta[name="description"]');
    const previousDescription = meta?.getAttribute("content");
    document.title = title;
    if (meta && description) meta.setAttribute("content", description);
    return () => {
        document.title = previousTitle;
        if (meta && previousDescription) meta.setAttribute("content", previousDescription);
    };
}

// The photos that came with the section are files of this website. Using their short
// address makes them work on every copy of the site, not only the live one.
const LIVE_SITE = "https://www.livingtheadventure.in/";
export const servicePageUrl = (slug) => `${LIVE_SITE}development/${slug}`;
export const photoSrc = (url) => (url?.startsWith(LIVE_SITE) ? url.slice(LIVE_SITE.length - 1) : url);

// Photos from free libraries. Our own photos and drawings start with "own-" or "drawing-".
const LIBRARY_PHOTO = /\/service-photos\/(?!own-|drawing-)([a-z0-9-]+)\./;
const MUST_CREDIT = {
    "camp-lathikathi": { by: "Frameofashik", url: "https://commons.wikimedia.org/wiki/File:Traditional_Lathi_Khela_of_Rural_Bangladesh_10.jpg" },
    "camp-talwarbaji": { by: "GatkaSports", url: "https://commons.wikimedia.org/wiki/File:Gatka23.jpg" },
};

/** Which of these photos are from a library, and who has to be named for them. */
export function libraryPhotos(urls) {
    const names = urls.map((url) => LIBRARY_PHOTO.exec(url || "")?.[1]).filter(Boolean);
    return { any: names.length > 0, credits: [...new Set(names)].map((name) => MUST_CREDIT[name]).filter(Boolean) };
}

const METRES = { m: 1, ft: 0.3048 };
/** The size in an attraction's facts, in metres: "50 ft" under "Tower" gives 15.24. */
export function sizeOf(attraction, labels) {
    for (const fact of attraction.facts) {
        const match = labels.test(fact.label) && /(\d+(?:\.\d+)?)\s*(m|ft)\b/i.exec(fact.value);
        if (match) return { metres: Number(match[1]) * METRES[match[2].toLowerCase()], text: `${match[1]} ${match[2].toLowerCase()}` };
    }
    return null;
}
