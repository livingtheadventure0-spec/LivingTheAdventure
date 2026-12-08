import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Check, CircleDollarSign, Clock, Mail, MessageCircle, Phone, RefreshCw, Send, Wallet } from "lucide-react";
import API from "../api";
import Navbar from "../components/Navbar/NavBar";
import { Dialog } from "../components/AdminDialog";
import { btn, errorText, inputStyle, labelStyle } from "../components/adminUi";

/**
 * Pay part now, rest later.
 * Top: the on/off switch, the advance per person, and when the rest is due.
 * Below: customers who still owe the balance (call, WhatsApp, email a
 * reminder, or mark it paid if they paid by cash / UPI).
 * Backend: Backend/part_payment/api.py
 */

const C = {
  cream: "var(--bk-cream)", card: "var(--bk-card)", navy: "var(--bk-navy)", ink: "var(--bk-ink)",
  border: "var(--bk-border)", muted: "var(--bk-muted)", soft: "var(--bk-soft)", track: "var(--bk-track)",
  green: "var(--bk-green)", greenBg: "var(--bk-green-bg)", amber: "var(--bk-amber)", amberBg: "var(--bk-amber-bg)",
  red: "var(--bk-red)", redBg: "var(--bk-red-bg)", redBorder: "var(--bk-red-border)", blue: "var(--bk-blue)", blueBg: "var(--bk-blue-bg)",
};

