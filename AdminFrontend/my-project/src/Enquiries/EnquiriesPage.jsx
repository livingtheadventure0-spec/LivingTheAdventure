import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Check, ExternalLink, Mail, MessageCircle, Phone, StickyNote } from "lucide-react";
import API from "../api";
import { ago } from "../Dashboard/numbers";
import { errorText } from "../components/adminUi";
import { whatsappLink } from "../components/contact";
import { Button, Loading, Nothing, Page, Problem, SearchBox, Tabs, Tag } from "../components/page";
import useLoad from "../hooks/useLoad";
import useOpened from "../hooks/useOpened";

/**
 * Enquiries inbox: "Interested" clicks on launched trips, Contact us messages
 * and Development enquiries (school camps, adventure parks…) from the website.
 * Move each one from New to Contacted, then Booked or Closed. A green tag
 * appears by itself when the person later pays for a trip.
 */

const WEBSITE = "https://www.livingtheadventure.in";
const STATUSES = [["NEW", "New", "amber"], ["CONTACTED", "Contacted", "blue"], ["BOOKED", "Booked", "green"], ["CLOSED", "Closed", "grey"]];
const KINDS = { INTEREST: "Interested in a trip", SERVICE: "Development", CONTACT: "Contact form" };
const EMPTY = {
  NEW: ["No new enquiries", "You're all caught up. New ones show here and are emailed to you too."],
  CONTACTED: ["Nobody in Contacted", "Move an enquiry here after your first call or message."],
  BOOKED: ["Nobody in Booked", "Move an enquiry here when the person books."],
  CLOSED: ["Nothing closed", "Close an enquiry when there is nothing more to do."],
  ALL: ["No enquiries yet", "Messages from the website will show here."],
};
const STEP = 30;

const loadEnquiries = () => API.get("/enquiries").then(({ data }) => ({ items: data.enquiries || [], counts: data.counts || {} }));

function firstMessage(e) {
  const name = (e.name || "").split(" ")[0];
  const hi = `Hi${name ? ` ${name}` : ""}, this is Living The Adventure.`;
  if (e.kind === "INTEREST") {
    const link = e.event_page_id ? `${WEBSITE}/eventDetails/${e.event_page_id}` : WEBSITE;
    return `${hi}\n\nThanks for your interest in ${e.event_title || "our trip"}. Happy to answer any questions. You can book here: ${link}`;
  }
  if (e.kind === "SERVICE") return `${hi}\n\nThanks for your enquiry about ${e.details?.service_slug ? e.subject : "our camps and adventure parks"}. When is a good time to call you?`;
  return `${hi}\n\nThanks for your message${e.subject ? ` about "${e.subject}"` : ""}.`;
}

