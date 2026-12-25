import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, CreditCard, Image as ImageIcon,
  MapPinned, RefreshCw, Search, ShieldCheck, UserRound,
} from "lucide-react";
import API from "../api";
import Navbar from "../components/Navbar/NavBar";
import { describePermissions } from "../access";

/**
 * Activity: who did what, in plain sentences.
 * Backend: GET /logs/admin (adds actor and target_name to each entry).
 */

const PAGE_SIZE = 50;
const inputClass = "w-full rounded-xl border border-[#E3E8F0] bg-white px-3 py-2.5 text-sm text-[#1E293B] outline-none transition focus:border-[#1E4FB4] focus:ring-4 focus:ring-[#1E4FB4]/10";

const GROUPS = [
  { key: "", label: "Everything" },
  { key: "admins", label: "Admin team" },
  { key: "events", label: "Events & dates" },
  { key: "banners", label: "Home banners" },
  { key: "payments", label: "Payments" },
  { key: "customers", label: "Customers" },
];

const KIND_STYLE = {
  admins: { icon: ShieldCheck, tint: "bg-[#EAF0FB] text-[#0F3D91]" },
  events: { icon: MapPinned, tint: "bg-[#E9F6EF] text-[#15803D]" },
  banners: { icon: ImageIcon, tint: "bg-[#F3EEFB] text-[#6D3FB4]" },
  payments: { icon: CreditCard, tint: "bg-[#FEF4E6] text-[#B45309]" },
  customers: { icon: UserRound, tint: "bg-[#EEF2F6] text-[#475569]" },
};

function groupOf(action = "") {
  if (action.startsWith("ADMIN_")) return "admins";
  if (action.startsWith("HERO_")) return "banners";
  if (action.startsWith("PAYMENT_")) return "payments";
  if (action.startsWith("USER_") || action.startsWith("FAVOURITE_")) return "customers";
  return "events";
}

function isFailure(log) {
  return /fail/i.test(log.action || "") || /fail/i.test(log.description || "");
}

const q = (name) => (name ? `“${name}”` : null);

/** What happened, as a short phrase that follows the person's name. */
function whatHappened(log) {
  const t = log.target_name;
  const desc = log.description || "";
  const fromDesc = (prefix) => (desc.startsWith(prefix) ? desc.slice(prefix.length).trim() : null);
  const event = q(t) || "an event";

  switch (log.action.replace(/_FAILED$/, "")) {
    case "ADMIN_LOGIN": return "signed in to the admin";
    case "ADMIN_PASSWORD_CHANGED": return "changed their password";
    case "ADMIN_PASSWORD_RESET": return t && t !== log.actor?.name
      ? `reset the password of ${t} with a recovery code`
      : "reset their password with a recovery code (Forgot password)";
    case "ADMIN_CREATED": return `added a new admin: ${t || fromDesc("Added admin") || "—"}`;
    case "ADMIN_UPDATED": return `changed access for ${t || fromDesc("Changed access for") || "an admin"}`;
    case "ADMIN_PASSWORD_SET": return `set a new password for ${t || fromDesc("Set a new password for") || "an admin"}`;
    case "ADMIN_DELETED": return `removed the admin ${fromDesc("Removed admin") || t || ""}`.trim();

    case "EVENT_CREATED": return `created ${t ? `the event ${q(t)}` : "an event"}`;
    case "EVENT_UPDATED": return `edited ${t ? `the event ${q(t)}` : "an event"}`;
    case "EVENT_DELETED": return `deleted an event${t ? ` (${t})` : ""}`;
    case "EVENT_SCHEDULE_CREATED": return `added dates & prices for ${event}`;
    case "EVENT_SCHEDULE_UPDATED": return `changed dates & prices for ${event}`;
    case "EVENT_SCHEDULE_DELETED": return `removed dates & prices${t ? ` for ${q(t)}` : ""}`;
    case "TRIP_CANCELLED":
    case "TRIP_HAPPENED":
    case "TAB_CREATED":
    case "TAB_UPDATED":
    case "TAB_DELETED":
    case "TABS_REORDERED":
    case "TRIP_CANCEL_SETTLED": return desc.charAt(0).toLowerCase() + desc.slice(1);
    case "TRIP_SHEET_UPDATED": return `updated the trip details (coordinator, vehicle, pickups) for ${event}`;
    case "BEST_OF_THE_YEAR_CREATED": return `added ${event} to Best of the Year`;
    case "BEST_OF_THE_YEAR_DELETED": return `removed ${event} from Best of the Year`;
    case "UPCOMING_EVENT_CREATED": return `added ${event} to Upcoming Events`;
    case "UPCOMING_EVENT_DELETED": return `removed ${event} from Upcoming Events`;

    case "HERO_CREATED": return `added the home banner ${q(t) || ""}`.trim();
    case "HERO_UPDATED": return `edited the home banner ${q(t) || ""}`.trim();
    case "HERO_DELETED": return "removed a home banner";

    case "PAYMENT_ORDER_CREATED": return "started a payment for a booking";
    case "PAYMENT_VERIFIED": return "completed a payment";

    case "USER_SIGNUP": return "signed up on the website";
    case "USER_LOGIN": return "signed in on the website";
    case "USER_PROFILE_UPDATED": return "updated their profile";
    case "FAVOURITE_ADDED": return `saved ${event} to favourites`;
    case "FAVOURITE_REMOVED": return `removed ${event} from favourites`;
    default: return desc || log.action.toLowerCase().replaceAll("_", " ");
  }
}

