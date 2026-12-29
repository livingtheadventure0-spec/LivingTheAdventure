import { Navigate, useSearchParams } from "react-router-dom";

/** /admin/filters, for old links and bookmarks. Filters are now in Tabs & banners. */
export default function OldFiltersLink() {
    const [params] = useSearchParams();
    const page = params.get("page");
    return <Navigate to={`/admin/tabs?view=filters${page ? `&page=${encodeURIComponent(page)}` : ""}`} replace />;
}
