import { useEffect } from "react";
import { useParams } from "react-router-dom";
import Home from "../components/Home/Home.jsx";
import NotFound from "../components/Legal/NotFound.jsx";
import ViewAll from "../components/View/ViewAll.jsx";
import FirstPhoto from "../first/FirstPhoto.jsx";
import { useTabs } from "./tabs.js";

const LISTS = { all: "", upcoming: "Upcoming", launched: "Launched Now!", completed: "Completed", inprogress: "In Progress", launch: "Launch" };

/**
 * A tab added in the admin's Tab manager, e.g. Camping:
 * /explore/camping (banner and rows, like Tours) and /explore/camping/all (every event, with filters).
 */
export default function TabPage() {
    const { slug, list } = useParams();
    const { tabs, status } = useTabs();
    const tab = tabs.find((item) => !item.builtin && item.key === slug.toLowerCase());

    // Kept the same as Backend/seo/api.py (tab_for_search), which Google reads.
    useEffect(() => {
        if (!tab) return;
        document.title = `${tab.heading || tab.name} | Living The Adventure`;
        document.querySelector('meta[name="description"]')?.setAttribute("content", tab.description
            || `${tab.name} with Living The Adventure, Pune. See upcoming dates and prices and book online.`);
    }, [tab]);

    if (!tab) {
        if (status === "loading") return <FirstPhoto />;
        if (status === "ready") return <NotFound />;
        return (
            <main className="flex min-h-screen items-center justify-center bg-black px-6 text-center text-white">
                <div>
                    <h1 className="text-2xl font-semibold">This page didn't load</h1>
                    <p className="mt-2 text-gray-400">Please check your internet and try again.</p>
                    <button type="button" onClick={() => window.location.reload()} className="mt-6 rounded-full bg-white px-6 py-3 font-medium text-black hover:bg-gray-200">Try again</button>
                </div>
            </main>
        );
    }
    if (list === undefined) return <Home heroType={tab.key} tab={tab} />;
    if (!(list in LISTS)) return <NotFound />;
    return <ViewAll event_type={tab.key} state={LISTS[list]} tab={tab} />;
}
