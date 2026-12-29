import { useEffect, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import API from "../api";
import { useAccess } from "../access";
import Navbar from "../components/Navbar/NavBar";
import { errorText } from "../components/adminUi";
import PageBoard from "./PageBoard";

/**
 * /admin/heroes. Banners are managed in "Tabs & banners" (/admin/tabs), so this opens it.
 * An admin who may only change banners sees them here, without the tabs and groups.
 */
export default function BannersPage() {
    const { can, loading } = useAccess();
    const [params] = useSearchParams();
    const [tabs, setTabs] = useState(null);
    const [error, setError] = useState("");
    const both = can.path("/admin/tabs");

    useEffect(() => {
        if (loading || both) return;
        API.get("/tabs").then(({ data }) => setTabs(data.tabs.map((tab) => ({ ...tab, visible: true, menu_only: tab.key === "development" }))))
            .catch((err) => setError(errorText(err, "Couldn't load the pages. Please refresh.")));
    }, [loading, both]);

    if (!loading && both) return <Navigate to={`/admin/tabs${params.size ? `?${params}` : ""}`} replace />;
    return (
        <div className="min-h-screen bg-[#F3F6FB]">
            <Navbar />
            <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#1E4FB4]">Website</p>
                <h1 className="mt-1 font-serif text-3xl text-[#0F172A]">Banners</h1>
                <p className="mt-1 max-w-xl text-sm text-[#5B6475]">Choose a page, then add its banners and drag them into order. The first one shows first.</p>
                {error && <p role="alert" className="mt-5 text-sm text-[#C2362F]">{error}</p>}
                {tabs ? <PageBoard tabs={tabs} /> : !error && <div className="mt-6 h-96 animate-pulse rounded-3xl bg-white" />}
            </main>
        </div>
    );
}
