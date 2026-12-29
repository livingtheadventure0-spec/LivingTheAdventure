import { StickyNote } from "lucide-react";

/** The optional note of one day in a day-by-day plan. Shown in a highlighted box on the event page and in its PDF. */
export default function DayNoteInput({ day, value, onChange }) {
    return (
        <label className="block rounded-xl border border-[#B45309]/25 bg-[#B45309]/[0.05] p-3">
            <span className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#B45309]">
                <StickyNote size={14} aria-hidden="true" /> Note for day {day} (optional)
            </span>
            <textarea
                rows={2}
                value={value || ""}
                onChange={(event) => onChange(event.target.value)}
                placeholder="Carry a torch, the trek starts in the dark."
                className="block w-full resize-y rounded-lg border border-[#E3E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#5B6475]/60 outline-none transition focus:border-[#1E4FB4] focus:ring-4 focus:ring-[#1E4FB4]/10"
            />
        </label>
    );
}
