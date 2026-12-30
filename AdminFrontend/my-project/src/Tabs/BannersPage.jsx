import { useEffect, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import API from "../api";
import { useAccess } from "../access";
import { errorText } from "../components/adminUi";
import { Page, Problem } from "../components/page";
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
        <Page narrow title="Banners" text="Choose a page, then add its banners and drag them into order. The first one shows first.">
                <Problem>{error}</Problem>
                {tabs ? <PageBoard tabs={tabs} /> : !error && <div className="mt-6 h-96 animate-pulse rounded-3xl bg-white" />}
        </Page>
    );
}
