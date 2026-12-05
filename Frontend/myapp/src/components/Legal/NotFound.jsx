import { useEffect } from "react";
import { Link } from "react-router-dom";

// Shown for any address that isn't a real page (for example /events),
// instead of a plain black screen.
const SUGGESTIONS = [
    { to: "/trek", label: "Treks" },
    { to: "/trip", label: "Tours" },
    { to: "/adventure", label: "Adventure activities" },
    { to: "/peak", label: "Peak expeditions" },
];

export default function NotFound() {
    useEffect(() => {
        const previous = document.title;
        document.title = "Page not found | Living The Adventure";
        // Ask search engines not to index this page.
        const meta = document.createElement("meta");
        meta.name = "robots";
        meta.content = "noindex";
        document.head.appendChild(meta);
        return () => {
            document.title = previous;
            meta.remove();
        };
    }, []);

    return (
        <main className="min-h-screen bg-black text-white flex items-center justify-center px-6">
            <div className="max-w-md w-full text-center">
                <p className="text-sm text-gray-400">Error 404</p>
                <h1 className="mt-2 text-3xl font-semibold">This page doesn't exist</h1>
                <p className="mt-3 text-gray-400">
                    The link may be old or mistyped. Pick where you'd like to go next.
                </p>

                <Link
                    to="/"
                    className="mt-8 inline-block rounded-full bg-white px-6 py-3 font-medium text-black hover:bg-gray-200"
                >
                    Go to home page
                </Link>

                <ul className="mt-8 grid grid-cols-2 gap-3">
                    {SUGGESTIONS.map((item) => (
                        <li key={item.to}>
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
