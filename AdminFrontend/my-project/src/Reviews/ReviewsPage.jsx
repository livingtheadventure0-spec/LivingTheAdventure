import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Check, EyeOff, MessageSquareReply, Phone, Star } from "lucide-react";
import API from "../api";
import { errorText } from "../components/adminUi";
import { Button, Loading, Nothing, Page, Problem, SearchBox, Tabs, Tag } from "../components/page";
import useLoad from "../hooks/useLoad";
import useOpened from "../hooks/useOpened";
import ReviewEmails from "./ReviewEmailsPanel";

/**
 * Reviews customers write for trips they went on (website Profile → "Rate this trip").
 * New and edited reviews wait here; only approved ones show on the trip page.
 * The last tab is the email that asks for reviews. Backend: Backend/reviews/api.py
 */

const WEBSITE = "https://www.livingtheadventure.in";
const STATUSES = {
  PENDING: ["Waiting", "amber", "Nothing waiting", "New reviews show here first. You choose which ones go on the website."],
  APPROVED: ["On website", "green", "No reviews on the website yet", "Reviews you put on the website show on their trip page."],
  HIDDEN: ["Hidden", "grey", "No hidden reviews", "Reviews you hide are kept here."],
};

// An unexpected answer must not blank the page.
const loadReviews = () => API.get("/reviews/admin").then(({ data: d }) => ({ reviews: Array.isArray(d?.reviews) ? d.reviews : [], counts: d?.counts || {}, average: d?.average ?? null }));

function when(value) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function Stars({ value }) {
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={16} aria-hidden="true" fill={n <= value ? "#F5B301" : "none"} color={n <= value ? "#F5B301" : "var(--bk-border)"} />)}
    </span>
  );
}

export default function ReviewsPage() {
  const { data, loading, error, reload, setData } = useLoad(loadReviews, "Couldn't load reviews.");
  // Opened from the Dashboard with ?review=<id>: bring that one into view.
  const [searchParams] = useSearchParams();
  const openId = searchParams.get("review");
  const [tab, setTab] = useState("PENDING");
  const [search, setSearch] = useState("");
  const [turn, setTurn] = useState(0); // Refresh also loads the emails tab again

  const replace = (updated) => setData((d) => {
    const old = d.reviews.find((r) => r.id === updated.id);
    const counts = { ...d.counts };
    if (old && old.status !== updated.status) {
      counts[old.status] = (counts[old.status] || 1) - 1;
      counts[updated.status] = (counts[updated.status] || 0) + 1;
    }
    return { ...d, counts, reviews: d.reviews.map((r) => (r.id === updated.id ? updated : r)) };
  });

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.reviews || []).filter((r) => r.status === tab && (!q || [r.full_name, r.name, r.phone, r.event_title, r.text].some((v) => String(v || "").toLowerCase().includes(q))));
  }, [data, tab, search]);

  return (
    <Page narrow title="Reviews" onRefresh={() => { reload(); setTurn((n) => n + 1); }} loading={loading}
      text={<>What travellers wrote after their trip. Only the ones you choose show on the website.{data?.average ? <> Average there: <strong className="font-semibold text-[#0F172A]">{data.average} out of 5</strong>.</> : null}</>}>
      <Problem>{error}</Problem>
      <Tabs className="mb-4" value={tab} onChange={setTab}
        items={[...Object.entries(STATUSES).map(([id, [label]]) => ({ id, label, count: data ? data.counts[id] || 0 : null })), { id: "EMAILS", label: "Ask for reviews" }]} />

      {tab === "EMAILS" ? <ReviewEmails key={turn} /> : (
        <>
          {data?.reviews.length > 0 && <SearchBox className="mb-5" label="Search reviews" value={search} onChange={setSearch} placeholder="Search name, phone, trip or words" />}
          {!data ? loading && <Loading rows={3} /> : shown.length === 0
            ? <Nothing title={search ? "No review matches your search" : STATUSES[tab][2]}>{search ? "" : STATUSES[tab][3]}</Nothing>
            : <div className="space-y-4">{shown.map((r) => <ReviewCard key={r.id} review={r} onChanged={replace} highlight={String(r.id) === openId} />)}</div>}
        </>
      )}
    </Page>
  );
}

