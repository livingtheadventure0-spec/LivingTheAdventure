import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BellRing, CalendarDays, Mail, MessageCircle, Phone, RefreshCw, Send, Users } from "lucide-react";
import API from "../api";
import Navbar from "../components/Navbar/NavBar";
import { btn, errorText } from "../components/adminUi";

/**
 * Seat waitlist: customers who tapped "Notify me" on a full trip date.
 * When the team opens seats on that date (Events → edit the date), everyone
 * waiting is emailed automatically. "Email them now" is here as a backup.
 * Backend: Backend/seat_alerts/api.py
 */

const C = {
  cream: "var(--bk-cream)", card: "var(--bk-card)", navy: "var(--bk-navy)", ink: "var(--bk-ink)",
  border: "var(--bk-border)", muted: "var(--bk-muted)", soft: "var(--bk-soft)", track: "var(--bk-track)",
  green: "var(--bk-green)", greenBg: "var(--bk-green-bg)", amber: "var(--bk-amber)", amberBg: "var(--bk-amber-bg)",
  red: "var(--bk-red)", redBg: "var(--bk-red-bg)", redBorder: "var(--bk-red-border)", blue: "var(--bk-blue)", blueBg: "var(--bk-blue-bg)",
};

const STATUS = {
  waiting: { label: "Waiting", color: C.amber, bg: C.amberBg },
  emailed: { label: "Emailed", color: C.blue, bg: C.blueBg },
  booked: { label: "Booked", color: C.green, bg: C.greenBg },
};

function day(value, opts = { day: "numeric", month: "short" }) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", opts);
}

function dateRange(start, end) {
  const a = day(start, { weekday: "short", day: "numeric", month: "short" });
  const b = day(end, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  return !end || day(start) === day(end) ? day(start, { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : `${a} – ${b}`;
}

const people = (n) => `${n} ${n === 1 ? "person" : "people"}`;
const waNumber = (phone) => String(phone || "").replace(/\D/g, "").replace(/^0+/, "");

export default function WaitlistPage() {
  const [dates, setDates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    API.get("/seat-alerts/admin")
      .then(({ data }) => { if (!cancelled) { setDates(data.dates || []); setError(""); } })
      .catch((err) => { if (!cancelled) setError(errorText(err, "Couldn't load the waitlist.")); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [reloadKey]);

  const reload = () => { setLoading(true); setReloadKey((k) => k + 1); };
  const totalWaiting = dates.reduce((sum, d) => sum + (d.waiting || 0), 0);
  const totalPeople = dates.reduce((sum, d) => sum + (d.people_waiting || 0), 0);

  return (
    <div style={{ background: C.cream, minHeight: "100vh", fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif", color: C.ink }}>
      <Navbar />
      <main style={{ padding: "clamp(16px, 3vw, 42px)", maxWidth: 1100, margin: "0 auto" }}>
        <style>{`
          .wl-btn:active { transform: scale(.97) }
          .wl-spin { animation: wl-spin 1s linear infinite }
          @keyframes wl-spin { to { transform: rotate(360deg) } }
          .wl-row { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) auto; gap: 12px; align-items: center }
          @media (max-width: 720px) {
            .wl-row { grid-template-columns: minmax(0, 1fr) auto }
            .wl-row .wl-contact { grid-column: 1 / -1; order: 3 }
            .wl-head-actions { width: 100%; display: grid !important; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)) }
            .wl-head-actions > * { justify-content: center }
          }
        `}</style>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 12, marginBottom: 18 }}>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: "clamp(26px,4vw,38px)", margin: 0, fontWeight: 600 }}>Seat waitlist</h1>
            <p style={{ color: C.muted, margin: "8px 0 0", fontSize: 13, lineHeight: 1.5, maxWidth: 640 }}>
              Customers who tapped “Notify me” on a full date. When you open seats on that date (Events → edit the date),
              everyone waiting gets an email straight away.
            </p>
          </div>
          <button className="wl-btn" onClick={reload} disabled={loading} style={btn()} aria-label="Refresh">
            <RefreshCw size={15} className={loading ? "wl-spin" : undefined} />
          </button>
        </div>

        {dates.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10, marginBottom: 16 }}>
            <Stat icon={CalendarDays} label="Dates" value={dates.length} />
            <Stat icon={BellRing} label="Waiting" value={totalWaiting} />
            <Stat icon={Users} label="Seats" value={totalPeople} />
          </div>
        )}

        {error && <div style={{ padding: 14, marginBottom: 16, background: C.redBg, border: `1px solid ${C.redBorder}`, borderRadius: 10, color: C.red, fontSize: 13 }}>{error}</div>}

        {loading && dates.length === 0 ? (
          <Empty>Loading the waitlist…</Empty>
        ) : dates.length === 0 ? (
          <Empty>
            Nobody is waiting right now. When a date is full, the website shows a “Notify me” button and those customers appear here.
          </Empty>
        ) : (
          <div style={{ display: "grid", gap: 14 }}>
            {dates.map((d) => <DateCard key={d.schedule_id} d={d} onSent={reload} />)}
          </div>
        )}
      </main>
    </div>
  );
}

