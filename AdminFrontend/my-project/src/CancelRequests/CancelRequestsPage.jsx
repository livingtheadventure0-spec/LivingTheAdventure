import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Ban, Check, MessageCircle, Phone, X } from "lucide-react";
import API from "../api";
import { Dialog } from "../components/AdminDialog";
import { btn, errorText, inputStyle, labelStyle } from "../components/adminUi";
import { whatsappLink } from "../components/contact";
import { Button, Loading, Nothing, Page, Problem, Tabs, Tag } from "../components/page";
import useLoad from "../hooks/useLoad";

/**
 * Cancel requests customers send from their Profile (website → My Profile →
 * Cancel booking). Approve = cancel the booking and refund through Razorpay
 * (the same as "Cancel booking" on the Bookings page). Decline = the booking
 * stays on and the customer gets your note by email.
 * Backend: Backend/cancel_requests/api.py
 */

const C = { muted: "var(--bk-muted)", soft: "var(--bk-soft)", red: "var(--bk-red)", redBg: "var(--bk-red-bg)" };
const TAGS = { PENDING: ["Waiting for you", "amber"], APPROVED: ["Cancelled", "red"], DECLINED: ["Booking kept", "green"] };

const loadRequests = () => API.get("/cancel-requests/admin").then(({ data }) => ({ requests: Array.isArray(data?.requests) ? data.requests : [], counts: data?.counts || {} }));

function money(value) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(Number(value || 0));
}

function day(value, withYear = false) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) });
}

const daysText = (n) => (n == null ? "" : n <= 0 ? "today" : n === 1 ? "1 day" : `${n} days`);
const tripIn = (n) => (n == null ? "No date set" : n < 0 ? "Already gone" : n === 0 ? "Today" : `In ${daysText(n)}`);

export default function CancelRequestsPage() {
  const { data, loading, error, reload } = useLoad(loadRequests, "Couldn't load cancel requests.");
  const requests = data?.requests || [];
  // Opened from the notifications bell with ?request=...: show that one.
  const [searchParams] = useSearchParams();
  const focusId = searchParams.get("request");
  const focused = focusId ? requests.find((r) => String(r.id) === focusId) : null;
  const [picked, setPicked] = useState({ focusId, tab: "" }); // the tab chosen by hand, until another request is opened
  const tab = (picked.focusId === focusId && picked.tab) || (focused && focused.status !== "PENDING" ? "DONE" : "PENDING");
  const [said, setSaid] = useState(null); // what just happened

  const waiting = requests.filter((r) => r.status === "PENDING");
  const shown = tab === "PENDING" ? waiting : requests.filter((r) => r.status !== "PENDING");
  const done = (note) => { setSaid(note); reload(); };

  return (
    <Page narrow title="Cancel requests" text="Customers asking to cancel from their Profile. Cancel and refund them, or keep the booking and tell them why." onRefresh={reload} loading={loading}>
      <Problem>{error}</Problem>
      {said && <p role="status" className={`mb-5 rounded-xl px-4 py-3 text-sm ${said.told ? "bg-[#E9F6EF] text-[#15803D]" : "bg-[#FEF4E6] text-[#B45309]"}`}>{said.text}</p>}
      <Tabs className="mb-4" value={tab} onChange={(id) => setPicked({ focusId, tab: id })}
        items={[{ id: "PENDING", label: "Waiting", count: data?.counts.PENDING ?? null }, { id: "DONE", label: "Answered", count: data?.counts.DONE ?? null }]} />

      {!data ? loading && <Loading rows={3} /> : shown.length === 0 ? (
        <Nothing title={tab === "PENDING" ? "Nobody is waiting" : "No answered requests yet"}>{tab === "PENDING" ? "When a customer asks to cancel, it shows here and you get an email." : ""}</Nothing>
      ) : <div className="space-y-4">{shown.map((r) => <RequestCard key={r.id} r={r} onDone={done} highlight={r === focused} />)}</div>}
      <p className="mt-6 text-sm leading-relaxed text-[#5B6475]">Treks and adventures: 90% back when they ask 15 or more days before the trip, 50% for 7 to 14 days, nothing under 7 days. Tours, peak expeditions and paragliding have their own rules: check the trip page. You can always choose another amount.</p>
    </Page>
  );
}

