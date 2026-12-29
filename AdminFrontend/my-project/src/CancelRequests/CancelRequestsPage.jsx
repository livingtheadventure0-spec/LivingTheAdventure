import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Ban, Check, MessageCircle, Phone, RefreshCw, X } from "lucide-react";
import API from "../api";
import Navbar from "../components/Navbar/NavBar";
import { Dialog } from "../components/AdminDialog";
import { btn, errorText, inputStyle, labelStyle } from "../components/adminUi";

/**
 * Cancel requests customers send from their Profile (website → My Profile →
 * Cancel booking). Approve = cancel the booking and refund through Razorpay
 * (the same as "Cancel booking" on the Bookings page). Decline = the booking
 * stays on and the customer gets your note by email.
 * Backend: Backend/cancel_requests/api.py
 */

const C = {
  cream: "var(--bk-cream)", card: "var(--bk-card)", navy: "var(--bk-navy)", ink: "var(--bk-ink)",
  border: "var(--bk-border)", muted: "var(--bk-muted)", soft: "var(--bk-soft)", track: "var(--bk-track)",
  green: "var(--bk-green)", greenBg: "var(--bk-green-bg)", amber: "var(--bk-amber)", amberBg: "var(--bk-amber-bg)",
  red: "var(--bk-red)", redBg: "var(--bk-red-bg)", redBorder: "var(--bk-red-border)", blue: "var(--bk-blue)", blueBg: "var(--bk-blue-bg)",
};

const TABS = [["PENDING", "Waiting"], ["DONE", "Answered"]];
const PILL = {
  PENDING: { label: "Waiting", color: C.amber, bg: C.amberBg },
  APPROVED: { label: "Cancelled", color: C.red, bg: C.redBg },
  DECLINED: { label: "Kept", color: C.green, bg: C.greenBg },
};

function money(value) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(value || 0));
}

function day(value, withYear = false) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) });
}

const waNumber = (phone) => String(phone || "").replace(/\D/g, "").replace(/^0+/, "");
const daysText = (n) => (n == null ? "" : n <= 0 ? "today" : n === 1 ? "1 day" : `${n} days`);

