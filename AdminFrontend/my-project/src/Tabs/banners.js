// Which page a banner is on. Banners save their page as heroes.hero_type; the website asks for it in any letter case.
const TYPES = { home: "Home", trip: "Trip", trek: "Trek", adventure: "Adventure", peak: "peek" };

/** hero_type for a page: "home" or the key of a tab. */
export const bannerType = (page) => TYPES[page] || page;

/** The page of an event or banner type: "peek" -> "peak", "Trek" -> "trek". */
export const pageOfType = (type) => {
    const key = String(type || "").trim().toLowerCase().replace(/\s+/g, "_");
    return key === "peek" ? "peak" : key;
};

/** The same rule as get_heroes_by_type in Backend/hero/service/service.py */
export const isShown = (banner) => ["true", "active", "1", "yes"].includes(String(banner.active).trim().toLowerCase());

/** The banners of a page, in the website's order. */
export const bannersOf = (banners, page) => banners
    .filter((banner) => pageOfType(banner.hero_type) === page)
    .sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || a.id - b.id);