/** Extra lines worth showing, e.g. which areas an admin was given. */
function extraLines(log) {
  const x = log.extra_data || {};
  const lines = [];
  const areaNames = (keys) => describePermissions(keys) || "nothing (Settings only)";
  if (Array.isArray(x.permissions)) lines.push(`Can use: ${areaNames(x.permissions)}`);
  if (x.is_active === false) lines.push("Account turned off");
  if (x.is_active === true) lines.push("Account turned on");
  if (x.name) lines.push(`Name: ${x.name}`);
  return lines;
}

function actorLabel(log) {
  if (log.actor) return log.actor.name;
  return groupOf(log.action) === "admins" ? "An admin" : "A customer";
}

function dayKey(value) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toDateString();
}

function dayHeading(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "Unknown date";
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function timeOf(value) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

function Field({ label, children }) {
  return <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-[#5B6475]"><span>{label}</span>{children}</label>;
}

function LogRow({ log }) {
  const [open, setOpen] = useState(false);
  const failed = isFailure(log);
  const { icon: Icon, tint } = KIND_STYLE[groupOf(log.action)];
  const extras = extraLines(log);

  return (
    <li className="px-4 py-3.5 sm:px-5">
      <div className="flex items-start gap-3">
        <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${failed ? "bg-[#FDECEA] text-[#B42318]" : tint}`}>
          {failed ? <AlertTriangle size={17} aria-hidden="true" /> : <Icon size={17} aria-hidden="true" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-6 text-[#0F172A]">
            <span className="font-semibold">{actorLabel(log)}</span>{" "}
            {failed ? <>tried to {whatHappened(log).replace(/^(\w+)/, (w) => ({ created: "create", edited: "edit", deleted: "delete", added: "add", removed: "remove", changed: "change", started: "start", completed: "complete", saved: "save" }[w] || w))}, <span className="font-medium text-[#B42318]">but it failed</span></> : whatHappened(log)}
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5B6475]">
            <span>{timeOf(log.created_at)}</span>
            {log.actor && <><span aria-hidden="true">·</span><span>{log.actor.kind === "admin" ? "Admin" : "Customer"}{log.actor.kind === "customer" && log.actor.phone ? ` · ${log.actor.phone}` : log.actor.email && log.actor.email !== log.actor.name ? ` · ${log.actor.email}` : ""}</span></>}
            {extras.map((line) => <span key={line} className="rounded-full bg-[#F3F6FB] px-2 py-0.5 text-[#334155]">{line}</span>)}
          </div>
          {open && (
            <dl className="mt-2 grid grid-cols-[auto,1fr] gap-x-3 gap-y-1 rounded-xl bg-[#F8FAFD] p-3 text-xs text-[#5B6475]">
              <dt>Recorded as</dt><dd className="break-all font-mono text-[#334155]">{log.action}</dd>
              {log.description && <><dt>Note</dt><dd className="text-[#334155]">{log.description}</dd></>}
              {log.entity_id && <><dt className="first-letter:uppercase">{(log.entity || "Item").toLowerCase().replaceAll("_", " ")} ID</dt><dd className="break-all font-mono">{log.entity_id}</dd></>}
              <dt>Person ID</dt><dd className="break-all font-mono">{log.user_id}</dd>
              {log.extra_data?.ip && <><dt>IP address</dt><dd className="font-mono">{log.extra_data.ip}</dd></>}
            </dl>
          )}
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="shrink-0 rounded-lg p-1.5 text-[#5B6475] hover:bg-[#F3F6FB] hover:text-[#0F172A]"
          aria-expanded={open}
          aria-label={open ? "Hide details" : "Show details"}
        >
          <ChevronDown size={16} className={`transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </div>
    </li>
  );
}

export default function LogsPage() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [group, setGroup] = useState("");
  const [failedOnly, setFailedOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(0);

  const loadLogs = useCallback(async (nextPage) => {
    setLoading(true);
    setError("");
    try {
      const params = { page: nextPage, limit: PAGE_SIZE };
      if (startDate) params.start_date = startDate;
      if (endDate) params.end_date = endDate;
      if (group) params.group = group;
      if (failedOnly) params.failed_only = true;
      if (search.trim()) params.search = search.trim();
      const { data } = await API.get("/logs/admin", { params });
      setLogs(data.items || []);
      setTotal(data.total || 0);
      setPages(data.pages || 0);
      setPage(data.page || nextPage);
    } catch (requestError) {
      setError(requestError.response?.data?.detail || "Couldn't load the activity. Please try again.");
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, group, failedOnly, search]);

  useEffect(() => {
    const timer = setTimeout(() => loadLogs(1), search ? 350 : 0);
    return () => clearTimeout(timer);
  }, [loadLogs, search]);

  const filtered = startDate || endDate || group || failedOnly || search;
  const resetFilters = () => { setStartDate(""); setEndDate(""); setGroup(""); setFailedOnly(false); setSearch(""); };

  // Split the page into days.
  const days = [];
  for (const log of logs) {
    const key = dayKey(log.created_at);
    if (!days.length || days[days.length - 1].key !== key) days.push({ key, heading: dayHeading(log.created_at), items: [] });
    days[days.length - 1].items.push(log);
  }

  return (
    <div className="min-h-screen bg-[#F3F6FB] text-[#1E293B]">
      <Navbar />
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#1E4FB4]">Activity</p>
            <h1 className="mt-1 text-3xl font-serif text-[#0F172A]">Logs</h1>
            <p className="mt-1 text-sm text-[#5B6475]">Who did what, newest first. Open a line for the technical details.</p>
          </div>
          <button type="button" onClick={() => loadLogs(page)} disabled={loading} className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E3E8F0] bg-white px-4 py-2.5 text-sm font-medium disabled:opacity-60">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />Refresh
          </button>
        </div>

        <section className="mb-5 space-y-4 rounded-2xl border border-[#E3E8F0] bg-white p-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
            {GROUPS.map((g) => (
              <button
                key={g.key || "all"}
                type="button"
                onClick={() => setGroup(g.key)}
                aria-pressed={group === g.key}
                className={`rounded-full border px-3.5 py-1.5 text-sm transition-colors ${group === g.key ? "border-[#0F3D91] bg-[#0F3D91] text-white" : "border-[#E3E8F0] text-[#334155] hover:bg-[#F3F6FB]"}`}
              >
                {g.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setFailedOnly((v) => !v)}
              aria-pressed={failedOnly}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition-colors ${failedOnly ? "border-[#B42318] bg-[#B42318] text-white" : "border-[#E3E8F0] text-[#B42318] hover:bg-[#FDECEA]"}`}
            >
              <AlertTriangle size={14} />Only problems
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="From"><div className="relative"><CalendarDays size={15} className="pointer-events-none absolute left-3 top-3 text-[#5B6475]" /><input type="date" value={startDate} max={endDate || undefined} onChange={(e) => setStartDate(e.target.value)} className={inputClass + " pl-9"} /></div></Field>
            <Field label="To"><div className="relative"><CalendarDays size={15} className="pointer-events-none absolute left-3 top-3 text-[#5B6475]" /><input type="date" value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} className={inputClass + " pl-9"} /></div></Field>
            <div className="col-span-2 sm:col-span-1"><Field label="Search"><div className="relative"><Search size={15} className="pointer-events-none absolute left-3 top-3 text-[#5B6475]" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Email, event, word…" className={inputClass + " pl-9"} /></div></Field></div>
          </div>
          {filtered && <button type="button" onClick={resetFilters} className="text-sm font-medium text-[#1E4FB4] hover:underline">Clear filters</button>}
        </section>

        {error && <div role="alert" className="mb-4 rounded-xl border border-[#C2362F]/20 bg-[#C2362F]/[0.06] px-4 py-3 text-sm text-[#C2362F]">{error}</div>}

        <p className="mb-3 text-xs text-[#5B6475]">{loading ? "Loading…" : `${total.toLocaleString("en-IN")} ${total === 1 ? "entry" : "entries"}`}</p>

        {!loading && logs.length === 0 && !error && (
          <div className="rounded-2xl border border-[#E3E8F0] bg-white px-5 py-12 text-center text-sm text-[#5B6475]">Nothing here{filtered ? " for these filters" : " yet"}.</div>
        )}

        <div className={`space-y-5 transition-opacity ${loading ? "opacity-50" : ""}`}>
          {days.map((day) => (
            <section key={day.key}>
              <h2 className="mb-2 px-1 text-sm font-semibold text-[#0F172A]">{day.heading}</h2>
              <ul className="divide-y divide-[#EBEFF5] overflow-hidden rounded-2xl border border-[#E3E8F0] bg-white">
                {day.items.map((log) => <LogRow key={log.id} log={log} />)}
              </ul>
            </section>
          ))}
        </div>

        {pages > 1 && (
          <div className="mt-5 flex items-center justify-between gap-3">
            <p className="text-xs text-[#5B6475]">Page {page} of {pages}</p>
            <div className="flex gap-2">
              <button type="button" disabled={loading || page <= 1} onClick={() => loadLogs(page - 1)} className="inline-flex items-center gap-1 rounded-xl border border-[#E3E8F0] bg-white px-3 py-2 text-sm disabled:opacity-40"><ChevronLeft size={15} />Newer</button>
              <button type="button" disabled={loading || page >= pages} onClick={() => loadLogs(page + 1)} className="inline-flex items-center gap-1 rounded-xl border border-[#E3E8F0] bg-white px-3 py-2 text-sm disabled:opacity-40">Older<ChevronRight size={15} /></button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
