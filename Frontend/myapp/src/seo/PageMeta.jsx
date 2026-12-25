import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { setCanonical } from "./canonical.js";
import { PAGES } from "./pages.js";

// "View all" lists show the same trips as these main pages, so Google is asked to count them as one page.
const SAME_AS = { trek: "/treks", trip: "/trips", adventure: "/adventure-activity", peak: "/peak-expedition", peek: "/peak-expedition" };

// Pages with nothing to rank for: only the browser-tab title.
const TITLES = {
    "/privacy-policy": "Privacy Policy | Living The Adventure",
    "/terms-conditions": "Terms & Conditions | Living The Adventure",
    "/refund-policy": "Refund Policy | Living The Adventure",
    "/auth": "Sign in | Living The Adventure",
    "/signup": "Create an account | Living The Adventure",
    "/profile": "My profile | Living The Adventure",
    "/partner": "Partner dashboard | Living The Adventure",
    "/special_event": "Special Events | Living The Adventure",
    "/best_of_the_year": "Best of the Year | Living The Adventure",
};

/** Browser-tab title, description and main address of each page. Trip, service and added tab pages set their own title. */
export default function PageMeta() {
    const { pathname } = useLocation();

    useEffect(() => {
        const path = pathname.replace(/\/+$/, "") || "/";
        const [, first, second] = path.split("/");
        // A tab added in the admin: /explore/camping/all shows the same trips as /explore/camping.
        const main = first === "explore" && second ? `/explore/${second.toLowerCase()}` : SAME_AS[first] || path;
        setCanonical(main);
        const page = PAGES[main];
        if (TITLES[path]) document.title = TITLES[path];
        if (!page) return;
        document.title = page.title;
        document.querySelector('meta[name="description"]')?.setAttribute("content", page.description);
    }, [pathname]);

    return null;
}
