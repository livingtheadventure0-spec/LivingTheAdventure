import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, Ban, CalendarDays, Check, HandCoins, MessageCircle, Phone, RefreshCw } from "lucide-react";
import API from "../api";
import Navbar from "../components/Navbar/NavBar";
import { Dialog } from "../components/AdminDialog";
import { btn, errorText, inputStyle, labelStyle } from "../components/adminUi";

/**
 * Cancel a trip date (weather, too few people...). Step 1 asks why and stops new bookings.
 * Step 2 settles each customer: refund through Razorpay, "already paid back",
 * or move to another date. Each one gets an email.
 * A trip nobody cancelled is marked as happened by itself when its end time passes.
 * Deleted dates have lost their day, so the page asks once: happened or cancelled?
 * Backend: Backend/trip_cancel/api.py
 */

const C = {
  cream: "var(--bk-cream)", card: "var(--bk-card)", navy: "var(--bk-navy)", ink: "var(--bk-ink)",
  border: "var(--bk-border)", muted: "var(--bk-muted)", soft: "var(--bk-soft)",
  green: "var(--bk-green)", greenBg: "var(--bk-green-bg)", amber: "var(--bk-amber)", amberBg: "var(--bk-amber-bg)",
  red: "var(--bk-red)", redBg: "var(--bk-red-bg)", redBorder: "var(--bk-red-border)",
};

const money = (value) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(Number(value || 0));
const peopleText = (n) => `${n} ${n === 1 ? "person" : "people"}`;

function when(value, time = false) {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", ...(time ? { hour: "numeric", minute: "2-digit" } : {}) });
}