function Fact({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-[#5B6475]">{label}</dt>
      <dd className="mt-0.5 break-words text-sm font-semibold text-[#0F172A]">{children}</dd>
    </div>
  );
}

function RequestCard({ r, onDone, highlight }) {
  const card = useRef(null);
  useEffect(() => {
    if (highlight) card.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlight]);
  const [dialog, setDialog] = useState(null); // "approve" | "decline"
  const [label, tone] = TAGS[r.status] || TAGS.PENDING;
  const first = (r.customer_name || "").split(" ")[0];
  const finish = (answer, text) => {
    setDialog(null);
    onDone({ told: answer.customer_emailed, text: `${text} ${answer.customer_emailed ? "They got an email." : "The email didn't go out, so please tell them yourself."}` });
  };

  return (
    <article ref={card} className={`rounded-2xl border bg-white p-4 sm:p-5 ${highlight ? "border-[#1E4FB4]" : "border-[#E3E8F0]"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <Link to={`/admin/users/${r.user_id}`} className="min-w-0 break-words text-base font-semibold text-[#0F172A] hover:underline">{r.customer_name || "Customer"}</Link>
            <Tag tone={tone}>{label}</Tag>
          </div>
          <p className="mt-1 break-words text-sm text-[#0F172A]">{r.event_id ? <Link to={`/admin/events/${r.event_id}`} className="hover:underline">{r.event_title}</Link> : r.event_title || "Trip"}</p>
          <p className="mt-0.5 text-sm text-[#5B6475]">{[day(r.start_datetime, true), r.number_of_people && `${r.number_of_people} ${r.number_of_people === 1 ? "person" : "people"}`, `asked on ${day(r.created_at)}`].filter(Boolean).join(" · ")}</p>
        </div>
        {r.customer_phone && (
          <div className="flex gap-2">
            <Button icon={Phone} href={`tel:${r.customer_phone}`}>Call</Button>
            <Button kind="whatsapp" icon={MessageCircle} href={whatsappLink(r.customer_phone, `Hi${first ? ` ${first}` : ""}, this is Living The Adventure about your request to cancel ${r.event_title || "your trip"}.`)} target="_blank" rel="noreferrer">WhatsApp</Button>
          </div>
        )}
      </div>

      <div className="mt-4 text-sm leading-relaxed text-[#0F172A]">
        <p><span className="text-[#5B6475]">Why: </span>{r.reason}</p>
        {r.details && <p className="mt-1 whitespace-pre-line break-words">{r.details}</p>}
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-[#F8FAFD] px-4 py-3 sm:grid-cols-4">
        <Fact label="Paid">{money(r.amount_paid)}</Fact>
        <Fact label="Refund by policy">{r.policy_percent != null ? `${money(r.policy_refund)} (${r.policy_percent}%)` : "See the trip page"}</Fact>
        {r.days_before != null && <Fact label="Asked">{r.days_before <= 0 ? "On the trip day" : `${daysText(r.days_before)} before`}</Fact>}
        {r.status === "APPROVED" ? <Fact label="Refunded">{money(r.refund_amount)}</Fact> : <Fact label="Trip">{tripIn(r.days_left_now)}</Fact>}
      </dl>

      {r.status !== "PENDING" && (
        <p className="mt-3 whitespace-pre-line break-words text-sm leading-relaxed text-[#5B6475]">
          Answered {day(r.handled_at)}{r.handled_by ? ` by ${r.handled_by}` : ""}{r.team_note ? `: ${r.team_note}` : ""}
        </p>
      )}

      {r.status === "PENDING" && (
        <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          <Button icon={X} onClick={() => setDialog("decline")}>Keep booking</Button>
          <button type="button" className="inline-flex justify-center" onClick={() => setDialog("approve")} style={btn("dangerSolid")}><Ban size={15} /> Cancel booking</button>
        </div>
      )}

      {dialog === "approve" && <ApproveDialog r={r} onClose={() => setDialog(null)} onDone={(a) => finish(a, `${r.customer_name || "The customer"}'s booking is cancelled${a.refund_amount > 0 ? ` and ${money(a.refund_amount)} is on its way back` : ""}.`)} />}
      {dialog === "decline" && <DeclineDialog r={r} onClose={() => setDialog(null)} onDone={(a) => finish(a, `${r.customer_name || "The customer"}'s booking stays on.`)} />}
    </article>
  );
}

function ApproveDialog({ r, onClose, onDone }) {
  const refundable = Number(r.refundable_now || 0);
  const policy = Math.min(Number(r.policy_refund || 0), refundable);
  const [choice, setChoice] = useState(!r.paid_online ? "none" : policy > 0 ? "policy" : r.policy_percent == null ? "other" : "none");
  const [amount, setAmount] = useState(String(policy || ""));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refund = !r.paid_online ? 0 : choice === "policy" ? policy : choice === "full" ? refundable : choice === "other" ? Number(amount || 0) : 0;
  const invalid = choice === "other" && (!(refund > 0) || refund > refundable);

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const { data } = await API.post(`/cancel-requests/admin/${r.id}/approve`, { refund_amount: refund, note: note.trim() || null });
      onDone(data || {});
    } catch (err) {
      setError(errorText(err, "Couldn't cancel. Please try again."));
      setBusy(false);
    }
  };

  const options = [
    policy > 0 && ["policy", `Policy refund: ${money(policy)} (${r.policy_percent}%)`],
    ["full", `Full refund: ${money(refundable)}`],
    ["other", "Another amount"],
    ["none", "No refund"],
  ].filter(Boolean);

  return (
    <Dialog title="Cancel this booking" onClose={onClose}>
      <p style={{ margin: "0 0 14px", fontSize: 13, color: C.muted }}>
        {r.customer_name || "Customer"} · {r.event_title} · paid {money(r.amount_paid)}
      </p>

      {r.paid_online ? (
        <fieldset style={{ border: 0, padding: 0, margin: "0 0 14px" }}>
          <legend style={labelStyle}>Refund through Razorpay</legend>
          {options.map(([value, label]) => (
            <label key={value} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, marginBottom: 7 }}>
              <input type="radio" name={`refund-${r.id}`} checked={choice === value} onChange={() => setChoice(value)} /> {label}
            </label>
          ))}
          {choice === "other" && (
            <input type="number" min="1" max={refundable} value={amount} onChange={(e) => setAmount(e.target.value)} style={{ ...inputStyle, marginTop: 2, maxWidth: 200, fontSize: 16 }} aria-label="Refund amount in rupees" />
          )}
        </fieldset>
      ) : (
        <p style={{ fontSize: 12, color: C.muted, background: C.soft, padding: 10, borderRadius: 8, margin: "0 0 14px" }}>
          This booking wasn't paid online, so the website can't refund it. If you return money, do it yourself; this only cancels the booking.
        </p>
      )}

      <label style={labelStyle} htmlFor={`approve-note-${r.id}`}>Note to the customer (optional, goes in the email)</label>
      <textarea id={`approve-note-${r.id}`} value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000}
        placeholder="e.g. Sorry you can't make it. Hope to see you on another trip!" style={{ ...inputStyle, fontSize: 16, resize: "vertical", fontFamily: "inherit" }} />

      {refund > 0 && (
        <p style={{ fontSize: 12, color: C.red, background: C.redBg, padding: 10, borderRadius: 8, margin: "14px 0 0" }}>
          {money(refund)} will go back to the customer's card / UPI. This can't be undone.
        </p>
      )}
      {error && <p style={{ fontSize: 12, color: C.red, margin: "12px 0 0" }}>{error}</p>}

      <div className="bk-dialog-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
        <button onClick={onClose} style={btn()}>Back</button>
        <button onClick={submit} disabled={busy || invalid} style={btn("dangerSolid")}>
          {busy ? "Working…" : refund > 0 ? `Cancel and refund ${money(refund)}` : "Cancel booking"}
        </button>
      </div>
    </Dialog>
  );
}

