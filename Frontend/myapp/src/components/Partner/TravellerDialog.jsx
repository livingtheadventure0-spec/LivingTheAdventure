import { useState } from "react";
import { getApiErrorMessage } from "../../api/errors.js";
import PartnerDialog, { inputClass, primaryClass, quietClass } from "./PartnerDialog.jsx";
import { day, people, saveTraveller, validPhone } from "./partnerApi.js";

/** The main person who is really going on a booking. */
export default function TravellerDialog({ booking, user, onClose, onSaved }) {
    const [name, setName] = useState(booking.traveller_name || "");
    const [phone, setPhone] = useState(booking.traveller_phone || "");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    const save = async (e) => {
        e.preventDefault();
        if (!name.trim()) { setError("Enter the participant's name."); return; }
        if (!validPhone(phone)) { setError("Enter the participant's 10-digit mobile number."); return; }
        setSaving(true);
        setError("");
        try {
            onSaved(await saveTraveller(user, booking.booking_id, { name, phone }));
            onClose();
        } catch (err) {
            setError(getApiErrorMessage(err, "Couldn't save. Please try again."));
            setSaving(false);
        }
    };

    return (
        <PartnerDialog
            title={booking.traveller_name ? "Edit participant" : "Who is travelling?"}
            subtitle={`${booking.event_title}, ${day(booking.start_datetime)}, ${people(booking.number_of_people)}`}
            onClose={onClose}
            footer={<>
                <button type="button" onClick={onClose} className={quietClass}>Cancel</button>
                <button type="submit" form="traveller-form" disabled={saving} className={primaryClass}>{saving ? "Saving…" : "Save participant"}</button>
            </>}
        >
            <form id="traveller-form" onSubmit={save} noValidate className="space-y-4">
                <p className="text-sm leading-relaxed text-gray-400">Add one main person. We use this at the pickup, and you can send them the pickup reminder.</p>
                <label className="block text-sm text-gray-300">Name
                    <input value={name} onChange={(e) => { setName(e.target.value); setError(""); }} maxLength={120} autoComplete="off" className={`${inputClass} mt-2`} />
                </label>
                <label className="block text-sm text-gray-300">Mobile number
                    <input value={phone} onChange={(e) => { setPhone(e.target.value); setError(""); }} maxLength={20} type="tel" inputMode="tel" autoComplete="off" placeholder="10-digit number" className={`${inputClass} mt-2`} />
                </label>
                {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
            </form>
        </PartnerDialog>
    );
}
