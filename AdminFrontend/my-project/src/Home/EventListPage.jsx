import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Check, ChevronLeft, ChevronRight, Image as ImageIcon, Link2, Plus, QrCode, X } from "lucide-react";
import API from "../api";
import { Button, Loading, Nothing, Page, Problem, SearchBox, Tabs, Tag } from "../components/page";
import useLoad from "../hooks/useLoad";
import { eventLink } from "../Share/eventQr";
import ShareEventDialog from "../Share/ShareEventDialog";
import { useAddedTabs } from "../Tabs/tabOptions";
import { loadAllEvents, rememberedAllEvents } from "../utils/sharedData";
import { STATUS, difficultyOf, durationText, normalizeType, stateTone, typeLabel } from "./eventWords";

const HARDNESS = { easy: 1, moderate: 2, difficult: 3, strenuous: 3, hard: 3, "very hard": 4, extreme: 4 };
const hardness = (event) => HARDNESS[(difficultyOf(event) || "").toLowerCase()] ?? 0;
const added = (event) => new Date(event.created_at).getTime() || 0;
const days = (event) => event.duration_days ?? 0;

const SORTS = [
  ["created_desc", "Newest first", (a, b) => added(b) - added(a)],
  ["created_asc", "Oldest first", (a, b) => added(a) - added(b)],
  ["title_asc", "Name A–Z", (a, b) => a.title.localeCompare(b.title)],
  ["title_desc", "Name Z–A", (a, b) => b.title.localeCompare(a.title)],
  ["type_asc", "Type", (a, b) => normalizeType(a.event_type).localeCompare(normalizeType(b.event_type))],
  ["duration_asc", "Shortest first", (a, b) => days(a) - days(b)],
  ["duration_desc", "Longest first", (a, b) => days(b) - days(a)],
  ["difficulty_asc", "Easiest first", (a, b) => hardness(a) - hardness(b)],
  ["difficulty_desc", "Hardest first", (a, b) => hardness(b) - hardness(a)],
];

const CREATED_LABELS = { today: "Created today", week: "Created this week", month: "Created this month" };
const NO_LABEL = "No label";
function createdSince(range) {
  const now = new Date();
  if (range === "today") return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (range === "week") return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  if (range === "month") return new Date(now.getFullYear(), now.getMonth(), 1);
  return null;
}

// Published events whose dates have all passed: nobody can book them until a new date is added.
const loadFinished = () => API.get("/events/admin/needs-dates").then(({ data }) => (data.events || []).map((e) => e.event_id));

const select = "h-11 w-full min-w-0 rounded-xl border border-[#E3E8F0] bg-white px-3 text-base text-[#0F172A] outline-none focus:border-[#1E4FB4] sm:w-auto sm:text-sm";

