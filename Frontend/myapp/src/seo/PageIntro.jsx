import { useLocation } from "react-router-dom";
import { PAGES } from "./pages.js";

/** The page's main heading and a few plain sentences about it, for visitors and for Google. */
export default function PageIntro({ page: own }) {
    const { pathname } = useLocation();
    const page = own || PAGES[pathname.replace(/\/+$/, "") || "/"];
    if (!page) return null;

    return (
        <section className="mx-auto w-full max-w-7xl px-4 pt-10 sm:pl-24 sm:pr-6">
            <h1 className="text-xl font-semibold text-white sm:text-2xl">{page.heading}</h1>
            {page.text.map((text) => (
                <p key={text} className="mt-3 max-w-3xl text-sm leading-6 text-gray-400 sm:text-base sm:leading-7">{text}</p>
            ))}
        </section>
    );
}
