import { useState } from "react";
import { displayTitle } from "../Common/EventCard/eventCardData.js";
import PartnerDialog, { inputClass, quietClass } from "./PartnerDialog.jsx";
import TripPhoto from "./TripPhoto.jsx";
import { day, shortId } from "./partnerApi.js";

const SEARCH_FROM = 5;

/** Photo, trip, date, number and participant: which booking this is, at a glance. */
export function BookingLine({ booking: b }) {
    const cancelled = b.booking_status === "CANCELLED";
    return (
        <>
            <TripPhoto src={b.cover_image_url} muted={cancelled} className="h-14 w-14 rounded-lg" />
            <span className="min-w-0 flex-1 text-left">
                <span className="block break-words text-sm font-semibold leading-snug text-white">{displayTitle(b.event_title)}</span>
                <span className="mt-0.5 block break-words text-sm leading-snug text-gray-400">
                    {day(b.start_datetime, { year: undefined })} · #{shortId(b.booking_id)}{b.traveller_name ? ` · ${b.traveller_name}` : ""}
                    {cancelled && <span className="text-red-200"> · Cancelled</span>}
                </span>
            </span>
        </>
    );
}

/** Choose the booking a message is about. Coming trips first, soonest on top. */
export default function BookingPicker({ bookings, chosen, onPick, onClose }) {
    const [search, setSearch] = useState("");
    const words = search.trim().toLowerCase().replace(/^#/, "");
    const list = bookings
        .filter((b) => !words || [b.event_title, b.traveller_name, b.traveller_phone, b.booking_id].some((x) => String(x || "").toLowerCase().includes(words)))
        .sort((a, b) => b.upcoming - a.upcoming || (a.upcoming ? 1 : -1) * String(a.start_datetime || "").localeCompare(String(b.start_datetime || "")));
    return (
        <PartnerDialog title="Which booking?" subtitle="Our team sees it with your message." onClose={onClose} footer={<button type="button" onClick={onClose} className={quietClass}>Close</button>}>
            {bookings.length >= SEARCH_FROM && <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search bookings" placeholder="Trip, participant or booking number" className={`${inputClass} mb-3`} />}
            {list.length === 0 && <p className="py-6 text-center text-sm text-gray-400">No bookings match.</p>}
            <ul className="space-y-2">
                {list.map((b) => (
                    <li key={b.booking_id}>
                        <button type="button" aria-pressed={b.booking_id === chosen} onClick={() => onPick(b.booking_id)}
                            className={`flex w-full items-center gap-3 rounded-xl border p-2.5 transition-colors hover:border-white/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${b.booking_id === chosen ? "border-amber-300/70 bg-amber-300/[0.06]" : "border-white/10"}`}>
                            <BookingLine booking={b} />
                        </button>
                    </li>
                ))}
            </ul>
        </PartnerDialog>
    );
}