function DeclineDialog({ r, onClose, onDone }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const { data } = await API.post(`/cancel-requests/admin/${r.id}/decline`, { note: note.trim() });
      onDone(data || {});
    } catch (err) {
      setError(errorText(err, "Couldn't save. Please try again."));
      setBusy(false);
    }
  };

  return (
    <Dialog title="Keep the booking" onClose={onClose}>
      <p style={{ margin: "0 0 14px", fontSize: 13, color: C.muted }}>
        The booking stays on. {r.customer_name || "The customer"} gets an email with your note, and sees it on their Profile.
      </p>
      <label style={labelStyle} htmlFor={`decline-note-${r.id}`}>Note to the customer</label>
      <textarea id={`decline-note-${r.id}`} value={note} onChange={(e) => setNote(e.target.value)} rows={4} maxLength={1000} autoFocus
        placeholder="e.g. The trip is in 3 days, so we can't refund it. We can move you to the 10 Jan date at no extra cost, just reply to this email."
        style={{ ...inputStyle, fontSize: 16, resize: "vertical", fontFamily: "inherit" }} />
      {error && <p style={{ fontSize: 12, color: C.red, margin: "12px 0 0" }}>{error}</p>}
      <div className="bk-dialog-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
        <button onClick={onClose} style={btn()}>Back</button>
        <button onClick={submit} disabled={busy || !note.trim()} style={btn("primary")}><Check size={14} /> {busy ? "Saving…" : "Keep booking and send note"}</button>
      </div>
    </Dialog>
  );
}