export default function EnquiriesPage() {
  const { data, loading, error, reload, setData } = useLoad(loadEnquiries, "Couldn't load enquiries.");
  // Opened from the admin search with ?q=...: show all tabs with that search.
  const [searchParams] = useSearchParams();
  const urlQ = searchParams.get("q") || "";
  // Opened from the Dashboard with ?enquiry=<id>: bring that one into view.
  const openId = searchParams.get("enquiry") || "";
  const from = `${urlQ}|${openId}`;
  const start = () => ({ from, tab: urlQ || openId ? "ALL" : "NEW", search: urlQ, kind: "ALL", max: openId ? Infinity : STEP });
  const [saved, setView] = useState(start);
  const view = saved.from === from ? saved : start();
  const change = (part) => setView({ ...view, max: STEP, ...part });

  const items = useMemo(() => data?.items || [], [data]);
  const counts = data?.counts || {};
  const { tab, search, kind, max } = view;

  const replace = (updated) => setData((d) => {
    const before = d.items.find((e) => e.id === updated.id);
    const next = { ...d.counts };
    if (before && before.status !== updated.status) {
      next[before.status] = Math.max(0, (next[before.status] || 0) - 1);
      next[updated.status] = (next[updated.status] || 0) + 1;
    }
    return { counts: next, items: d.items.map((e) => (e.id === updated.id ? { ...e, ...updated } : e)) };
  });

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((e) => (tab === "ALL" || e.status === tab) && (kind === "ALL" || e.kind === kind)
      && (!q || [e.name, e.phone, e.email, e.subject, e.message, e.event_title, e.admin_note, e.details?.organisation, e.details?.city, ...(e.details?.attractions || [])].some((v) => String(v || "").toLowerCase().includes(q))));
  }, [items, tab, search, kind]);

  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const filtered = search.trim() || kind !== "ALL";

  return (
    <Page narrow title="Enquiries" text="People who tapped “Interested”, wrote on Contact us, or asked about camps and adventure parks." onRefresh={reload} loading={loading}>
      <Problem>{error}</Problem>
      <Tabs className="mb-3" value={tab} onChange={(id) => change({ tab: id })}
        items={[...STATUSES.map(([id, label]) => ({ id, label, count: data ? counts[id] || 0 : null })), { id: "ALL", label: "All", count: data ? total : null }]} />
      <div className="mb-5 flex flex-col gap-2 sm:flex-row">
        <SearchBox className="flex-1" label="Search enquiries" value={search} onChange={(q) => change({ search: q })} placeholder="Search name, phone or trip" />
        <select aria-label="Kind of enquiry" value={kind} onChange={(e) => change({ kind: e.target.value })} className="h-11 rounded-xl border border-[#E3E8F0] bg-white px-3 text-base text-[#0F172A] sm:text-sm">
          <option value="ALL">Every kind</option>
          {Object.entries(KINDS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </div>

      {!data ? loading && <Loading /> : shown.length === 0 ? (
        filtered
          ? <Nothing title="Nothing matches" action={<Button onClick={() => change({ search: "", kind: "ALL" })}>Clear search</Button>}>Try another name or phone number.</Nothing>
          : <Nothing title={EMPTY[tab][0]}>{EMPTY[tab][1]}</Nothing>
      ) : (
        <div className="space-y-4">
          {shown.slice(0, max).map((e) => <EnquiryCard key={e.id} enquiry={e} onUpdated={replace} highlight={String(e.id) === openId} />)}
          {shown.length > max && <div className="flex justify-center"><Button onClick={() => change({ max: max + STEP })}>Show more ({shown.length - max} left)</Button></div>}
        </div>
      )}
    </Page>
  );
}

function EnquiryCard({ enquiry: e, onUpdated, highlight }) {
  const card = useOpened(highlight);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [, label, tone] = STATUSES.find(([id]) => id === e.status) || ["", e.status, "grey"];

  const save = async (changes) => {
    setBusy(true);
    setError("");
    try {
      const { data } = await API.patch(`/enquiries/${e.id}`, changes);
      onUpdated(data);
      setNoteOpen(false);
    } catch (err) {
      setError(errorText(err, "Couldn't save."));
    }
    setBusy(false);
  };

  return (
    <article ref={card} className={`rounded-2xl border bg-white p-4 sm:p-5 ${highlight ? "border-[#1E4FB4]" : "border-[#E3E8F0]"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <h2 className="min-w-0 break-words text-base font-semibold text-[#0F172A]">{e.name || "No name given"}</h2>
            <Tag tone={tone}>{label}</Tag>
            {e.booked_trip && <Tag tone="green">Paid for a trip</Tag>}
          </div>
          <p className="mt-0.5 break-words text-sm text-[#5B6475]">{[e.phone, e.email].filter(Boolean).join(" · ") || "No contact details"}</p>
          <p className="mt-0.5 text-sm text-[#5B6475]">{KINDS[e.kind] || KINDS.CONTACT} · {ago(e.created_at)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {e.phone && <Button icon={Phone} href={`tel:${e.phone}`}>Call</Button>}
          {e.phone && <Button kind="whatsapp" icon={MessageCircle} href={whatsappLink(e.phone, firstMessage(e))} target="_blank" rel="noreferrer">WhatsApp</Button>}
          {e.email && <Button icon={Mail} href={`mailto:${e.email}?subject=${encodeURIComponent(e.subject ? `Re: ${e.subject}` : "Living The Adventure")}`}>Email</Button>}
        </div>
      </div>

      {e.kind === "INTEREST" ? (
        <p className="mt-4 text-sm text-[#0F172A]">
          Wants to know about{" "}
          {e.event_page_id
            ? <a href={`${WEBSITE}/eventDetails/${e.event_page_id}`} target="_blank" rel="noreferrer" className="font-semibold hover:underline">{e.event_title || "a trip"} <ExternalLink size={13} aria-hidden="true" className="inline text-[#5B6475]" /></a>
            : <strong className="font-semibold">{e.event_title || "a trip"}</strong>}
        </p>
      ) : (
        <div className="mt-4 rounded-xl bg-[#F8FAFD] px-4 py-3 text-sm leading-relaxed text-[#0F172A]">
          {e.subject && <p className="font-semibold">{e.subject}</p>}
          {e.kind === "SERVICE" && <ServiceDetails details={e.details || {}} />}
          <Message text={e.message || ""} />
        </div>
      )}

      {e.booked_trip && <p className="mt-3 text-sm text-[#15803D]">They paid for {e.booked_trip}.{e.status !== "BOOKED" ? " You can move this to Booked." : ""}</p>}

      {noteOpen ? (
        <div className="mt-4">
          <textarea value={note} onChange={(ev) => setNote(ev.target.value)} rows={2} autoFocus placeholder="e.g. Called, will book for January" aria-label="Note"
            className="w-full resize-y rounded-xl border border-[#E3E8F0] bg-white px-3.5 py-2.5 text-base text-[#0F172A] outline-none placeholder:text-[#5B6475] focus:border-[#1E4FB4] sm:text-sm" />
          <div className="mt-2 flex justify-end gap-2">
            <Button onClick={() => setNoteOpen(false)}>Cancel</Button>
            <Button kind="primary" disabled={busy} onClick={() => save({ admin_note: note })}>Save note</Button>
          </div>
        </div>
      ) : e.admin_note && (
        <p className="mt-3 break-words text-sm text-[#0F172A]"><span className="text-[#5B6475]">Note{e.handled_by ? ` by ${e.handled_by}` : ""}: </span>{e.admin_note}</p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#EBEFF5] pt-4">
        {e.status === "NEW" && <Button kind="primary" icon={Check} disabled={busy} onClick={() => save({ status: "CONTACTED" })}>Mark contacted</Button>}
        {!noteOpen && <Button icon={StickyNote} onClick={() => { setNote(e.admin_note || ""); setNoteOpen(true); }}>{e.admin_note ? "Edit note" : "Add note"}</Button>}
        <label className="flex items-center gap-2 text-sm text-[#5B6475] sm:ml-auto">
          Status
          <select value={e.status} disabled={busy} onChange={(ev) => save({ status: ev.target.value })} className="h-10 rounded-xl border border-[#E3E8F0] bg-white px-3 text-base text-[#0F172A] sm:text-sm">
            {STATUSES.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
          </select>
        </label>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-[#B42318]">{error}</p>}
    </article>
  );
}

function Message({ text }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 220;
  return (
    <>
      <p className={`max-w-[75ch] whitespace-pre-wrap break-words ${long && !open ? "line-clamp-3" : ""}`}>{text}</p>
      {long && <button type="button" onClick={() => setOpen((v) => !v)} className="mt-1 font-medium text-[#1E4FB4] hover:underline">{open ? "Show less" : "Read more"}</button>}
    </>
  );
}

/** What a school, company or landowner filled in on a Development page. */
function ServiceDetails({ details: d }) {
  const rows = [["School or company", d.organisation], ["People", d.people], ["Month", d.month], ["Place", d.city], ["Attractions", (d.attractions || []).join(", ")]].filter(([, value]) => value);
  return rows.length > 0 && (
    <dl className="my-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
      {rows.map(([label, value]) => <div key={label} className="contents"><dt className="text-[#5B6475]">{label}</dt><dd className="break-words">{value}</dd></div>)}
    </dl>
  );
}