/** Every event of the website: find one, open it, or copy its link and QR code. */
export default function EventsListPage() {
  const { data, loading, error, reload } = useLoad(loadAllEvents, "Couldn't load events. Please try again.");
  const { data: finished } = useLoad(loadFinished, "");
  const seen = data || rememberedAllEvents(); // events seen earlier in this tab show at once
  const events = useMemo(() => seen || [], [seen]);
  const navigate = useNavigate();
  const addedTabs = useAddedTabs();

  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState(() => ({
    search: "", type: params.get("type") || "all", state: params.get("state") || "all", status: params.get("status") || "", sort: "created_desc", page: 1, size: 25,
  }));
  const change = (next) => setFilters((f) => ({ ...f, page: 1, ...next }));
  const { search, type, state, status, sort, size } = filters;
  const label = params.get("label") || "";
  const created = params.get("created") || "";
  const dropParam = (key) => {
    const next = new URLSearchParams(params);
    next.delete(key);
    setParams(next, { replace: true });
    change({});
  };

  const [sharing, setSharing] = useState(null); // event whose QR and link are open
  const [copied, setCopied] = useState(null); // event whose link was just copied
  const copyLink = async (event) => {
    try {
      await navigator.clipboard.writeText(eventLink(event));
      setCopied(event.event_id);
      setTimeout(() => setCopied((id) => (id === event.event_id ? null : id)), 2000);
    } catch {
      setSharing(event); // copying is blocked here: show the link instead
    }
  };

  const types = [...new Set([...events.map((e) => normalizeType(e.event_type)), ...(type === "all" ? [] : [type])])].sort();
  const states = [...new Set([...events.map((e) => e.state).filter(Boolean), ...(state === "all" ? [] : [state])])].sort();

  const isFinished = (event) => (finished || []).includes(event.event_id);
  const q = search.trim().toLowerCase();
  const since = createdSince(created);
  const matching = events.filter((e) => (type === "all" || normalizeType(e.event_type) === type)
    && (state === "all" || e.state === state)
    && (!label || ((e.label || "").trim() || NO_LABEL) === label)
    && (!since || (e.created_at && new Date(e.created_at) >= since))
    && (!q || `${e.title} ${e.location || ""}`.toLowerCase().includes(q)));
  const inTab = (id) => matching.filter((e) => !id || (id === "finished" ? isFinished(e) : e.status === id));
  const rows = inTab(status).sort(SORTS.find(([id]) => id === sort)[2]);

  const pages = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.min(filters.page, pages);
  const shown = rows.slice((page - 1) * size, page * size);

  const tabs = [
    { id: "", label: "All" }, { id: "published", label: "Published" }, { id: "draft", label: "Drafts" }, { id: "archived", label: "Archived" },
    { id: "finished", label: "Need new dates" },
  ].map((tab) => ({ ...tab, count: seen && (tab.id !== "finished" || finished) ? inTab(tab.id).length : undefined }));
  const chips = [label && ["label", `Label: ${label}`], created && ["created", CREATED_LABELS[created] || created]].filter(Boolean);
  const filtered = search || type !== "all" || state !== "all" || status || chips.length > 0 || sort !== "created_desc";
  const clear = () => { change({ search: "", type: "all", state: "all", status: "", sort: "created_desc" }); setParams({}, { replace: true }); };

  return (
    <Page title="Events" text="Every trek, tour and activity on your website. Open one to add dates, change prices or edit it." onRefresh={reload} loading={loading}
      actions={<Button kind="primary" icon={Plus} onClick={() => navigate("/admin/events/new")}>New event</Button>}>
      <Problem>{error}</Problem>
      <Tabs items={tabs} value={status} onChange={(id) => change({ status: id })} className="mb-3" />

      <div className="mb-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <SearchBox value={search} onChange={(value) => change({ search: value })} placeholder="Search by name or place" label="Search events" className="col-span-2 sm:min-w-56 sm:flex-1" />
        <select aria-label="Type" value={type} onChange={(e) => change({ type: e.target.value })} className={select}>
          <option value="all">All types</option>
          {types.map((t) => <option key={t} value={t}>{typeLabel(t, addedTabs)}</option>)}
        </select>
        <select aria-label="State" value={state} onChange={(e) => change({ state: e.target.value })} className={select}>
          <option value="all">All states</option>
          {states.map((s) => <option key={s} value={s}>{s === "Upcoming" ? "Upcoming (Coming soon)" : s}</option>)}
        </select>
        <select aria-label="Sort" value={sort} onChange={(e) => change({ sort: e.target.value })} className={`${select} col-span-2`}>
          {SORTS.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
        </select>
      </div>

      {filtered && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {chips.map(([key, text]) => (
            <button key={key} type="button" onClick={() => dropParam(key)} aria-label={`Remove filter ${text}`} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#EAF0FB] px-3 text-sm font-medium text-[#1E4FB4]">
              {text}<X size={14} aria-hidden="true" />
            </button>
          ))}
          <button type="button" onClick={clear} className="h-9 px-1 text-sm font-medium text-[#1E4FB4] hover:underline">Clear filters</button>
        </div>
      )}

      {!seen && loading && <Loading rows={6} />}
      {seen && rows.length === 0 && (
        <Nothing title={events.length === 0 ? "No events yet" : status === "finished" && !q ? "Every event has a coming date" : "No events match"}
          action={filtered ? <Button onClick={clear}>Show all events</Button> : undefined}>
          {events.length === 0 ? "Add your first event and it will show here." : status === "finished" && !q ? "When all dates of an event have passed, it shows here so you can add the next one." : "Try another word or fewer filters."}
        </Nothing>
      )}

      {shown.length > 0 && (
        <ul className="divide-y divide-[#EBEFF5] overflow-hidden rounded-2xl border border-[#E3E8F0] bg-white">
          {shown.map((event) => {
            const photo = event.cover_image_url || event.poster_horizontal_1_url || event.poster_vertical_3_url;
            const facts = [typeLabel(event.event_type, addedTabs), durationText(event), difficultyOf(event), event.max_participants_allowed ? `${event.max_participants_allowed} people` : ""].filter(Boolean);
            const over = isFinished(event);
            return (
              <li key={event.event_id} className="relative flex items-start gap-3 p-3 hover:bg-[#F8FAFD] sm:items-center sm:gap-4 sm:px-4">
                <span className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#EEF2F6] text-[#5B6475]">
                  <ImageIcon size={18} aria-hidden="true" />
                  {photo && <img src={photo} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />}
                </span>
                <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-4">
                  <div className="min-w-0 flex-1">
                    <Link to={`/admin/events/${event.event_id}`} className="line-clamp-2 font-medium leading-snug text-[#0F172A] after:absolute after:inset-0 sm:line-clamp-1">{event.title}</Link>
                    {event.location && <p className="mt-0.5 truncate text-sm text-[#5B6475]">{event.location}</p>}
                    <p className="mt-0.5 text-sm text-[#5B6475]">{facts.join(" · ")}</p>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 sm:mt-0 sm:justify-end">
                    {event.status !== "published" && <Tag tone={STATUS[event.status]?.tone}>{STATUS[event.status]?.label || event.status}</Tag>}
                    {event.state && <Tag tone={stateTone(event.state)}>{event.state}</Tag>}
                    {over && <Link to={`/admin/events/${event.event_id}#dates`} className="relative inline-flex h-7 items-center rounded-full bg-[#FEF4E6] px-2.5 text-xs font-medium text-[#B45309] hover:underline">Add new date</Link>}
                  </div>
                </div>
                <div className="relative flex shrink-0 flex-col gap-1.5 sm:flex-row">
                  <Button icon={QrCode} onClick={() => setSharing(event)} title="QR code and link" aria-label={`QR code and link for ${event.title}`} />
                  {event.status === "published" && <Button icon={copied === event.event_id ? Check : Link2} onClick={() => copyLink(event)} title={copied === event.event_id ? "Copied" : "Copy link"} aria-label={`Copy link for ${event.title}`} />}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {rows.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[#5B6475]">Showing {(page - 1) * size + 1}–{Math.min(page * size, rows.length)} of {rows.length}</p>
          <div className="flex items-center gap-2">
            <select aria-label="Events per page" value={size} onChange={(e) => change({ size: Number(e.target.value) })} className="h-10 rounded-xl border border-[#E3E8F0] bg-white px-2 text-base text-[#0F172A] outline-none focus:border-[#1E4FB4] sm:text-sm">
              {[10, 25, 50].map((n) => <option key={n} value={n}>{n} per page</option>)}
            </select>
            <Button icon={ChevronLeft} aria-label="Previous page" disabled={page === 1} onClick={() => change({ page: page - 1 })} />
            <span className="px-1 text-sm tabular-nums text-[#0F172A]">{page} / {pages}</span>
            <Button icon={ChevronRight} aria-label="Next page" disabled={page === pages} onClick={() => change({ page: page + 1 })} />
          </div>
        </div>
      )}
      {sharing && <ShareEventDialog event={sharing} onClose={() => setSharing(null)} />}
    </Page>
  );
}