function Stat({ icon: Icon, label, value }) {
  return (
    <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: "12px 14px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, color: C.muted, fontSize: 12, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}><Icon size={14} style={{ flexShrink: 0 }} /> {label}</div>
      <div style={{ fontSize: 24, fontWeight: 700, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>{value}</div>
    </div>
  );
}

function DateCard({ d, onSent }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null); // { ok, text }
  const full = d.seats !== null && d.seats !== undefined && d.seats <= 0;

  const emailNow = async () => {
    setBusy(true);
    setNote(null);
    try {
      const { data } = await API.post(`/seat-alerts/admin/${d.schedule_id}/notify`);
      const failed = data.failed?.length ? ` Couldn't reach: ${data.failed.join(", ")}.` : "";
      setNote({ ok: !data.failed?.length, text: data.sent ? `Emailed ${people(data.sent)}.${failed}` : `Nobody new to email.${failed}` });
      if (data.sent) onSent();
    } catch (err) {
      setNote({ ok: false, text: errorText(err, "Couldn't send the emails.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <article style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, overflow: "hidden" }}>
      <div style={{ padding: 16, display: "flex", gap: 12, alignItems: "start", flexWrap: "wrap", borderBottom: `1px solid ${C.border}` }}>
        <div style={{ minWidth: 0, flex: "1 1 280px" }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 9px", borderRadius: 999, background: full ? C.redBg : C.greenBg, color: full ? C.red : C.green }}>
              {full ? "Full" : `${d.seats} ${d.seats === 1 ? "seat" : "seats"} open`}
            </span>
            <span style={{ fontSize: 12, color: C.muted }}>
              {d.waiting} waiting{d.notified ? ` · ${d.notified} emailed` : ""}{d.booked ? ` · ${d.booked} booked` : ""}
            </span>
          </div>
          <div style={{ fontSize: 16, fontWeight: 700, color: C.navy, marginTop: 8, overflowWrap: "anywhere" }}>
            <Link to={`/admin/events/${d.event_id}`} style={{ color: "inherit" }}>{d.event_title}</Link>
          </div>
          <div style={{ fontSize: 13, color: C.muted, marginTop: 3 }}>{dateRange(d.start_datetime, d.end_datetime)}</div>
        </div>
        <div className="wl-head-actions" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link to={`/admin/events/${d.event_id}`} className="wl-btn" style={{ ...btn(), textDecoration: "none" }}>
            <CalendarDays size={14} /> {full ? "Open seats" : "Edit date"}
          </Link>
          {!full && d.waiting > 0 && (
            <button className="wl-btn" onClick={emailNow} disabled={busy} style={btn("primary")}>
              <Send size={14} /> {busy ? "Sending…" : `Email ${d.waiting} now`}
            </button>
          )}
        </div>
        {full && d.waiting > 0 && (
          <p style={{ flexBasis: "100%", margin: 0, fontSize: 12, color: C.muted }}>
            {people(d.people_waiting)} want a seat. Raise “Seats available” on this date and they'll be emailed automatically.
          </p>
        )}
        {note && <p style={{ flexBasis: "100%", margin: 0, fontSize: 12, fontWeight: 600, color: note.ok ? C.green : C.red }}>{note.text}</p>}
      </div>

      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {d.alerts.map((a, i) => {
          const status = a.booked ? STATUS.booked : a.notified_at ? STATUS.emailed : STATUS.waiting;
          const wa = waNumber(a.phone);
          return (
            <li key={a.id} className="wl-row" style={{ padding: "12px 16px", borderTop: i ? `1px solid ${C.border}` : 0 }}>
              <div style={{ minWidth: 0 }}>
                <Link to={`/admin/users/${a.user_id}`} style={{ color: C.blue, fontWeight: 700, fontSize: 14, overflowWrap: "anywhere" }}>{a.name || "Customer"}</Link>
                <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>
                  Wants {people(a.people || 1)} · asked {day(a.created_at)}
                  {a.notified_at && !a.booked ? ` · emailed ${day(a.notified_at)}` : ""}
                </div>
              </div>
              <div className="wl-contact" style={{ display: "flex", gap: 6, flexWrap: "wrap", minWidth: 0 }}>
                <a href={`mailto:${a.email}`} style={{ ...btn(), textDecoration: "none", padding: "6px 10px", fontSize: 12, maxWidth: "100%" }} aria-label={`Email ${a.email}`}>
                  <Mail size={13} /> <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.email}</span>
                </a>
                {a.phone && (
                  <a href={`tel:${a.phone}`} style={{ ...btn(), textDecoration: "none", padding: "6px 10px", fontSize: 12 }} aria-label={`Call ${a.phone}`}>
                    <Phone size={13} /> {a.phone}
                  </a>
                )}
                {wa && (
                  <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" style={{ ...btn(), textDecoration: "none", padding: "6px 10px", fontSize: 12 }} aria-label="WhatsApp">
                    <MessageCircle size={13} />
                  </a>
                )}
              </div>
              <span style={{ justifySelf: "end", fontSize: 11, fontWeight: 700, padding: "3px 9px", borderRadius: 999, background: status.bg, color: status.color, whiteSpace: "nowrap" }}>
                {status.label}
              </span>
            </li>
          );
        })}
      </ul>
    </article>
  );
}

function Empty({ children }) {
  return <div style={{ padding: 40, textAlign: "center", color: C.muted, background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, fontSize: 13, lineHeight: 1.6 }}>{children}</div>;
}
