import { useCallback, useEffect, useState } from "react";
import { CalendarClock, ExternalLink, EyeOff, MapPinned, Pencil, Plus, Trash2 } from "lucide-react";
import API from "../api";
import { errorText } from "../components/adminUi";
import GroupDialog from "./GroupDialog";
import PageBoard from "./PageBoard";
import { Chip } from "./tabParts";
import { SITE, counted, toolClass } from "./tabOptions";

function GroupRow({ group, live, onEdit, onDelete }) {
    const Icon = group.kind === "dates" ? CalendarClock : MapPinned;
    return (
        <li className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-[#E3E8F0] bg-white p-3 shadow-sm sm:flex-nowrap sm:p-4 ${group.visible ? "" : "opacity-70"}`}>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF0FB] text-[#1E4FB4]"><Icon size={19} aria-hidden="true" /></span>
            <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-semibold text-[#0F172A]">
                    {group.name}
                    {!group.visible && <span className="inline-flex items-center gap-1 rounded-full bg-[#B45309]/10 px-2 py-0.5 text-xs font-medium text-[#B45309]"><EyeOff size={12} />Hidden</span>}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <Chip>{group.kind === "dates" ? "Fills itself: trips with a date" : counted(live, "live trip")}</Chip>
                    {group.visible && <Chip>{group.show_on_home ? "On home page" : "Not on home page"}</Chip>}
                    {group.visible && <Chip>{group.show_on_pages || Object.values(group.pages || {}).some((place) => place >= 0) ? "Inside pages" : "Not inside pages"}</Chip>}
                </div>
            </div>
            <div className="flex w-full items-center justify-end sm:ml-auto sm:w-auto">
                {group.visible && <a href={`${SITE}/explore/${group.key}`} target="_blank" rel="noreferrer" aria-label={`Open ${group.name} on the website`} title="Open on the website" className={toolClass}><ExternalLink size={16} /></a>}
                <button type="button" onClick={() => onEdit(group)} aria-label={`Edit ${group.name}`} title="Edit" className={toolClass}><Pencil size={16} /></button>
                <button type="button" onClick={() => onDelete(group)} aria-label={`Delete ${group.name}`} title="Delete" className={`${toolClass} hover:text-[#C2362F]`}><Trash2 size={16} /></button>
            </div>
        </li>
    );
}

/**
 * Groups of trips the team makes itself: Near Pune, Sahyadri, Upcoming events…
 * Each is a row on the home page, a button inside the pages (Treks, Tours…), or both.
 * Backend: /groups (GET /all, POST, PUT /{id}, DELETE /{id}).
 */
export default function GroupsSection({ tabs, onTabsMoved }) {
    const [groups, setGroups] = useState(null);
    const [events, setEvents] = useState([]);
    const [dialog, setDialog] = useState(null); // { group } to edit, {} to add
    const [notice, setNotice] = useState(null);
    const load = useCallback(() => API.get("/groups/all")
        .then(({ data }) => { setEvents(data.events); setGroups(data.groups); })
        .catch((err) => setNotice({ ok: false, text: errorText(err, "Couldn't load your groups. Please refresh the page.") })), []);
    useEffect(() => { load(); }, [load]);

    const saved = (group) => {
        setGroups((list) => (dialog.group ? list.map((item) => (item.id === group.id ? group : item)) : [...list, group]));
        setNotice({ ok: true, text: `${group.name} saved. The website shows it within about 5 minutes.` });
        setDialog(null);
    };
    const remove = async (group) => {
        if (!window.confirm(`Delete the group "${group.name}"? Its trips stay on the website.`)) return;
        try {
            await API.delete(`/groups/${group.id}`);
            setGroups((list) => list.filter((item) => item.id !== group.id));
            setNotice({ ok: true, text: `${group.name} deleted. Its trips are still on the website.` });
        } catch (err) {
            setNotice({ ok: false, text: errorText(err, "Couldn't delete. Please try again.") });
        }
    };

    const live = new Set(events.filter((event) => event.live).map((event) => event.id));

    return (
        <section aria-labelledby="groups-title" className="mt-12 border-t border-[#E3E8F0] pt-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h2 id="groups-title" className="font-serif text-2xl text-[#0F172A]">Your groups</h2>
                    <p className="mt-1 max-w-xl text-sm text-[#5B6475]">
                        Make any group you like, such as Near Pune, Sahyadri or Himalayas, and tick its trips. Then choose a page below and drag the group to its place.
                    </p>
                </div>
                <button type="button" onClick={() => setDialog({})} disabled={!groups} className="inline-flex items-center gap-2 rounded-xl bg-[#0F3D91] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1E4FB4] disabled:opacity-50">
                    <Plus size={16} />Add a group
                </button>
            </div>

            {notice && (
                <p role={notice.ok ? "status" : "alert"} className={`mt-5 rounded-xl border px-4 py-3 text-sm ${notice.ok ? "border-[#15803D]/20 bg-[#15803D]/[0.06] text-[#15803D]" : "border-[#C2362F]/20 bg-[#C2362F]/[0.06] text-[#C2362F]"}`}>{notice.text}</p>
            )}

            {groups && <PageBoard tabs={tabs} groups={groups} events={events} onGroups={setGroups} onTabsMoved={onTabsMoved} onEdit={(group) => setDialog({ group })} />}

            {groups?.length > 0 && <h3 className="mt-8 font-semibold text-[#0F172A]">All your groups</h3>}
            {groups?.length > 0 && (
                <ul className="mt-3 space-y-2.5">
                    {groups.map((group) => (
                        <GroupRow key={group.id} group={group} live={group.event_ids.filter((id) => live.has(id)).length}
                             onEdit={(item) => setDialog({ group: item })} onDelete={remove} />
                    ))}
                </ul>
            )}
            {groups?.length === 0 && (
                <p className="mt-6 rounded-2xl border border-dashed border-[#CBD5E1] px-4 py-6 text-center text-sm text-[#5B6475]">No groups yet. Click Add a group, and it appears in the picture above.</p>
            )}
            {!groups && !notice && <div className="mt-6 h-40 animate-pulse rounded-3xl bg-white" />}
            {groups?.length > 0 && <p className="mt-4 text-xs leading-5 text-[#5B6475]">A group with no live trips stays hidden from visitors until you add one.</p>}

            {dialog && <GroupDialog key={dialog.group?.id || "new"} group={dialog.group} events={events} onClose={() => setDialog(null)} onSaved={saved} />}
        </section>
    );
}
