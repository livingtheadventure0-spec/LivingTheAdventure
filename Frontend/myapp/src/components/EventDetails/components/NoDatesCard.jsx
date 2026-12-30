import { Link } from "react-router-dom";
import { FaWhatsapp } from "react-icons/fa";
import { whatsappLink } from "../../../utils/whatsapp.js";

/** In place of the booking form when a trip has no date yet. `failed`: the dates could not be loaded. */
export default function NoDatesCard({ title, failed }) {
    return (
        <div className="mx-auto max-w-xl rounded-2xl border border-white/10 bg-neutral-900/60 p-6 text-center sm:p-8">
            <h2 className="text-2xl font-semibold text-white">{failed ? "The dates didn't load" : "Dates coming soon"}</h2>
            <p className="mt-2 text-base leading-relaxed text-neutral-300">
                {failed ? "Please check your internet and try again." : "There is no open date for this trip right now. Ask us on WhatsApp about the next one."}
            </p>
            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
                {failed ? (
                    <button type="button" onClick={() => window.location.reload()} className="inline-flex min-h-12 items-center justify-center rounded-full bg-white px-6 text-sm font-semibold text-black hover:bg-neutral-200">Try again</button>
                ) : (
                    <a href={whatsappLink(`Hi Living The Adventure, when is the next date for ${title}?`)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#25D366] px-6 text-sm font-semibold text-black transition-colors hover:bg-[#1fbd5a]">
                        <FaWhatsapp className="text-lg" aria-hidden="true" />Ask on WhatsApp
                    </a>
                )}
                <Link to="/events" className="inline-flex min-h-12 items-center justify-center rounded-full border border-white/25 px-6 text-sm font-semibold text-white transition-colors hover:bg-white/10">Trips with open dates</Link>
            </div>
        </div>
    );
}
