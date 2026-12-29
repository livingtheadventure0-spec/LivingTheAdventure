import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import API from "../api";

/**
 * Tick which website sub-filters an event belongs to (e.g. Trip type → Weekend trip).
 * Filters are made in Tabs & banners, Filters. A choice filled by a group is only shown. Selected ids go in `filter_tags`;
 * old Water/Land/Air picks in `activity_types` count as ticked too.
 */
export default function WebsiteFiltersPicker({ eventType, filterTags, activityTypes, onChange }) {
    const [filters, setFilters] = useState(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let cancelled = false;
        API.get("/event-filters/all")
            .then(({ data }) => { if (!cancelled) setFilters(data.filters || []); })
            .catch(() => { if (!cancelled) setFailed(true); });
        return () => { cancelled = true; };
    }, []);

    const manager = `/admin/tabs?view=filters&page=${eventType}`;
    if (failed) return <p className="text-sm text-[#5B6475]">Website filters couldn't be loaded. You can still save the event.</p>;
    if (!filters) return <div className="h-16 animate-pulse rounded-2xl bg-[#F3F6FB]" />;

    const groups = filters
        .filter((f) => f.event_type === eventType && f.options.length)
        .sort((a, b) => a.position - b.position || a.id - b.id);
    const selected = new Set([...(filterTags || []), ...(activityTypes || [])]);

    if (!groups.length) {
        return (
            <p className="rounded-2xl border border-dashed border-[#CBD5E1] px-4 py-3 text-sm text-[#5B6475]">
                No filters for this page yet. Make them in{" "}
                <Link to={manager} className="font-medium text-[#1E4FB4] hover:underline">Tabs & banners, Filters</Link>.
            </p>
        );
    }

    const toggle = (id) => {
        if (selected.has(id)) {
            onChange({
                filter_tags: (filterTags || []).filter((t) => t !== id),
                activity_types: (activityTypes || []).filter((t) => t !== id),
            });
        } else {
            onChange({ filter_tags: [...(filterTags || []), id], activity_types: activityTypes || [] });
        }
    };

    return (
        <div className="space-y-4">
            {groups.map((g) => (
                <div key={g.id}>
                    <p className="mb-2 text-xs font-medium text-[#5B6475]">
                        {g.name}
                        {!g.visible && <span className="ml-1.5 text-[#94A3B8]">(hidden on website)</span>}
                        {g.match_pickup_city && <span className="ml-1.5 text-[#94A3B8]">· pickup cities match automatically</span>}
                    </p>
                    <div className="flex flex-wrap gap-2" role="group" aria-label={g.name}>
                        {g.options.map((o) => {
                            if (o.group) return <span key={o.id} title="Filled by your group. Change its trips in Tabs & banners, Groups." className="inline-flex items-center rounded-full border border-dashed border-[#CBD5E1] px-3.5 py-1.5 text-sm text-[#5B6475]">{o.label}: from your group</span>;
                            const on = selected.has(o.id);
                            return (
                                <button
                                    key={o.id}
                                    type="button"
                                    aria-pressed={on}
                                    onClick={() => toggle(o.id)}
                                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition-colors ${on ? "border-[#1E4FB4] bg-[#EAF0FB] font-medium text-[#0F3D91]" : "border-[#E3E8F0] bg-white text-[#334155] hover:border-[#1E4FB4]"}`}
                                >
                                    {on && <Check size={14} />}{o.label}
                                </button>
                            );
                        })}
                    </div>
                </div>
            ))}
            <p className="text-xs text-[#5B6475]">
                Change filters, or tick many trips at once, in <Link to={manager} className="font-medium text-[#1E4FB4] hover:underline">Tabs & banners, Filters</Link>.
            </p>
        </div>
    );
}
