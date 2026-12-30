import { Link } from "react-router-dom";
import { FaChevronRight } from "react-icons/fa";

/** Top of the plain pages (dates, help, contact, policies). On phones the back button stands left of "Home". */
export default function InfoHeader({ title, children }) {
    return (
        <header className="border-b border-white/10 bg-black px-4 pb-8 pt-6 sm:py-12 sm:pl-24 sm:pr-6">
            <div className="mx-auto max-w-5xl">
                <nav aria-label="Breadcrumb" className="mb-6 flex items-center gap-2 pl-12 text-xs text-gray-400 sm:mb-4 sm:pl-0">
                    <Link to="/" className="-my-3 py-3 transition-colors hover:text-white">Home</Link>
                    <FaChevronRight className="text-[10px]" aria-hidden="true" />
                    <span className="text-gray-300">{title}</span>
                </nav>
                <h1 className="font-bebas text-4xl uppercase tracking-widest text-white sm:text-5xl">{title}</h1>
                {children}
            </div>
        </header>
    );
}
