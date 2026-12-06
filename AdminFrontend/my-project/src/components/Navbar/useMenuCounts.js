import { useEffect, useState } from "react";
import API from "../../api";

/**
 * Small numbers on menu items: new enquiries, cancel requests and reviews
 * waiting, overdue part payments. Backend: GET /admin-search/counts.
 * Shared between pages and refreshed every 2 minutes (and on page change).
 */

const REFRESH_MS = 2 * 60 * 1000;
let cache = { at: 0, data: {} };
let pending = null;

function load() {
    if (Date.now() - cache.at < 20_000) return Promise.resolve(cache.data);
    if (!pending) {
        pending = API.get("/admin-search/counts")
            .then(({ data }) => { cache = { at: Date.now(), data: data || {} }; return cache.data; })
            .catch(() => cache.data) // badges are extra: never break the menu
            .finally(() => { pending = null; });
    }
    return pending;
}

export default function useMenuCounts(pathname) {
    const [counts, setCounts] = useState(cache.data);

    useEffect(() => {
        let active = true;
        const run = () => load().then((data) => { if (active) setCounts(data); });
        run();
        const timer = window.setInterval(run, REFRESH_MS);
        return () => { active = false; window.clearInterval(timer); };
    }, [pathname]);

    return counts;
}
