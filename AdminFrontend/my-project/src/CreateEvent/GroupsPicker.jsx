import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import API from "../api";

/**
 * Tick the trip groups (Near Pune, Sahyadri…) this event belongs to.
 * `changes`: { [group id]: true | false }, only what was changed here; saved after the event itself.
 */
export default function GroupsPicker({ eventId, changes, onChange }) {
    const [groups, setGroups] = useState(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let active = true;
        API.get("/groups/all")
            .then(({ data }) => { if (active) setGroups(data.groups.filter((group) => group.kind === "picked")); })
            .catch(() => { if (active) setFailed(true); });
        return () => { active = false; };
    }, []);

    if (failed) return <p className="text-sm text-[#5B6475]">Your groups couldn't be loaded. You can still save the event.</p>;
    if (!groups) return <div className="h-10 animate-pulse rounded-2xl bg-[#F3F6FB]" />;
    const manager = <Link to="/admin/tabs" className="font-medium text-[#1E4FB4] hover:underline">Tabs & banners</Link>;
    if (!groups.length) return <p className="text-sm text-[#5B6475]">No groups yet. Make one, such as Near Pune, in {manager}.</p>;

    return (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Groups">
            {groups.map((group) => {
                const was = group.event_ids.includes(eventId);
                const on = changes[group.id] ?? was;
                return (
                    <button key={group.id} type="button" aria-pressed={on} onClick={() => onChange({ ...changes, [group.id]: !on })}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition-colors ${on ? "border-[#1E4FB4] bg-[#EAF0FB] font-medium text-[#0F3D91]" : "border-[#E3E8F0] bg-white text-[#334155] hover:border-[#1E4FB4]"}`}>
                        {on && <Check size={14} />}{group.name}{!group.visible && " (hidden)"}
                    </button>
                );
            })}
        </div>
    );
}
