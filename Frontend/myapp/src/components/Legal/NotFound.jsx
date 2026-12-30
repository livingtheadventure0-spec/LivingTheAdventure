import { useEffect } from "react";
import { Link } from "react-router-dom";

// Shown for any address that isn't a real page, and for a trip link that doesn't work,
// instead of a plain black screen. `retry`: the page is fine but did not load.
const SUGGESTIONS = [
    { to: "/events", label: "Upcoming dates", wide: true },
    { to: "/trek", label: "Treks" },
    { to: "/trip", label: "Tours" },
    { to: "/adventure", label: "Adventure activities" },
    { to: "/peak", label: "Peak expeditions" },
];

export default function NotFound({
    label = "Error 404",
    title = "This page doesn't exist",
    text = "The link may be old or mistyped. Pick where you'd like to go next.",
    retry = false,
}) {
    useEffect(() => {
        if (retry) return undefined;
        const previous = document.title;
        document.title = `${label === "Error 404" ? "Page not found" : label} | Living The Adventure`;
        // Ask search engines not to index this page.
        const meta = document.createElement("meta");
        meta.name = "robots";
        meta.content = "noindex";
        document.head.appendChild(meta);
        return () => {
            document.title = previous;
            meta.remove();
        };
    }, [label, retry]);

    return (
        <main className="min-h-screen bg-black text-white flex items-center justify-center px-6">
            <div className="max-w-md w-full text-center">
                <p className="text-sm text-gray-400">{label}</p>
                <h1 className="mt-2 text-3xl font-semibold">{title}</h1>
                <p className="mt-3 text-balance text-gray-300">
                    {text}
                </p>

                {retry && (
                    <button type="button" onClick={() => window.location.reload()} className="mt-8 mr-3 inline-block rounded-full bg-white px-6 py-3 font-medium text-black hover:bg-gray-200">
                        Try again
                    </button>
                )}
                <Link
                    to="/"
                    className={`mt-8 inline-block rounded-full px-6 py-3 font-medium ${retry ? "border border-white/25 text-white hover:bg-white/10" : "bg-white text-black hover:bg-gray-200"}`}
                >
                    Go to home page
                </Link>

                <ul className="mt-8 grid grid-cols-2 gap-3">
                    {SUGGESTIONS.map((item) => (
                        <li key={item.to} className={item.wide ? "col-span-2" : ""}>
                            <Link
                                to={item.to}
                                className="block rounded-xl border border-white/15 px-4 py-3 text-sm text-gray-200 hover:border-white/40 hover:text-white"
                            >
                                {item.label}
                            </Link>
                        </li>
                    ))}
                </ul>
            </div>
        </main>
    );
}
