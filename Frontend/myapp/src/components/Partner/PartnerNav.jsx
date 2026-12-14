import { Link } from "react-router-dom";

const PAGES = [["/partner", "Dashboard"], ["/", "Explore trips"], ["/profile", "My profile"]];
const item = "inline-flex min-h-9 items-center whitespace-nowrap rounded-full px-3 sm:px-4";

/** A travel partner's switch, the same on the dashboard and the profile. `current`: the open page's address. */
export default function PartnerNav({ current, className = "" }) {
    return (
        <nav aria-label="Your pages" className={`flex w-fit rounded-full border border-white/15 p-1 text-sm font-medium ${className}`}>
            {PAGES.map(([to, label]) => (to === current
                ? <span key={to} aria-current="page" className={`${item} bg-white text-black`}>{label}</span>
                : <Link key={to} to={to} className={`${item} text-gray-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60`}>{label}</Link>))}
        </nav>
    );
}
