import { apiUrl } from "../../api/config.js";
import { ApiError } from "../../api/errors.js";
import { peek, shared } from "../../api/shared.js";

/** Banners for a page; shared, so a page opened again shows at once. */
const fetchHero = (heroType) => shared(`heroes:${heroType}`, () => loadHero(heroType), 5 * 60_000);

/** Banners already loaded for this page, or undefined. */
export const peekHero = (heroType) => peek(`heroes:${heroType}`);

const loadHero = async (heroType) => {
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

    return data.map((item) => ({
        id: item.id,
        eventId: item.event_id ?? item.event_uid ?? item.uid,
        title: item.title,
        video: item.video_url,
        // Small copies for phones / fast first paint (null until they exist).
        videoMobile: item.video_mobile_url || null,
        thumbnail: item.thumbnail_image_url,
        thumbnailSmall: item.thumbnail_small_url || null,
        logo: item.thumbnail_image_url,
        description: item.description,
        details: item.details,
        genres: item.genres,
    }));
};

export default fetchHero;
