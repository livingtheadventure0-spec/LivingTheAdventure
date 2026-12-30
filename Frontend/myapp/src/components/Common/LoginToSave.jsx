import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { FaRegHeart, FaTimes } from "react-icons/fa";

const ASK = "login-to-save";
const SHOW_FOR_MS = 8000;

/** Call when someone who is not logged in taps a heart. */
// eslint-disable-next-line react-refresh/only-export-components
export const askLoginToSave = () => window.dispatchEvent(new Event(ASK));

/** A small message with a Log in button. After logging in, the visitor comes back to this page. */
export default function LoginToSave() {
    const { pathname, search } = useLocation();
    // Counts the taps, so tapping again starts the time again. 0: hidden.
    const [asked, setAsked] = useState(0);
    const [shownOn, setShownOn] = useState("");

    useEffect(() => {
        const show = () => {
            setAsked((count) => count + 1);
            setShownOn(window.location.pathname);
        };
        window.addEventListener(ASK, show);
        return () => window.removeEventListener(ASK, show);
    }, []);

    useEffect(() => {
        if (!asked) return undefined;
        const timer = window.setTimeout(() => setAsked(0), SHOW_FOR_MS);
        return () => window.clearTimeout(timer);
    }, [asked]);

    const open = asked > 0 && shownOn === pathname;

    return (
        <div role="status" className="pointer-events-none fixed inset-x-4 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-[60] flex justify-center sm:bottom-6">
            {open && (
                <div className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl border border-white/15 bg-neutral-900 py-2 pl-4 pr-2 text-white shadow-2xl shadow-black/60">
                    <FaRegHeart className="shrink-0 text-lg text-amber-300" aria-hidden="true" />
                    <p className="min-w-0 flex-1 text-sm">Log in to save this trip.</p>
                    <Link
                        to="/auth"
                        state={{ returnTo: pathname + search }}
                        onClick={() => setAsked(0)}
                        className="flex h-11 shrink-0 items-center rounded-xl bg-white px-4 text-sm font-semibold text-black transition-colors hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-900"
                    >
                        Log in
                    </Link>
                    <button type="button" onClick={() => setAsked(0)} aria-label="Close" className="flex h-11 w-9 shrink-0 items-center justify-center rounded-xl text-neutral-400 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                        <FaTimes aria-hidden="true" />
                    </button>
                </div>
            )}
        </div>
    );
}