export default function CancelRequestsPage() {
  const [data, setData] = useState({ requests: [], counts: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // Opened from the notifications bell with ?request=...: show that one.
  const [searchParams] = useSearchParams();
  const focusId = searchParams.get("request");
  const focused = focusId ? data.requests.find((r) => String(r.id) === focusId) : null;
  const [pickedTab, setTab] = useState("");
  const [seenFocus, setSeenFocus] = useState(focusId);
  if (seenFocus !== focusId) {
    setSeenFocus(focusId);
    setTab("");
  }
  const tab = pickedTab || (focused && focused.status !== "PENDING" ? "DONE" : "PENDING");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    API.get("/cancel-requests/admin")
      .then(({ data: d }) => {
        if (cancelled) return;
        // An unexpected answer must not blank the page.
        setData({ ...(d && typeof d === "object" && !Array.isArray(d) ? d : {}), requests: Array.isArray(d?.requests) ? d.requests : [], counts: d?.counts || {} });
        setError("");
      })
      .catch((err) => { if (!cancelled) setError(errorText(err, "Couldn't load cancel requests.")); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [reloadKey]);

  const reload = () => { setLoading(true); setReloadKey((k) => k + 1); };
  const shown = data.requests.filter((r) => (tab === "PENDING" ? r.status === "PENDING" : r.status !== "PENDING"));

  return (
    <div style={{ background: C.cream, minHeight: "100vh", fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif", color: C.ink }}>
      <Navbar />
      <main style={{ padding: "clamp(16px, 3vw, 42px)", maxWidth: 1000, margin: "0 auto" }}>
        <style>{`
          .cr-btn:active { transform: scale(.97) }
          .cr-spin { animation: cr-spin 1s linear infinite }
          @keyframes cr-spin { to { transform: rotate(360deg) } }
          .cr-facts { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px 18px }
          @media (max-width: 640px) {
            .cr-facts { grid-template-columns: repeat(2, minmax(0, 1fr)) }
            .cr-actions { display: grid !important; grid-template-columns: 1fr 1fr }
            .cr-actions > * { justify-content: center; padding: 11px 10px !important }
            .cr-tabs { width: 100%; display: grid !important; grid-template-columns: 1fr 1fr }
          }
        `}</style>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 12, marginBottom: 18 }}>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: "clamp(26px,4vw,38px)", margin: 0, fontWeight: 600 }}>Cancel requests</h1>
            <p style={{ color: C.muted, margin: "8px 0 0", fontSize: 13, lineHeight: 1.5, maxWidth: 640 }}>
              Customers asking to cancel from their Profile. The suggested refund follows the refund policy
              (80% back 15+ days before, 50% back 7–14 days, nothing under 7 days). You can change it.
            </p>
          </div>
          <button className="cr-btn" onClick={reload} disabled={loading} style={btn()} aria-label="Refresh">
            <RefreshCw size={15} className={loading ? "cr-spin" : undefined} />
          </button>
        </div>

        {error && <div style={{ padding: 14, marginBottom: 16, background: C.redBg, border: `1px solid ${C.redBorder}`, borderRadius: 10, color: C.red, fontSize: 13 }}>{error}</div>}

        <div role="tablist" className="cr-tabs" style={{ display: "flex", gap: 6, marginBottom: 16 }}>
          {TABS.map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
              style={{ border: `1px solid ${tab === id ? C.navy : C.border}`, background: tab === id ? "var(--bk-primary)" : C.card, color: tab === id ? C.cream : C.ink, borderRadius: 999, padding: "8px 14px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
              {label} {data.counts?.[id] || 0}
            </button>
          ))}
        </div>

        {loading && data.requests.length === 0 ? (
          <Empty>Loading cancel requests…</Empty>
        ) : shown.length === 0 ? (
          <Empty>{tab === "PENDING" ? "Nothing waiting. When a customer asks to cancel, it shows up here and you get an email." : "No answered requests yet."}</Empty>
        ) : (
          <div style={{ display: "grid", gap: 14 }}>
            {shown.map((r) => <RequestCard key={r.id} r={r} onDone={reload} highlight={r === focused} />)}
          </div>
        )}
      </main>
    </div>
  );
}

function Fact({ label, children }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: 0.8, color: C.muted, marginBottom: 3 }}>{label}</div>
      <div style={{ fontSize: 13, fontWeight: 600, overflowWrap: "anywhere" }}>{children}</div>
    </div>
  );
}

