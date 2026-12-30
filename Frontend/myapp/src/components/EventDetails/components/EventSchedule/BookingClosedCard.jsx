import { FaClock } from "react-icons/fa";
import { bookingClosesAt, closingTime } from "../../../../utils/bookingWindow.js";

/** Shown instead of the booking form from 1 hour before departure. */
export default function BookingClosedCard({ schedule, otherDates }) {
    return (
        <div className="rounded-2xl border border-white/10 bg-neutral-900/60 p-6 sm:p-8" role="status">
            <FaClock className="text-2xl text-amber-300" aria-hidden="true" />
            <h3 className="mt-4 text-xl font-semibold text-white">Booking for this date is closed</h3>
            <p className="mt-2 text-base leading-relaxed text-neutral-300">
                Booking closes 1 hour before departure. For this date the last pickup closed on {closingTime(bookingClosesAt(schedule?.schedule_data))}.
            </p>
            <p className="mt-2 text-base leading-relaxed text-neutral-300">
                {otherDates ? "Please choose another date above." : "New dates will show here when we add them."}
            </p>
        </div>
    );
}