// Booking times are saved in UTC without saying so.
const bookedDay = (value) => (value ? new Date(`${value}Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "");
const nice = (title) => (title && title === title.toUpperCase() ? title.toLowerCase().replace(/(^|[\s(/-])(\w)/g, (m, a, b) => a + b.toUpperCase()) : title || "Trip");
const dateLabel = (d) => when(d.start_datetime) || (d.deleted ? "Deleted date" : "No date set");
const REASONS = ["Bad weather", "Too few people", "Guide not available", "No permission from the authorities"];
const todayIST = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

function Pill({ tone, children }) {
  const [color, bg] = { red: [C.red, C.redBg], green: [C.green, C.greenBg], amber: [C.amber, C.amberBg] }[tone];
  return <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 9px", borderRadius: 999, background: bg, color, whiteSpace: "nowrap" }}>{children}</span>;
}

function Notice({ tone = "red", children }) {
  const [color, bg] = tone === "green" ? [C.green, C.greenBg] : tone === "amber" ? [C.amber, C.amberBg] : [C.red, C.redBg];
  return <div role="status" style={{ padding: 14, margin: "0 0 16px", background: bg, borderRadius: 10, color, fontSize: 13, lineHeight: 1.5 }}>{children}</div>;
}

export default function CancelTripPage() {
  const [params, setParams] = useSearchParams();
  const scheduleId = params.get("date");
  return (
    <div style={{ minHeight: "100vh", background: C.cream, color: C.ink }}>
      <Navbar />
      <main style={{ maxWidth: 900, margin: "0 auto", padding: "28px 16px 60px" }}>
        {scheduleId
          ? <OneDate key={scheduleId} id={scheduleId} onBack={() => setParams({})} />
          : <DateList onOpen={(id) => setParams({ date: id })} />}
      </main>
    </div>
  );
}

function useLoad(url, fallback) {
  const [state, setState] = useState({ data: null, error: "", loading: true });
  const [key, setKey] = useState(0);
  useEffect(() => {
    let gone = false;
    API.get(url)
      .then(({ data }) => { if (!gone) setState({ data, error: "", loading: false }); })
      .catch((err) => { if (!gone) setState((s) => ({ ...s, error: errorText(err, fallback), loading: false })); });
    return () => { gone = true; };
  }, [url, fallback, key]);
  return { ...state, reload: () => { setState((s) => ({ ...s, loading: true })); setKey((k) => k + 1); } };
}

function Heading({ title, children, onReload, loading }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 12, marginBottom: 18 }}>
      <div style={{ minWidth: 0 }}>
        <h1 style={{ fontSize: "clamp(24px,4vw,34px)", margin: 0, fontWeight: 600 }}>{title}</h1>
        <p style={{ color: C.muted, margin: "8px 0 0", fontSize: 13, lineHeight: 1.5, maxWidth: 620 }}>{children}</p>
      </div>
      <button onClick={onReload} disabled={loading} style={btn()} aria-label="Refresh"><RefreshCw size={15} /></button>
    </div>
  );
}

const STATES = {
  unknown: ["amber", "Did it happen?"],
  cancelled: ["red", "Cancelled, not settled"],
};

function DateRow({ d, past, onOpen }) {
  const [tone, label] = past ? (d.state === "happened" ? ["green", "Happened"] : ["red", "Cancelled"]) : STATES[d.state] || [];
  const count = d.bookings || d.settled;
  return (
    <button onClick={() => onOpen(d.schedule_id)}
      style={{ display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", textAlign: "left", background: C.card, color: C.ink, border: `1px solid ${C.border}`, borderRadius: 12, padding: "14px 16px", cursor: "pointer" }}>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 15, fontWeight: 700, color: C.navy }}>{nice(d.event_title)}</span>
        <span style={{ display: "block", fontSize: 13, color: C.muted, marginTop: 3, overflowWrap: "anywhere" }}>
          {dateLabel(d)} · {count} {count === 1 ? "booking" : "bookings"}{d.bookings ? ` · ${peopleText(d.people)}` : ""}
          {!d.start_datetime && d.last_booked_at ? ` · last booked ${bookedDay(d.last_booked_at)}` : ""}
          {d.reason ? ` · ${d.reason}` : ""}
        </span>
      </span>
      {label && <Pill tone={tone}>{label}</Pill>}
    </button>
  );
}

function DateList({ onOpen }) {
  const { data, error, loading, reload } = useLoad("/trip-cancel", "Couldn't load the trip dates.");
  const dates = data?.dates || [];
  const past = data?.past || [];
  return (
    <>
      <Heading title="Cancel a trip" onReload={reload} loading={loading}>
        Choose the date you are cancelling and say why. You can then refund each customer or move them to a new date. A trip you don't cancel is marked “Happened” by itself when it ends.
      </Heading>
      {error && <Notice>{error}</Notice>}
      {loading && !data && <p style={{ color: C.muted, fontSize: 13 }}>Loading trip dates…</p>}
      {data && dates.length === 0 && <p style={{ color: C.muted, fontSize: 13 }}>No upcoming date has a booking. To stop an empty date, edit it on the event page.</p>}
      <div style={{ display: "grid", gap: 10 }}>{dates.map((d) => <DateRow key={d.schedule_id} d={d} onOpen={onOpen} />)}</div>
      {past.length > 0 && (
        <>
          <h2 style={{ margin: "30px 0 10px", fontSize: 16, color: C.navy }}>Past and settled trips</h2>
          <div style={{ display: "grid", gap: 10 }}>{past.map((d) => <DateRow key={d.schedule_id} d={d} past onOpen={onOpen} />)}</div>
        </>
      )}
    </>
  );
}

const panel = { background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: 18, marginBottom: 18 };

function OneDate({ id, onBack }) {
  const { data, error, loading, reload } = useLoad(`/trip-cancel/${id}`, "Couldn't load this date.");
  const [asking, setAsking] = useState(""); // "cancel" or "happened"
  const [picked, setPicked] = useState(null); // { booking, action }
  const [result, setResult] = useState(null);

  const back = <button onClick={onBack} style={{ ...btn(), marginBottom: 16 }}><ArrowLeft size={14} /> All dates</button>;
  if (!data) return <>{back}{error ? <Notice>{error}</Notice> : <p style={{ color: C.muted, fontSize: 13 }}>Loading…</p>}</>;

  const { date, bookings, move_to: moveTo } = data;
  const cancelled = date.state === "cancelled";
  const waiting = bookings.filter((b) => b.status === "CONFIRMED");
  const settled = bookings.filter((b) => b.status !== "CONFIRMED");
  const dayText = when(date.start_datetime);
  const cancelButton = (label) => <button onClick={() => setAsking("cancel")} style={btn("dangerSolid")}><Ban size={14} /> {label}</button>;

  return (
    <>
      {back}
      <Heading title={nice(date.event_title)} onReload={reload} loading={loading}>
        {dateLabel(date)} · {waiting.length} {waiting.length === 1 ? "booking" : "bookings"}{cancelled ? " to settle" : ""} · {peopleText(waiting.reduce((n, b) => n + b.people, 0))}
      </Heading>
      {error && <Notice>{error}</Notice>}
      {result && <Notice tone={result.tone}>{result.text}</Notice>}

      {date.state === "happened" && (
        <Notice tone="green">
          This trip happened{date.deleted ? "" : ": its end time passed and nobody cancelled it"}. There is nothing to settle.
          {date.deleted && <span style={{ display: "block", marginTop: 10 }}>{cancelButton("No, we cancelled it")}</span>}
        </Notice>
      )}
      {date.state === "upcoming" && (
        <section style={panel}>
          <h2 style={{ margin: 0, fontSize: 16, color: C.navy }}>Step 1: cancel the date</h2>
          <p style={{ fontSize: 13, color: C.muted, lineHeight: 1.5, margin: "6px 0 14px" }}>This takes the date off the website. It doesn't refund or message anyone yet. You do that in step 2.</p>
          {cancelButton("Cancel this trip date")}
        </section>
      )}
      {date.state === "unknown" && (
        <section style={panel}>
          <h2 style={{ margin: 0, fontSize: 16, color: C.navy }}>Did this trip happen?</h2>
          <p style={{ fontSize: 13, color: C.muted, lineHeight: 1.5, margin: "6px 0 14px" }}>This date was deleted, so the website can't tell. If you choose “We cancelled it”, you can then refund or move each customer.</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button onClick={() => setAsking("happened")} style={btn()}><Check size={14} /> It happened</button>
            {cancelButton("We cancelled it")}
          </div>
        </section>
      )}
      {cancelled && date.reason && <p style={{ margin: "0 0 14px", fontSize: 13, color: C.muted, overflowWrap: "anywhere" }}>Cancelled because: <strong style={{ color: C.ink }}>{date.reason}</strong></p>}
      {cancelled && waiting.length > 0 && <h2 style={{ margin: "0 0 10px", fontSize: 16, color: C.navy }}>Step 2: settle each customer</h2>}

      <div style={{ display: "grid", gap: 12 }}>
        {waiting.map((b) => <Customer key={b.booking_id} b={b} title={nice(date.event_title)} dayText={dayText} locked={!cancelled} canMove={moveTo.length > 0} onPick={(action) => { setResult(null); setPicked({ booking: b, action }); }} />)}
      </div>
      {cancelled && bookings.length > 0 && waiting.length === 0 && <Notice tone="green">Everyone on this date is settled.</Notice>}

      {settled.length > 0 && (
        <>
          <h2 style={{ margin: "26px 0 10px", fontSize: 14, color: C.muted }}>Already cancelled</h2>
          {settled.map((b) => (
            <div key={b.booking_id} style={{ fontSize: 13, padding: "10px 0", borderTop: `1px solid ${C.border}`, color: C.muted, overflowWrap: "anywhere" }}>
              <strong style={{ color: C.ink }}>#{b.number} {b.customer_name || "Customer"}</strong> · {b.money.refunded > 0 ? `${money(b.money.refunded)} returned` : "no refund"}{b.cancel_reason ? ` · ${b.cancel_reason}` : ""}
            </div>
          ))}
        </>
      )}

      {asking && <DecideDialog id={id} date={date} happened={asking === "happened"} onClose={() => setAsking("")} onDone={() => { setAsking(""); setResult(null); reload(); }} />}
      {picked && (
        <SettleDialog {...picked} reason={date.reason || ""} moveTo={moveTo} onClose={() => setPicked(null)}
          onDone={(r) => { setPicked(null); setResult(r); reload(); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
      )}
    </>
  );
}

function Customer({ b, title, dayText, locked, canMove, onPick }) {
  const wa = String(b.phone || "").replace(/\D/g, "").replace(/^0+/, "");
  const first = (b.customer_name || "").split(" ")[0];
  const text = `Hi${first ? ` ${first}` : ""}, this is Living The Adventure. We are sorry, the ${title} trip${dayText ? ` on ${dayText}` : ""} is cancelled. Please don't come to the pickup point. You can choose a full refund${canMove ? " or a new date at no extra charge" : ""}. Which would you like?`;
  const m = b.money;
  return (
    <article style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: C.navy, overflowWrap: "anywhere" }}>#{b.number} {b.customer_name || "Customer"}</div>
          <div style={{ fontSize: 13, color: C.muted, marginTop: 3 }}>
            {peopleText(b.people)} · paid {money(m.paid)}{m.refunded > 0 ? ` · ${money(m.refunded)} already returned` : ""} · booked {bookedDay(b.booked_at)}{b.pickup ? ` · from ${b.pickup}` : ""}
          </div>
          {!b.email && <div style={{ fontSize: 12, color: C.amber, marginTop: 4 }}>No email address. Tell them by phone or WhatsApp.</div>}
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "start" }}>
          {b.phone && <a href={`tel:${b.phone}`} style={{ ...btn(), textDecoration: "none" }}><Phone size={13} /> Call</a>}
          {wa && !locked && <a href={`https://wa.me/${wa}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" style={{ ...btn(), textDecoration: "none" }}><MessageCircle size={13} /> WhatsApp</a>}
        </div>
      </div>
      {!locked && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14, paddingTop: 14, borderTop: `1px dashed ${C.border}` }}>
          {m.online > 0 && <button onClick={() => onPick("REFUND")} style={btn("danger")}><Ban size={13} /> Refund {money(m.online)}</button>}
          {canMove && <button onClick={() => onPick("MOVE")} style={btn()}><CalendarDays size={13} /> Move to a new date</button>}
          <button onClick={() => onPick("DIRECT")} style={btn()}><HandCoins size={13} /> {m.left > 0 ? "Already paid back" : "Cancel, nothing to pay back"}</button>
        </div>
      )}
    </article>
  );
}

function DecideDialog({ id, date, happened, onClose, onDone }) {
  const [reason, setReason] = useState("");
  const [day, setDay] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const go = async () => {
    setBusy(true);
    try {
      await API.post(`/trip-cancel/${id}/${happened ? "happened" : "close"}`, { trip_day: day || null, ...(happened ? {} : { reason }) });
      onDone();
    } catch (err) { setError(errorText(err, "That didn't work.")); setBusy(false); }
  };
  return (
    <Dialog title={happened ? "This trip happened" : "Cancel this trip date?"} onClose={busy ? () => {} : onClose}>
      <p style={{ fontSize: 14, lineHeight: 1.5, margin: "0 0 14px" }}>
        {happened
          ? <>The bookings stay as they are. No money moves and no message is sent.</>
          : <><strong>{nice(date.event_title)}, {dateLabel(date)}</strong>{date.deleted ? " will be marked as cancelled" : " will come off the website and nobody can book it"}. No money moves and no message is sent in this step.</>}
      </p>
      {!happened && (
        <div style={{ marginBottom: 14 }}>
          <label><span style={labelStyle}>Why is it cancelled?</span>
            <textarea value={reason} maxLength={500} rows={2} onChange={(e) => setReason(e.target.value)} style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }} />
          </label>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
            {REASONS.map((r) => <button key={r} type="button" onClick={() => setReason(r)} style={btn()}>{r}</button>)}
          </div>
        </div>
      )}
      {date.deleted && (
        <label><span style={labelStyle}>{happened ? "Trip day (optional)" : "Trip day (customers see it in their message)"}</span>
          <input type="date" value={day} max={happened ? todayIST() : undefined} onChange={(e) => setDay(e.target.value)} style={{ ...inputStyle, maxWidth: 200 }} />
        </label>
      )}
      {error && <p style={{ fontSize: 13, color: C.red, margin: "12px 0 0" }}>{error}</p>}
      <div className="bk-dialog-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
        <button onClick={onClose} disabled={busy} style={btn()}>Go back</button>
        <button onClick={go} disabled={busy || (!happened && reason.trim().length < 3)} style={btn(happened ? "primary" : "dangerSolid")}>{busy ? "Working…" : happened ? "Mark as happened" : "Cancel this date"}</button>
      </div>
    </Dialog>
  );
}

function SettleDialog({ booking: b, action, reason, moveTo, onClose, onDone }) {
  const m = b.money;
  const [target, setTarget] = useState(moveTo[0]?.schedule_id || "");
  const chosen = moveTo.find((d) => d.schedule_id === target);
  const [pickup, setPickup] = useState("");
  const [note, setNote] = useState(reason);
  const [email, setEmail] = useState(!!b.email);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = b.customer_name || "this customer";
  const byHand = Math.round((m.left - m.online) * 100) / 100;
  const full = chosen && chosen.seats != null && chosen.seats < b.people;
  const amount = action === "REFUND" ? m.online : m.left;
  const button = { REFUND: `Refund ${money(amount)}`, DIRECT: "Cancel booking, no refund", MOVE: "Move booking" }[action];

  const go = async () => {
    setBusy(true);
    setError("");
    try {
      const { data } = await API.post(`/trip-cancel/bookings/${b.booking_id}`, {
        action, note, send_email: email,
        ...(action === "MOVE" ? { new_schedule_id: target, new_pickup_uuid: pickup } : { amount }),
      });
      const done = { REFUND: `${money(data.refunded)} is on its way back to ${name}.`, DIRECT: `${name}'s booking is cancelled. No money was sent.`, MOVE: `${name} is now on ${when(chosen?.start_datetime)}.` }[action];
      const more = data.by_hand > 0 ? ` You still need to return ${money(data.by_hand)} yourself.` : "";
      const told = data.emailed ? " They got an email." : email ? " The email could not be sent, so please tell them yourself." : " No email was sent, so please tell them yourself.";
      onDone({ tone: data.emailed && !more ? "green" : "amber", text: done + more + told });
    } catch (err) {
      setError(err?.response ? errorText(err, "That didn't work.") : "The connection dropped, so we don't know if it worked. Close this and refresh the page before trying again.");
      setBusy(false);
    }
  };

  return (
    <Dialog title={{ REFUND: "Refund this customer", DIRECT: m.left > 0 ? "Already paid back" : "Cancel booking", MOVE: "Move to a new date" }[action]} onClose={busy ? () => {} : onClose}>
      <p style={{ margin: "0 0 14px", fontSize: 14, lineHeight: 1.5 }}>
        <strong>#{b.number} {name}</strong>, {peopleText(b.people)}.{" "}
        {action === "REFUND" && <>The booking is cancelled and <strong>{money(amount)}</strong> goes back the way they paid, through Razorpay. This can't be undone. If you already paid them yourself, go back and choose “Already paid back”.</>}
        {action === "DIRECT" && (m.left > 0
          ? <>Use this only if you have <strong>already returned {money(amount)}</strong> to them outside Razorpay. The booking is cancelled and no money is sent.</>
          : <>The booking is cancelled. There is nothing to pay back.</>)}
        {action === "MOVE" && <>They keep their booking and price.</>}
      </p>
      {action === "REFUND" && byHand > 0 && <Notice tone="amber">{money(byHand)} was paid by cash, UPI or bank transfer. Return that part yourself.</Notice>}

      {action === "MOVE" && (
        <div style={{ display: "grid", gap: 12, marginBottom: 14 }}>
          <label><span style={labelStyle}>New date</span>
            <select value={target} onChange={(e) => { setTarget(e.target.value); setPickup(""); }} style={inputStyle}>
              {moveTo.map((d) => <option key={d.schedule_id} value={d.schedule_id}>{when(d.start_datetime)}{d.seats != null ? ` (${d.seats} ${d.seats === 1 ? "seat" : "seats"} left)` : ""}</option>)}
            </select>
          </label>
          <label><span style={labelStyle}>Pickup</span>
            <select value={pickup} onChange={(e) => setPickup(e.target.value)} style={inputStyle}>
              <option value="">Choose a pickup{b.pickup ? ` (was ${b.pickup})` : ""}</option>
              {(chosen?.pickups || []).map((p) => <option key={p.pickup_uuid} value={p.pickup_uuid}>{[p.city, p.point, when(p.time, true)].filter(Boolean).join(", ")}</option>)}
            </select>
          </label>
          {full && <span style={{ fontSize: 13, color: C.red }}>Not enough seats on this date for {peopleText(b.people)}.</span>}
        </div>
      )}

      <label><span style={labelStyle}>Reason or note the customer will see (optional)</span>
        <textarea value={note} maxLength={1000} rows={2} onChange={(e) => setNote(e.target.value)} placeholder="For example: heavy rain is expected" style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }} />
      </label>
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, marginTop: 12 }}>
        <input type="checkbox" checked={email} disabled={!b.email} onChange={(e) => setEmail(e.target.checked)} />
        {b.email ? <span style={{ overflowWrap: "anywhere" }}>Email them at {b.email}</span> : "No email address saved"}
      </label>
      {error && <p style={{ fontSize: 13, color: C.red, margin: "12px 0 0" }}>{error}</p>}
      <div className="bk-dialog-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
        <button onClick={onClose} disabled={busy} style={btn()}>Go back</button>
        <button onClick={go} disabled={busy || (action === "MOVE" && (!pickup || full))} style={btn(action === "MOVE" ? "primary" : "dangerSolid")}>
          {busy ? "Working…" : <>{action === "MOVE" && <Check size={13} />}{button}</>}
        </button>
      </div>
    </Dialog>
  );
}
