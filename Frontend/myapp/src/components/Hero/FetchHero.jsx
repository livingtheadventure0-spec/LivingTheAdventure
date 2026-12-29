import { apiUrl } from "../../api/config.js";
import { preferWebp } from "../Common/webp.js";
import { ApiError } from "../../api/errors.js";
import { peek, shared } from "../../api/shared.js";
import { firstAnswer } from "../../first/firstPhoto.js";

/** Banners for a page; shared, so a page opened again shows at once. */
const fetchHero = (heroType) => shared(`heroes:${heroType}`, () => loadHero(heroType), 5 * 60_000);

/** Banners already loaded for this page, or undefined. */
export const peekHero = (heroType) => {
    const ready = peek(`heroes:${heroType}`);
    if (ready) return ready;
    const first = firstAnswer(`heroes:${heroType}`)?.value;
    return Array.isArray(first) ? first.map(toBanner) : undefined;
};

const loadHero = async (heroType) => {
    // index.html asked for this page's banners before the app had loaded.
    const key = `heroes:${heroType}`;
    const first = firstAnswer(key);
    if (first && !first.used) {
        first.used = true;
        const early = await first.promise.catch(() => null);
        if (Array.isArray(early)) return early.map(toBanner);
    }

    let response = await fetch(
        apiUrl(`/heroes/by-type/${heroType}`),
        {
            headers: { Accept: "application/json" },
            credentials: "include",
        }
    );

    if (!response.ok) {
        // Treat "no heroes" as empty list to simplify UI handling.
        if (response.status === 404) return [];

        let detail = "";
        try {
            const ct = response.headers.get("content-type") || "";
            if (ct.includes("application/json")) {
                const body = await response.json();
                detail = body?.detail || body?.message || "";
            } else {
                detail = await response.text();
            }
        } catch {
            // ignore parse errors
        }

        throw new ApiError(detail || `Request failed (${response.status})`, {
            status: response.status,
            detail,
        });
    }

    const data = await response.json();

    if (!Array.isArray(data)) return [];

    return data.map(toBanner);
};

function toBanner(item) {
    return {
        id: item.id,
        eventId: item.event_id ?? item.event_uid ?? item.uid,
        title: item.title,
        titleArt: item.title_art || null,
        video: item.video_url,
        // Small copies for phones / fast first paint (null until they exist).
        videoMobile: item.video_mobile_url || null,
        thumbnail: preferWebp(item.thumbnail_image_url, item.banner_url ? apiUrl(item.banner_url) : null),
        thumbnailSmall: (!item.banner_url && item.thumbnail_small_url) || null,
        // Cropped and sized for phones.
        photoPhone: item.photo_phone_url ? apiUrl(item.photo_phone_url) : null,
        logo: item.thumbnail_image_url,
        description: item.description,
        details: item.details,
        genres: item.genres,
    };
}

export default fetchHero;