const money = (v) => `₹${Number(v || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const people = (n) => `${n} ${n === 1 ? "person" : "people"}`;
const waNumber = (phone) => {
  const d = String(phone || "").replace(/\D/g, "").replace(/^0+/, "");
  return d.length === 10 ? `91${d}` : d;
};
const METHODS = [["UPI", "UPI"], ["CASH", "Cash"], ["BANK_TRANSFER", "Bank transfer"], ["OTHER", "Other"]];

function day(value, opts = { weekday: "short", day: "numeric", month: "short" }) {
  if (!value) return "";
  const d = new Date(String(value).length === 10 ? `${value}T00:00:00` : value);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", opts);
}

function daysUntil(isoDate, today) {
  const a = new Date(`${today}T00:00:00`), b = new Date(`${isoDate}T00:00:00`);
  return Math.round((b - a) / 86400000);
}

function dueLabel(item, today) {
  if (!item.balance_due_by) return { text: "No due date", color: C.muted, bg: C.track };
  const n = daysUntil(item.balance_due_by, today);
  if (n < 0) return { text: `Overdue ${-n} ${-n === 1 ? "day" : "days"}`, color: C.red, bg: C.redBg };
  if (n === 0) return { text: "Due today", color: C.red, bg: C.redBg };
  if (n <= 3) return { text: `Due in ${n} ${n === 1 ? "day" : "days"}`, color: C.amber, bg: C.amberBg };
  return { text: `Due ${day(item.balance_due_by)}`, color: C.blue, bg: C.blueBg };
}

export default function PartPaymentsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [paying, setPaying] = useState(null);

  useEffect(() => {
    let cancelled = false;
    API.get("/part-payment/admin/due")
      .then(({ data: d }) => { if (!cancelled) { setData(d); setError(""); } })
      .catch((err) => { if (!cancelled) setError(errorText(err, "Couldn't load part payments.")); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [reloadKey]);

  const reload = () => { setLoading(true); setReloadKey((k) => k + 1); };
  const due = data?.due || [];
  const paid = data?.paid || [];
  const counts = data?.counts || {};

  return (
    <div style={{ background: C.cream, minHeight: "100vh", fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif", color: C.ink }}>
      <Navbar />
      <main style={{ padding: "clamp(16px, 3vw, 42px)", maxWidth: 1100, margin: "0 auto" }}>
        <style>{`
          .pp-btn:active { transform: scale(.97) }
          .pp-spin { animation: pp-spin 1s linear infinite }
          @keyframes pp-spin { to { transform: rotate(360deg) } }
          .pp-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)) auto; gap: 12px; align-items: end }
          .pp-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px }
          .pp-row { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr) auto; gap: 14px; align-items: center }
          @media (max-width: 760px) {
            .pp-fields { grid-template-columns: 1fr 1fr }
            .pp-fields > .pp-save { grid-column: 1 / -1 }
            .pp-row { grid-template-columns: 1fr }
            .pp-actions { display: grid !important; grid-template-columns: repeat(2, minmax(0, 1fr)) }
            .pp-actions > * { justify-content: center }
          }
          .pp-switch { position: relative; width: 52px; height: 30px; border-radius: 999px; border: 0; cursor: pointer; padding: 0; flex-shrink: 0; transition: background .2s }
          .pp-switch span { position: absolute; top: 3px; left: 3px; width: 24px; height: 24px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.25); transition: transform .2s }
          .pp-switch[aria-checked="true"] span { transform: translateX(22px) }
          .pp-switch:focus-visible { outline: 3px solid #1E4FB4; outline-offset: 2px }
        `}</style>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 12, marginBottom: 18 }}>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: "clamp(26px,4vw,38px)", margin: 0, fontWeight: 600 }}>Part payments</h1>
            <p style={{ color: C.muted, margin: "8px 0 0", fontSize: 13, lineHeight: 1.5, maxWidth: 640 }}>
              Let customers book with a small advance and pay the rest before the trip. Their seats are confirmed as soon as the advance is paid.
            </p>
          </div>
          <button className="pp-btn" onClick={reload} disabled={loading} style={btn()} aria-label="Refresh">
            <RefreshCw size={15} className={loading ? "pp-spin" : undefined} />
          </button>
        </div>

        {error && <div style={{ padding: 14, marginBottom: 16, background: C.redBg, border: `1px solid ${C.redBorder}`, borderRadius: 10, color: C.red, fontSize: 13 }}>{error}</div>}

        {data && <SettingsCard initial={data.settings} onSaved={(settings) => setData((d) => ({ ...d, settings }))} />}

        {data && <EventOverrides siteKey={JSON.stringify(data.settings)} />}

        {data && (
          <>
            <div className="pp-stats" style={{ margin: "18px 0 16px" }}>
              <Stat icon={Clock} label="Waiting to pay" value={counts.due || 0} />
              <Stat icon={AlertTriangle} label="Overdue" value={counts.overdue || 0} tone={counts.overdue ? C.red : undefined} />
              <Stat icon={CircleDollarSign} label="To collect" value={money(counts.outstanding)} />
            </div>

            <h2 style={{ fontSize: 16, margin: "0 0 10px", fontWeight: 700 }}>Balance still to pay</h2>
            {due.length === 0 ? (
              <Empty>
                {data.settings.enabled
                  ? "Nobody owes a balance right now. Customers who pay part now will show up here until they pay the rest."
                  : "Nobody owes a balance. Turn on part payment above to let customers book with an advance."}
              </Empty>
            ) : (
              <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, overflow: "hidden" }}>
                {due.map((item, i) => (
                  <DueRow key={item.booking_id} item={item} today={data.today} first={i === 0} onMarkPaid={() => setPaying(item)} onReminded={reload} />
                ))}
              </div>
            )}

            {paid.length > 0 && (
              <>
                <h2 style={{ fontSize: 16, margin: "26px 0 10px", fontWeight: 700 }}>Paid in full recently</h2>
                <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, overflow: "hidden" }}>
                  {paid.map((item, i) => (
                    <div key={item.booking_id} style={{ display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", padding: "12px 16px", borderTop: i ? `1px solid ${C.border}` : 0 }}>
                      <div style={{ minWidth: 0 }}>
                        <Link to={`/admin/users/${item.user_id}`} style={{ color: C.blue, fontWeight: 700, fontSize: 14 }}>{item.name || item.phone || "Customer"}</Link>
                        <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{item.event_title} · {day(item.start_datetime)}</div>
                      </div>
                      <div style={{ fontSize: 12, color: C.muted, textAlign: "right" }}>
                        <span style={{ fontWeight: 700, color: C.green }}>{money(item.balance_amount)} paid</span>
                        {" "}· {item.balance_method === "ONLINE" ? "online" : (METHODS.find(([k]) => k === item.balance_method)?.[1] || "offline").toLowerCase()} · {day(item.balance_paid_at)}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {loading && !data && <Empty>Loading…</Empty>}
        {paying && <MarkPaidDialog item={paying} onClose={() => setPaying(null)} onDone={() => { setPaying(null); reload(); }} />}
      </main>
    </div>
  );
}

function SettingsCard({ initial, onSaved }) {
  const [enabled, setEnabled] = useState(initial.enabled);
  const [advance, setAdvance] = useState(String(initial.advance_per_person));
  const [days, setDays] = useState(String(initial.due_days_before));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);

  const save = async (next) => {
    const body = { enabled, advance_per_person: Number(advance), due_days_before: Number(days), ...next };
    if (!(body.advance_per_person >= 100)) return setNote({ ok: false, text: "The advance must be at least ₹100 per person." });
    if (!(body.due_days_before >= 1 && body.due_days_before <= 60)) return setNote({ ok: false, text: "Pick between 1 and 60 days before the trip." });
    setBusy(true);
    setNote(null);
    try {
      const { data } = await API.put("/part-payment/settings", body);
      setEnabled(data.enabled);
      setAdvance(String(data.advance_per_person));
      setDays(String(data.due_days_before));
      onSaved(data);
      setNote({ ok: true, text: next && "enabled" in next ? (data.enabled ? "Turned on. Customers can now pay part now." : "Turned off. Customers pay in full.") : "Saved." });
    } catch (err) {
      setNote({ ok: false, text: errorText(err, "Couldn't save. Please try again.") });
    } finally {
      setBusy(false);
    }
  };

  const changed = Number(advance) !== initial.advance_per_person || Number(days) !== initial.due_days_before;
  const ex = Number(advance) > 0 ? Number(advance) * 2 : 0;

  return (
    <section style={{ background: C.card, border: `1px solid ${enabled ? C.blue : C.border}`, borderRadius: 14, padding: 18 }} aria-labelledby="pp-switch-label">
      <div style={{ display: "flex", gap: 14, alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center", minWidth: 0 }}>
          <span style={{ width: 40, height: 40, borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", background: enabled ? C.blueBg : C.track, color: enabled ? C.blue : C.muted, flexShrink: 0 }}>
            <Wallet size={20} />
          </span>
          <div style={{ minWidth: 0 }}>
            <div id="pp-switch-label" style={{ fontSize: 15, fontWeight: 700 }}>Pay part now, rest later</div>
            <div style={{ fontSize: 12, color: enabled ? C.green : C.muted, fontWeight: 600, marginTop: 2 }}>
              {enabled ? "On: customers can choose at checkout" : "Off: everyone pays in full"}
            </div>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-labelledby="pp-switch-label"
          disabled={busy}
          onClick={() => save({ enabled: !enabled })}
          className="pp-switch"
          style={{ background: enabled ? "#0F3D91" : "#B8C2D3", opacity: busy ? 0.6 : 1 }}
        >
          <span />
        </button>
      </div>

      <div className="pp-fields" style={{ marginTop: 18, paddingTop: 16, borderTop: `1px solid ${C.border}` }}>
        <div>
          <label style={labelStyle} htmlFor="pp-advance">Advance per person (₹)</label>
          <input id="pp-advance" type="number" inputMode="numeric" min={100} step={100} value={advance} onChange={(e) => { setAdvance(e.target.value); setNote(null); }} style={{ ...inputStyle, fontSize: 16 }} />
        </div>
        <div>
          <label style={labelStyle} htmlFor="pp-days">Rest due (days before trip)</label>
          <input id="pp-days" type="number" inputMode="numeric" min={1} max={60} value={days} onChange={(e) => { setDays(e.target.value); setNote(null); }} style={{ ...inputStyle, fontSize: 16 }} />
        </div>
        <button className="pp-btn pp-save" onClick={() => save()} disabled={busy || !changed} style={{ ...btn(changed ? "primary" : undefined), padding: "11px 16px", justifyContent: "center", opacity: changed ? 1 : 0.6 }}>
          <Check size={14} /> {busy ? "Saving…" : "Save"}
        </button>
      </div>
      <p style={{ margin: "12px 0 0", fontSize: 12, color: C.muted, lineHeight: 1.6 }}>
        Example: 2 people pay {money(ex)} when they book, and the rest by {Number(days) || "?"} days before the trip.
        It isn't offered when the trip is too close for that, or when the advance would be almost the full price.
      </p>
      {note?.text && <p role="status" style={{ margin: "10px 0 0", fontSize: 12, fontWeight: 600, color: note.ok ? C.green : C.red }}>{note.text}</p>}
    </section>
  );
}

// Events that don't just follow the switch above (set on each event's admin page).
function EventOverrides({ siteKey }) {
  const [list, setList] = useState(null);
  useEffect(() => {
    let cancelled = false;
    API.get("/part-payment/admin/events")
      .then(({ data }) => { if (!cancelled) setList(Array.isArray(data) ? data : []); })
      .catch(() => { if (!cancelled) setList([]); });
    return () => { cancelled = true; };
  }, [siteKey]);

  return (
    <section style={{ marginTop: 12, background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: "14px 18px" }}>
      <div style={{ fontSize: 13, fontWeight: 700 }}>Events with their own setting</div>
      <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>
        Open an event in Events and use its Part payment box to turn this on or off just for that event.
      </div>
      {list === null ? null : list.length === 0 ? (
        <div style={{ fontSize: 12, color: C.muted, marginTop: 10 }}>None yet: every event follows the switch above.</div>
      ) : (
        <ul style={{ listStyle: "none", margin: "10px 0 0", padding: 0, display: "grid", gap: 6 }}>
          {list.map((e) => (
            <li key={e.event_id} style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between", padding: "8px 10px", border: `1px solid ${C.border}`, borderRadius: 10 }}>
              <Link to={`/admin/events/${e.event_id}`} style={{ color: "inherit", fontSize: 13, fontWeight: 600, textDecoration: "none" }}>{e.title}</Link>
              <span style={{ fontSize: 12, fontWeight: 600, color: e.effective.enabled ? C.green : C.muted }}>
                {e.effective.enabled ? `On · ${money(e.effective.advance_per_person)}/person · rest ${e.effective.due_days_before} days before` : "Off for this event"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DueRow({ item, today, first, onMarkPaid, onReminded }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const label = dueLabel(item, today);
  const wa = waNumber(item.phone);
  const waText = encodeURIComponent(`Hi ${(item.name || "").split(" ")[0] || "there"}, a reminder from Living The Adventure: the balance of ${money(item.balance_due)} for ${item.event_title} is due by ${day(item.balance_due_by)}. You can pay it from your profile at https://www.livingtheadventure.in/profile`);
  const paidShare = Math.min(100, Math.round((Number(item.amount_paid || 0) / Number(item.final_amount || 1)) * 100));

  const remind = async () => {
    setBusy(true);
    setNote(null);
    try {
      await API.post(`/part-payment/admin/${item.booking_id}/remind`);
      setNote({ ok: true, text: "Reminder emailed." });
      setTimeout(onReminded, 900);
    } catch (err) {
      setNote({ ok: false, text: errorText(err, "Couldn't send the email.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pp-row" style={{ padding: "14px 16px", borderTop: first ? 0 : `1px solid ${C.border}` }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <Link to={`/admin/users/${item.user_id}`} style={{ color: C.blue, fontWeight: 700, fontSize: 14, overflowWrap: "anywhere" }}>{item.name || item.phone || "Customer"}</Link>
          <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 9px", borderRadius: 999, background: label.bg, color: label.color }}>{label.text}</span>
        </div>
        <div style={{ fontSize: 12, color: C.muted, marginTop: 4, overflowWrap: "anywhere" }}>
          {item.event_title} · {day(item.start_datetime)} · {people(item.people)} · #{item.short_id}
        </div>
        {item.reminded_at && <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>Reminder emailed {day(item.reminded_at, { day: "numeric", month: "short" })}</div>}
      </div>

      <div style={{ minWidth: 0 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12, color: C.muted }}>
          <span>Paid {money(item.amount_paid)} of {money(item.final_amount)}</span>
        </div>
        <div style={{ height: 6, background: C.track, borderRadius: 99, overflow: "hidden", margin: "6px 0" }} aria-hidden="true">
          <div style={{ width: `${paidShare}%`, height: "100%", background: "#0F3D91", borderRadius: 99 }} />
        </div>
        <div style={{ fontSize: 15, fontWeight: 700 }}>{money(item.balance_due)} <span style={{ fontSize: 12, fontWeight: 500, color: C.muted }}>to pay</span></div>
      </div>

      <div className="pp-actions" style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
        {item.phone && <a href={`tel:${item.phone}`} className="pp-btn" style={{ ...btn(), textDecoration: "none" }} aria-label={`Call ${item.name || item.phone}`}><Phone size={14} /> Call</a>}
        {wa && <a href={`https://wa.me/${wa}?text=${waText}`} target="_blank" rel="noreferrer" className="pp-btn" style={{ ...btn(), textDecoration: "none" }}><MessageCircle size={14} /> WhatsApp</a>}
        {item.email && <button className="pp-btn" onClick={remind} disabled={busy} style={btn()} title={item.email}><Mail size={14} /> {busy ? "Sending…" : "Email"}</button>}
        <button className="pp-btn" onClick={onMarkPaid} style={btn("primary")}><Check size={14} /> Mark paid</button>
        {note && <p role="status" style={{ flexBasis: "100%", gridColumn: "1 / -1", margin: 0, fontSize: 12, fontWeight: 600, color: note.ok ? C.green : C.red, textAlign: "right" }}>{note.text}</p>}
      </div>
    </div>
  );
}

function MarkPaidDialog({ item, onClose, onDone }) {
  const [method, setMethod] = useState("UPI");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      await API.post(`/part-payment/admin/${item.booking_id}/mark-paid`, { method, note: note.trim() || null });
      onDone();
    } catch (err) {
      setError(errorText(err, "Couldn't save. Please try again."));
      setBusy(false);
    }
  };

  return (
    <Dialog title="Balance paid outside the website" onClose={onClose}>
      <p style={{ margin: "0 0 14px", fontSize: 13, color: C.muted, lineHeight: 1.5 }}>
        {item.name || "The customer"} paid the balance of <strong style={{ color: C.ink }}>{money(item.balance_due)}</strong> for {item.event_title}. They'll get a "fully paid" email.
      </p>
      <span style={labelStyle}>How did they pay?</span>
      <div role="radiogroup" aria-label="How did they pay?" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, marginBottom: 14 }}>
        {METHODS.map(([key, text]) => (
          <button key={key} type="button" role="radio" aria-checked={method === key} onClick={() => setMethod(key)}
            style={{ ...btn(), justifyContent: "center", padding: "10px 12px", fontSize: 13, borderColor: method === key ? "#0F3D91" : C.border, background: method === key ? C.blueBg : C.card, color: method === key ? C.navy : C.ink }}>
            {text}
          </button>
        ))}
      </div>
      <label style={labelStyle} htmlFor={`pp-note-${item.booking_id}`}>Note (optional)</label>
      <input id={`pp-note-${item.booking_id}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300}
        placeholder="e.g. UPI ref 4123… or paid at the office" style={{ ...inputStyle, fontSize: 16 }} />
      {error && <p style={{ fontSize: 12, color: C.red, margin: "12px 0 0" }}>{error}</p>}
      <div className="bk-dialog-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
        <button onClick={onClose} style={btn()}>Back</button>
        <button onClick={submit} disabled={busy} style={btn("primary")}><Send size={14} /> {busy ? "Saving…" : `Mark ${money(item.balance_due)} paid`}</button>
      </div>
    </Dialog>
  );
}

function Stat({ icon: Icon, label, value, tone }) {
  return (
    <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: "12px 14px", minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, color: C.muted, fontSize: 12, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}><Icon size={14} style={{ flexShrink: 0 }} /> {label}</div>
      <div style={{ fontSize: "clamp(18px, 4vw, 24px)", fontWeight: 700, marginTop: 4, fontVariantNumeric: "tabular-nums", color: tone, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{value}</div>
    </div>
  );
}

function Empty({ children }) {
  return <div style={{ padding: 32, textAlign: "center", color: C.muted, background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, fontSize: 13, lineHeight: 1.6 }}>{children}</div>;
}