function RequestCard({ r, onDone, highlight }) {
  const card = useRef(null);
  useEffect(() => {
    if (highlight) card.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlight]);
  const [dialog, setDialog] = useState(null); // "approve" | "decline"
  const pill = PILL[r.status] || PILL.PENDING;
  const wa = waNumber(r.customer_phone);

  return (
    <article ref={card} style={{ background: C.card, border: `1px solid ${highlight ? C.blue : C.border}`, boxShadow: highlight ? `0 0 0 3px ${C.blueBg}` : undefined, borderRadius: 14, padding: 16, display: "grid", gap: 14 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "start", flexWrap: "wrap" }}>
        <div style={{ minWidth: 0, flex: "1 1 260px" }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 9px", borderRadius: 999, background: pill.bg, color: pill.color }}>{pill.label}</span>
            <span style={{ fontSize: 12, color: C.muted }}>asked {day(r.created_at)}{r.handled_at && r.status !== "PENDING" ? ` · answered ${day(r.handled_at)}${r.handled_by ? ` by ${r.handled_by}` : ""}` : ""}</span>
          </div>
          <div style={{ fontSize: 16, fontWeight: 700, color: C.navy, marginTop: 8, overflowWrap: "anywhere" }}>
            {r.event_id ? <Link to={`/admin/events/${r.event_id}`} style={{ color: "inherit" }}>{r.event_title}</Link> : r.event_title}
          </div>
          <div style={{ fontSize: 12, color: C.muted, marginTop: 3 }}>
            Trip {day(r.start_datetime, true)} · <Link to={`/admin/users/${r.user_id}`} style={{ color: C.blue, fontWeight: 700 }}>{r.customer_name || "Customer"}</Link>
            {" "}· {r.number_of_people} {r.number_of_people === 1 ? "person" : "people"}
          </div>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          {r.customer_phone && <a href={`tel:${r.customer_phone}`} style={{ ...btn(), textDecoration: "none" }} aria-label={`Call ${r.customer_phone}`}><Phone size={13} /> <span>{r.customer_phone}</span></a>}
          {wa && <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" style={{ ...btn(), textDecoration: "none" }} aria-label="WhatsApp"><MessageCircle size={13} /></a>}
        </div>
      </div>

      <div className="cr-facts" style={{ background: C.soft, borderRadius: 10, padding: "12px 14px" }}>
        <Fact label="Asked">{daysText(r.days_before)} before</Fact>
        <Fact label="Paid">{money(r.amount_paid)}</Fact>
        <Fact label="Policy refund">{money(r.policy_refund)} <span style={{ color: C.muted, fontWeight: 500 }}>({r.policy_percent}%)</span></Fact>
        {r.status === "APPROVED"
          ? <Fact label="Refunded">{money(r.refund_amount)}</Fact>
          : <Fact label="Trip in">{daysText(r.days_left_now)}</Fact>}
      </div>

      <div>
        <div style={{ fontSize: 13 }}><strong>{r.reason}</strong></div>
        {r.details && <p style={{ margin: "4px 0 0", fontSize: 13, lineHeight: 1.55, whiteSpace: "pre-line", overflowWrap: "anywhere", color: C.ink }}>“{r.details}”</p>}
        {r.team_note && (
          <div style={{ marginTop: 10, background: C.soft, borderLeft: `3px solid ${C.navy}`, borderRadius: 8, padding: "8px 12px", fontSize: 13, whiteSpace: "pre-line" }}>
            <span style={{ fontSize: 11, color: C.muted }}>Your note to the customer</span><br />{r.team_note}
          </div>
        )}
      </div>

      {r.status === "PENDING" && (
        <div className="cr-actions" style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
          <button className="cr-btn" onClick={() => setDialog("decline")} style={btn()}><X size={14} /> Keep booking</button>
          <button className="cr-btn" onClick={() => setDialog("approve")} style={btn("dangerSolid")}><Ban size={14} /> Cancel &amp; refund</button>
        </div>
      )}

      {dialog === "approve" && <ApproveDialog r={r} onClose={() => setDialog(null)} onDone={() => { setDialog(null); onDone(); }} />}
      {dialog === "decline" && <DeclineDialog r={r} onClose={() => setDialog(null)} onDone={() => { setDialog(null); onDone(); }} />}
    </article>
  );
}

function ApproveDialog({ r, onClose, onDone }) {
  const refundable = Number(r.refundable_now || 0);
  const policy = Math.min(Number(r.policy_refund || 0), refundable);
  const [choice, setChoice] = useState(r.paid_online ? (policy > 0 ? "policy" : "none") : "none");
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
      await API.post(`/cancel-requests/admin/${r.id}/approve`, { refund_amount: refund, note: note.trim() || null });
      onDone();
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
    <Dialog title="Cancel and refund" onClose={onClose}>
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
      await API.post(`/cancel-requests/admin/${r.id}/decline`, { note: note.trim() });
      onDone();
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

function Empty({ children }) {
  return <div style={{ padding: 40, textAlign: "center", color: C.muted, background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, fontSize: 13, lineHeight: 1.6 }}>{children}</div>;
}
