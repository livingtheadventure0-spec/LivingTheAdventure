import Mark from "../assets/brand-mark.svg";

/**
 * Admin logo: the website's infinity icon on a navy tile, with the name beside it.
 * size "sm" for the phone top bar, "md" for the sidebar, "lg" for the sign-in pages.
 */
export default function BrandLogo({ size = "md" }) {
    const lg = size === "lg";
    // Top bar on phones: smaller mark, name on one line, no "Admin console" line.
    if (size === "sm") {
        return (
            <span className="inline-flex items-center gap-2">
                <img src={Mark} alt="" className="h-9 w-9" />
                <span className="whitespace-nowrap leading-tight">
                    <span className="block text-[15px] font-extrabold tracking-tight text-[#0B2463]">Living</span>
                    <span className="block text-[11px] font-medium text-[#1E4FB4]">the Adventure</span>
                </span>
                <span className="sr-only">Living The Adventure admin console</span>
            </span>
        );
    }
    return (
        <span className="inline-flex items-center gap-3">
            <img src={Mark} alt="" className={lg ? "h-12 w-12" : "h-11 w-11"} />
            <span className="leading-[1.1]">
                <span className={`block font-extrabold tracking-tight text-[#0B2463] ${lg ? "text-xl" : "text-[17px]"}`}>Living</span>
                <span className={`block font-medium text-[#1E4FB4] ${lg ? "text-sm" : "text-[12.5px]"}`}>the Adventure</span>
                <span className="mt-0.5 block text-[10px] font-bold uppercase tracking-[0.14em] text-[#6B7586]">Admin console</span>
            </span>
            <span className="sr-only">Living The Adventure admin console</span>
        </span>
    );
}
