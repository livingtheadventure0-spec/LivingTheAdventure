import { Navigate } from "react-router-dom";
import { firstAllowedPath, useAccess } from "../access";

/** An address without a page of its own (like /admin) opens the same page as after sign-in. */
export default function FirstPage() {
    const { me, loading } = useAccess();
    if (loading && !me) return null;
    return <Navigate to={me ? firstAllowedPath(me) : "/admin/dashboard"} replace />;
}
