import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertTriangle, ChevronDown, ChevronLeft, ChevronRight, CreditCard, Mail, MapPinned, PanelsTopLeft, ShieldCheck, Store, UserRound,
} from "lucide-react";
import API from "../api";
import useLoad from "../hooks/useLoad";
import { Button, Loading, Nothing, Page, Problem, SearchBox, Tabs } from "../components/page";
import { groupOf, isFailure, triedTo, whatHappened, extraLines } from "./logWords";

/**
 * Logs: who did what, in plain sentences.
 * Backend: GET /logs/admin (adds actor and target_name to each entry, and the list of admins).
 * Address: ?q= search, ?who= an admin's id or "customers", ?group=.
 */

const GROUPS = [
  { id: "", label: "Everything" },
  { id: "events", label: "Events and dates" },
  { id: "website", label: "Website" },
  { id: "partners", label: "Vendors and partners" },
  { id: "payments", label: "Payments" },
  { id: "mailbox", label: "Mailbox" },
  { id: "customers", label: "Customers" },
  { id: "admins", label: "Admin team" },
];

const ICONS = { admins: ShieldCheck, events: MapPinned, website: PanelsTopLeft, partners: Store, mailbox: Mail, payments: CreditCard, customers: UserRound };

const INDIA = "Asia/Kolkata";
const isoDay = (d) => d.toLocaleDateString("en-CA", { timeZone: INDIA }); // 2026-12-30
const daysAgo = (n) => isoDay(new Date(Date.now() - n * 86400000));

const PERIODS = [
  { id: "", label: "Any day" },
  { id: "today", label: "Today", from: 0 },
  { id: "7", label: "Last 7 days", from: 6 },
  { id: "30", label: "Last 30 days", from: 29 },
  { id: "pick", label: "Choose dates" },
];

const SELECT = "h-11 min-w-0 flex-1 rounded-xl border border-[#E3E8F0] bg-white px-3 text-base text-[#0F172A] outline-none focus:border-[#1E4FB4] sm:flex-none sm:text-sm";

function dayHeading(value) {
  const day = isoDay(new Date(value));
  if (day === daysAgo(0)) return "Today";
  if (day === daysAgo(1)) return "Yesterday";
  return new Date(value).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: INDIA });
}
const timeOf = (value) => new Date(value).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: INDIA });

function actorLabel(log) {
  if (log.actor) return log.actor.name;
  return ["customers", "payments"].includes(groupOf(log.action)) ? "A customer" : "A removed admin";
}

function contactOf({ actor }) {
  if (!actor) return "";
  const contact = actor.kind === "customer" ? actor.phone || actor.email : actor.email;
  return [actor.kind === "admin" ? "Admin" : "Customer", contact !== actor.name && contact].filter(Boolean).join(" · ");
}

function LogRow({ log }) {
  const [open, setOpen] = useState(false);
  const failed = isFailure(log);
  const Icon = failed ? AlertTriangle : ICONS[groupOf(log.action)];
  const facts = [
    ["Saved as", log.action],
    ["Note", log.description],
    ["Item", log.entity_id && `${(log.entity || "").toLowerCase().replaceAll("_", " ")} ${log.entity_id}`],
    ["Person", log.user_id],
    ["IP address", log.extra_data?.ip],
  ].filter(([, value]) => value);

  return (
    <li>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-start gap-3 px-4 py-3.5 text-left hover:bg-[#F8FAFD] sm:px-5">
        <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${failed ? "bg-[#FDECEA] text-[#B42318]" : "bg-[#EEF2F6] text-[#5B6475]"}`}>
          <Icon size={17} aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block break-words text-sm leading-6 text-[#334155]">
            <span className="font-semibold text-[#0F172A]">{actorLabel(log)}</span>{" "}
            {failed ? <>tried to {triedTo(log)}, <span className="font-medium text-[#B42318]">but it failed</span></> : whatHappened(log)}
          </span>
          <span className="mt-0.5 block break-words text-xs text-[#5B6475]">{[timeOf(log.created_at), contactOf(log)].filter(Boolean).join(" · ")}</span>
          {extraLines(log).map((line) => <span key={line} className="mt-1 block text-xs text-[#334155]">{line}</span>)}
        </span>
        <ChevronDown size={16} aria-hidden="true" className={`mt-2 shrink-0 text-[#5B6475] transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <dl className="mx-4 mb-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-xl bg-[#F8FAFD] p-4 text-xs sm:ml-[68px] sm:mr-5">
          {facts.map(([label, value]) => (
            <div key={label} className="contents"><dt className="text-[#5B6475]">{label}</dt><dd className="[overflow-wrap:anywhere] text-[#334155]">{value}</dd></div>
          ))}
        </dl>
      )}
    </li>
  );
}