function ReviewCard({ review: r, onChanged, highlight }) {
  const card = useOpened(highlight);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [replying, setReplying] = useState(false);
  const [reply, setReply] = useState("");
  const [label, tone] = STATUSES[r.status] || STATUSES.PENDING;
  const name = r.full_name || r.name;

  const send = async (body) => {
    setBusy(true);
    setError("");
    try {
      const { data } = await API.patch(`/reviews/admin/${r.id}`, body);
      onChanged(data);
      setReplying(false);
    } catch (err) {
      setError(errorText(err, "Couldn't save."));
    }
    setBusy(false);
  };

  return (
    <article ref={card} className={`rounded-2xl border bg-white p-4 sm:p-5 ${highlight ? "border-[#1E4FB4]" : "border-[#E3E8F0]"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5"><Stars value={r.rating} /><Tag tone={tone}>{label}</Tag></div>
          <h2 className="mt-2 break-words text-base font-semibold text-[#0F172A]">
            {r.event_page_id ? <a href={`${WEBSITE}/eventDetails/${r.event_page_id}#reviews`} target="_blank" rel="noreferrer" className="hover:underline">{r.event_title}</a> : r.event_title}
          </h2>
          <p className="mt-0.5 text-sm text-[#5B6475]">
            <Link to={`/admin/users/${r.user_id}`} className="font-medium text-[#1E4FB4] hover:underline">{name}</Link>
            {r.name !== name && ` (shown as ${r.name})`} · trip on {when(r.trip_start)} · written {when(r.updated_at || r.created_at)}
          </p>
        </div>
        {r.phone && <Button icon={Phone} href={`tel:${r.phone}`} aria-label={`Call ${name}`}>Call</Button>}
      </div>

      {r.text
        ? <p className="mt-3 whitespace-pre-line break-words text-sm leading-relaxed text-[#0F172A]">{r.text}</p>
        : <p className="mt-3 text-sm text-[#5B6475]">Stars only, no words.</p>}

      {r.photos?.length > 0 && (
        <div className="mt-3 flex gap-2 overflow-x-auto">
          {r.photos.map((p, i) => (
            <a key={p.url} href={p.url} target="_blank" rel="noreferrer" aria-label={`Open photo ${i + 1}`} className="h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-[#EEF2F6]">
              <img src={p.webp || p.url} alt="" loading="lazy" className="h-full w-full object-cover" />
            </a>
          ))}
        </div>
      )}

      {replying ? (
        <div className="mt-4">
          <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={3} maxLength={2000} autoFocus aria-label="Your reply"
            placeholder="e.g. Thank you, Priya! So glad you loved the sunrise. See you on the next trek."
            className="w-full resize-y rounded-xl border border-[#E3E8F0] bg-white px-3.5 py-2.5 text-base text-[#0F172A] outline-none placeholder:text-[#5B6475] focus:border-[#1E4FB4] sm:text-sm" />
          <p className="mt-1 text-sm text-[#5B6475]">Shows under the review on the website. Leave it empty to remove the reply.</p>
          <div className="mt-2 flex justify-end gap-2">
            <Button onClick={() => setReplying(false)}>Cancel</Button>
            <Button kind="primary" disabled={busy} onClick={() => send({ reply })}>{busy ? "Saving…" : "Save reply"}</Button>
          </div>
        </div>
      ) : (
        <>
          {r.reply && (
            <div className="mt-3 rounded-xl bg-[#F8FAFD] px-4 py-3 text-sm leading-relaxed">
              <p className="text-[#5B6475]">Your reply{r.replied_by ? `, by ${r.replied_by}` : ""}</p>
              <p className="whitespace-pre-line break-words text-[#0F172A]">{r.reply}</p>
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {r.status !== "APPROVED" && <Button kind="primary" icon={Check} disabled={busy} onClick={() => send({ status: "APPROVED" })}>Put on website</Button>}
            <Button icon={MessageSquareReply} onClick={() => { setReply(r.reply || ""); setReplying(true); }}>{r.reply ? "Edit reply" : "Reply"}</Button>
            {r.status !== "HIDDEN" && <Button icon={EyeOff} disabled={busy} onClick={() => send({ status: "HIDDEN" })}>Hide</Button>}
          </div>
        </>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-[#B42318]">{error}</p>}
    </article>
  );
}
