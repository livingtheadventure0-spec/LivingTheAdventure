import { FaWhatsapp } from "react-icons/fa";
import { formatDate, formatPrice } from "../../Common/EventCard/eventCardData.js";
import { openPickups } from "../../../utils/bookingWindow.js";
import { whatsappLink } from "../../../utils/whatsapp.js";

/** The lowest pickup price of a date, and whether other pickups cost more. */
function priceOf(schedule) {
    const prices = openPickups(schedule?.schedule_data).map((pickup) => Number(pickup?.price_per_person)).filter((price) => price > 0);
    if (!prices.length) return null;
    const lowest = Math.min(...prices);
    return { lowest, varies: prices.some((price) => price > lowest) };
}

/** What the bar says about the chosen date: [first line, second line]. */
function summary({ schedule, loading, failed, closed, full, openDates }) {
    if (loading) return ["Checking dates…", ""];
    if (!schedule) return failed ? ["Dates didn't load", "Please open this page again"] : ["Dates coming soon", "Ask us on WhatsApp"];
    if (closed) return ["Booking closed", openDates ? "Other dates are open" : "New dates coming soon"];
    const price = priceOf(schedule);
    const start = new Date(schedule.schedule_data?.basic_details?.start_datetime);
    const when = [formatDate(start), full && "Full"].filter(Boolean).join(" · ");
    if (!price) return [when, ""];
    return [<>{price.varies && <span className="mr-1 text-xs font-normal text-neutral-400">from</span>}{formatPrice(price.lowest)}<span className="ml-1 hidden text-sm font-normal text-neutral-400 sm:inline">per person</span></>, when];
}

const MAIN = "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black sm:min-w-40 sm:px-8";
const SIDE = "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full border border-white/35 text-xs font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-wait disabled:opacity-70 sm:px-5 sm:text-sm";

/** Fixed to the bottom of a trip page: price and date, share, PDF, and the way to booking. */
export default function TripBar({ title, schedule, loading, failed, closed, full, openDates, pdfState, onShare, onPdf }) {
    const [first, second] = summary({ schedule, loading, failed, closed, full, openDates });
    const askUs = !loading && !failed && (!schedule || (closed && !openDates));
    const toBooking = () => document.getElementById("event-booking-section")?.scrollIntoView({ behavior: "smooth", block: "start" });

    return (
        <div className="fixed inset-x-0 bottom-0 z-50 border-t border-white/15 bg-black/95 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-8px_30px_rgba(0,0,0,0.35)] backdrop-blur-md sm:px-6 sm:py-4">
            <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3">
                <div className="min-w-0" aria-live="polite">
                    <p className="text-base font-semibold leading-5 text-white tabular-nums sm:text-xl sm:leading-6">{first}</p>
                    {second && <p className={`mt-0.5 text-xs leading-4 text-neutral-300 sm:text-sm sm:leading-5 ${askUs ? "hidden sm:block" : ""}`}>{second}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                    <button type="button" onClick={onShare} className={SIDE} aria-label="Share this event" title="Share this event">
                        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
                            <circle cx="18" cy="5" r="3" />
                            <circle cx="6" cy="12" r="3" />
                            <circle cx="18" cy="19" r="3" />
                            <path d="m8.7 10.6 6.6-4.2M8.7 13.4l6.6 4.2" strokeLinecap="round" />
                        </svg>
                        <span className="hidden sm:inline">Share</span>
                    </button>
                    <button
                        type="button"
                        onClick={onPdf}
                        disabled={pdfState === "loading"}
                        aria-busy={pdfState === "loading"}
                        className={SIDE}
                        aria-label={pdfState === "loading" ? "Preparing PDF" : "Download event guide as PDF"}
                        title={pdfState === "error" ? "Could not create the PDF. Please try again." : "Download event guide (PDF)"}
                    >
                        {pdfState === "loading" ? (
                            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-hidden="true" />
                        ) : (
                            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="hidden h-4 w-4 sm:block">
                                <path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14" />
                            </svg>
                        )}
                        <span className="hidden sm:inline" aria-live="polite">
                            {pdfState === "loading" ? "Preparing PDF…" : pdfState === "error" ? "Try again" : "Download PDF"}
                        </span>
                        {pdfState !== "loading" && <span className="sm:hidden">{pdfState === "error" ? "Retry" : "PDF"}</span>}
                    </button>
                    {askUs ? (
                        <a href={whatsappLink(`Hi Living The Adventure, when is the next date for ${title}?`)} target="_blank" rel="noopener noreferrer" className={`${MAIN} bg-[#25D366] text-black hover:bg-[#1fbd5a]`}>
                            <FaWhatsapp className="text-lg" aria-hidden="true" />
                            <span><span className="hidden sm:inline">Ask on </span>WhatsApp</span>
                        </a>
                    ) : (
                        <button type="button" onClick={toBooking} className={`${MAIN} bg-white text-black hover:bg-neutral-200`}>
                            {!schedule ? "See dates" : closed ? "Other dates" : full ? "Notify me" : "Book Now"}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}