export default function LogsPage() {
  const [address] = useSearchParams();
  const start = { group: address.get("group") || "", who: address.get("who") || "", problems: false, period: "", from: "", to: "", q: address.get("q") || "", page: 1 };
  const [view, setView] = useState(start);
  const [typed, setTyped] = useState(start.q);
  // A changed filter always starts again from the newest entries.
  const change = (part) => setView((v) => ({ ...v, page: 1, ...part }));

  useEffect(() => {
    const timer = setTimeout(() => setView((v) => (v.q === typed.trim() ? v : { ...v, q: typed.trim(), page: 1 })), 350);
    return () => clearTimeout(timer);
  }, [typed]);

  const load = useCallback(async () => {
    const back = PERIODS.find((p) => p.id === view.period)?.from;
    const params = {
      page: view.page,
      start_date: view.period === "pick" ? view.from : back != null ? daysAgo(back) : "",
      end_date: view.period === "pick" ? view.to : "",
      group: view.group, who: view.who, search: view.q, failed_only: view.problems || "",
    };
    const { data } = await API.get("/logs/admin", { params: Object.fromEntries(Object.entries(params).filter(([, v]) => v)) });
    return data;
  }, [view]);
  const { data, loading, error, reload } = useLoad(load, "Couldn't load the logs. Please try again.");

  const filtered = view.group || view.who || view.problems || view.period || view.q;
  const clear = () => { setTyped(""); setView({ group: "", who: "", problems: false, period: "", from: "", to: "", q: "", page: 1 }); };
  const logs = data?.items || [];
  const days = [];
  for (const log of logs) {
    const heading = dayHeading(log.created_at);
    if (days.at(-1)?.heading !== heading) days.push({ heading, items: [] });
    days.at(-1).items.push(log);
  }

  return (
    <Page narrow title="Logs" text="Who did what, newest first. Open a line to see more." onRefresh={reload} loading={loading}>
      <Tabs items={GROUPS} value={view.group} onChange={(group) => change({ group })} className="mb-3" />
      <div className="mb-3 flex flex-col gap-3 sm:flex-row">
        <SearchBox value={typed} onChange={setTyped} placeholder="Search a person, event or word" label="Search logs" className="flex-1" />
        <div className="flex gap-3">
          <select aria-label="Who" value={view.who} onChange={(e) => change({ who: e.target.value })} className={`${SELECT} sm:max-w-44`}>
            <option value="">Everyone</option>
            {(data?.people || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            <option value="customers">Customers</option>
          </select>
          <select aria-label="When" value={view.period} onChange={(e) => change({ period: e.target.value })} className={SELECT}>
            {PERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </div>
      </div>
      {view.period === "pick" && (
        <div className="mb-3 grid grid-cols-2 gap-3 sm:flex">
          <label className="text-xs text-[#5B6475]"><span className="mb-1 block">From</span><input type="date" value={view.from} max={view.to || undefined} onChange={(e) => change({ from: e.target.value })} className={`${SELECT} w-full`} /></label>
          <label className="text-xs text-[#5B6475]"><span className="mb-1 block">To</span><input type="date" value={view.to} min={view.from || undefined} onChange={(e) => change({ to: e.target.value })} className={`${SELECT} w-full`} /></label>
        </div>
      )}
      <div className="mb-5 flex min-h-10 flex-wrap items-center gap-x-5 gap-y-1 text-sm">
        <label className="flex cursor-pointer items-center gap-2 text-[#334155]">
          <input type="checkbox" checked={view.problems} onChange={(e) => change({ problems: e.target.checked })} className="h-4 w-4 accent-[#1E4FB4]" />Only things that failed
        </label>
        {data && <span role="status" className="text-[#5B6475]">{data.total.toLocaleString("en-IN")} {data.total === 1 ? "entry" : "entries"}</span>}
        {filtered && <button type="button" onClick={clear} className="font-medium text-[#1E4FB4] hover:underline">Clear filters</button>}
      </div>

      <Problem>{error}</Problem>
      {!data && loading && <Loading rows={5} />}
      {data && !logs.length && !loading && (
        <Nothing title={filtered ? "Nothing matches" : "Nothing yet"}>{filtered ? "Try another word, or clear the filters." : "What the team does in the admin shows up here."}</Nothing>
      )}
      <div className={`space-y-6 transition-opacity ${loading ? "opacity-50" : ""}`}>
        {days.map((day) => (
          <section key={day.heading}>
            <h2 className="mb-2 text-sm font-semibold text-[#0F172A]">{day.heading}</h2>
            <ul className="divide-y divide-[#EBEFF5] overflow-hidden rounded-2xl border border-[#E3E8F0] bg-white">
              {day.items.map((log) => <LogRow key={log.id} log={log} />)}
            </ul>
          </section>
        ))}
      </div>

      {data?.pages > 1 && (
        <div className="mt-5 flex items-center justify-between gap-3">
          <p className="text-sm text-[#5B6475]">Page {data.page} of {data.pages}</p>
          <div className="flex gap-2">
            <Button icon={ChevronLeft} disabled={loading || view.page <= 1} onClick={() => setView((v) => ({ ...v, page: v.page - 1 }))}>Newer</Button>
            <Button disabled={loading || view.page >= data.pages} onClick={() => setView((v) => ({ ...v, page: v.page + 1 }))}>Older<ChevronRight size={16} aria-hidden="true" /></Button>
          </div>
        </div>
      )}
    </Page>
  );
}
