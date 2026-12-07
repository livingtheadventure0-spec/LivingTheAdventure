import { Suspense } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { jwtDecode } from "jwt-decode";
import { Lock } from "lucide-react";
import Navbar from "./Navbar/NavBar";
import { areaForPath, firstAllowedPath, useAccess } from "../access";
import { clearSession } from "../session";

/** While a page's code arrives, the menu bar stays in place (no blank screen). */
function PageOpening() {
    return (
        <div className="min-h-screen bg-[#F3F6FB]">
            <Navbar />
            <div className="flex justify-center py-24" role="status" aria-label="Loading">
                <span className="h-8 w-8 animate-spin rounded-full border-2 border-[#E3E8F0] border-t-[#0F3D91]" />
            </div>
        </div>
    );
}

/** Signed in, and allowed to open this page (the backend checks again on every action). */
function AreaGate({ children }) {
    const { pathname } = useLocation();
    const { me, loading, can } = useAccess();
    const area = areaForPath(pathname);

    if (loading && !me) {
        return <div className="min-h-screen bg-[#F3F6FB]" aria-busy="true" />;
    }
    if (!me || can.path(pathname)) return <Suspense fallback={<PageOpening />}>{children}</Suspense>;

    const home = firstAllowedPath(me);
    return (
        <div className="min-h-screen bg-[#F3F6FB]">
            <Navbar />
            <main className="mx-auto flex max-w-lg flex-col items-center px-6 py-24 text-center">
                <span className="mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-[#EAF0FB] text-[#0F3D91]">
                    <Lock size={24} />
                </span>
                <h1 className="text-2xl font-serif text-[#0F172A]">No access to this page</h1>
                <p className="mt-2 text-sm text-[#5B6475]">
                    {area === "super"
                        ? "Only the super admin can manage admins."
                        : "Your account can't open this part of the admin. Ask the super admin if you need it."}
                </p>
                {home !== pathname && (
                    <Link to={home} className="mt-6 rounded-xl bg-[#0F3D91] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1E4FB4]">
                        Go to my pages
                    </Link>
                )}
            </main>
        </div>
    );
}

/** "ok", "expired" or "invalid" for the saved login token. */
function sessionState() {
    const token = localStorage.getItem("admin_token");
    if (!token) return "missing";
    try {
        return jwtDecode(token).exp * 1000 < Date.now() ? "expired" : "ok";
    } catch {
        return "invalid";
    }
}

export default function ProtectedRoute({ children }) {
    const state = sessionState();

    if (state === "missing") {
        alert("Session expired. Please login again.");
        return <Navigate to="/" replace />;
    }
    if (state === "expired") {
        clearSession();
        alert("Session expired. Please login again.");
        return <Navigate to="/" replace />;
    }
    if (state === "invalid") {
        clearSession();
        alert("Invalid session. Please login again.");
        return <Navigate to="/login" replace />;
    }
    return <AreaGate>{children}</AreaGate>;
}
