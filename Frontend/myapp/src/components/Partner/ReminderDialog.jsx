import { useEffect, useState } from "react";
import { FaWhatsapp } from "react-icons/fa";
import { getApiErrorMessage } from "../../api/errors.js";
import PartnerDialog, { inputClass, primaryClass, quietClass } from "./PartnerDialog.jsx";
import { fetchReminder, markReminded } from "./partnerApi.js";

/** The pickup message for the participant, sent by the partner from their own WhatsApp. */
export default function ReminderDialog({ booking, user, onClose, onSaved }) {
    const [reminder, setReminder] = useState(null);
    const [text, setText] = useState("");
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;
        fetchReminder(user, booking.booking_id)
            .then((data) => { if (active) { setReminder(data); setText(data.text); } })
            .catch((err) => { if (active) setError(getApiErrorMessage(err, "Couldn't make the reminder. Please try again.")); });
        return () => { active = false; };
    }, [user, booking.booking_id]);

    // WhatsApp opens in its own tab; note it here even if saving the note fails.
    const opened = () => {
        markReminded(user, booking.booking_id).then(onSaved).catch(() => {});
        onClose();
    };

    return (
        <PartnerDialog
            title="Pickup reminder"
            subtitle={`To ${booking.traveller_name}, ${booking.traveller_phone}`}
            onClose={onClose}
            footer={<>
                <button type="button" onClick={onClose} className={quietClass}>Not now</button>
                {reminder && (
                    <a href={`https://wa.me/${reminder.phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" onClick={opened} className={primaryClass}>
                        <FaWhatsapp className="text-base" aria-hidden="true" /> Open WhatsApp
                    </a>
                )}
            </>}
        >
            {error ? <p role="alert" className="text-sm text-red-300">{error}</p>
                : !reminder ? <div className="h-64 animate-pulse rounded-xl bg-white/5" aria-label="Loading" />
                    : (
                        <div className="space-y-4">
                            {reminder.missing.length > 0 && (
                                <p className="rounded-lg border border-amber-400/30 bg-amber-400/[0.06] px-4 py-3 text-sm leading-relaxed text-amber-100">
                                    Our team hasn&apos;t added {reminder.missing.join(" and ")} yet. You can send this now, or wait until closer to the trip.
                                </p>
                            )}
                            <label className="block text-sm text-gray-300">Message (you can change it)
                                <textarea value={text} onChange={(e) => setText(e.target.value)} rows={14} className={`${inputClass} mt-2 resize-y leading-relaxed`} />
                            </label>
                        </div>
                    )}
        </PartnerDialog>
    );
}
