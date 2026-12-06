import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, CalendarDays, Check, Clock, EyeOff, MessageCircle, Phone, RefreshCw, RotateCcw, Users } from "lucide-react";
import API from "../api";
import Navbar from "../components/Navbar/NavBar";
import FinishEmailPanel from "./FinishEmailPanel";

/**
 * Unpaid bookings follow-up.
 *
 * People who started booking a trip but didn't finish paying. Each person is
 * shown once per departure (several tries collapse into one card), and they
 * drop off the list by themselves once they pay or the trip date passes.
 * An unpaid booking doesn't hold a seat, so nothing here changes seat counts.
 *
 * "Contacted" and "Hidden" marks are saved in this browser only.
 */

const C = {
  cream: "var(--bk-cream)", card: "var(--bk-card)", navy: "var(--bk-navy)", ink: "var(--bk-ink)",
  border: "var(--bk-border)", muted: "var(--bk-muted)", green: "var(--bk-green)", greenBg: "var(--bk-green-bg)",
  amber: "var(--bk-amber)", amberBg: "var(--bk-amber-bg)", red: "var(--bk-red)", redBg: "var(--bk-red-bg)",
  redBorder: "var(--bk-red-border)", blue: "var(--bk-blue)", soft: "var(--bk-soft)", track: "var(--bk-track)",
};

const WEBSITE = "https://www.livingtheadventure.in";
const MARKS_KEY = "lta_unpaid_followup_marks";
const PAGE_SIZE = 100;

const TABS = [
  { id: "todo", label: "To contact" },
  { id: "contacted", label: "Contacted" },
  { id: "hidden", label: "Hidden" },
];

function money(value, currency = "INR") {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: currency || "INR", maximumFractionDigits: 0 }).format(Number(value || 0));
}

function dateOnly(value) {
  if (!value) return "Date not set";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

// Server times have no time zone and are UTC (the database runs in UTC).
function utc(value) {
  const t = String(value);
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : `${t}Z`);
}

function timeAgo(value) {
  if (!value) return "";
  const then = utc(value).getTime();
  if (Number.isNaN(then)) return "";
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

function isPaid(b) {
  return String(b.payment_status).toUpperCase() === "SUCCESS" || String(b.booking_status).toUpperCase() === "CONFIRMED";
}

/** Phone digits for wa.me: Indian 10-digit numbers get the 91 country code. */
function whatsappNumber(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

function whatsappMessage(row) {
  const name = (row.user_name || "").split(" ")[0];
  const link = row.event_internal_id ? `${WEBSITE}/eventDetails/${row.event_internal_id}` : WEBSITE;
  return [
    `Hi${name ? ` ${name}` : ""}, this is Living The Adventure.`,
    `We saw you started booking ${row.event_title || "a trip"} (${dateOnly(row.event_start_datetime)}) but the payment didn't go through.`,
    `Seats are still open. You can finish your booking here: ${link}`,
    "Any questions? Just reply to this message.",
  ].join("\n\n");
}

function loadMarks() {
  try {
    return JSON.parse(localStorage.getItem(MARKS_KEY)) || {};
  } catch {
    return {};
  }
}

async function fetchAllBookings() {
  const all = [];
  for (let page = 1; page <= 50; page += 1) {
    const { data } = await API.get("/payments/get-all-bookings", { params: { page, limit: PAGE_SIZE } });
    const rows = data.bookings || [];
    all.push(...rows);
    if (rows.length < PAGE_SIZE || all.length >= (data.total || 0)) break;
  }
  return all;
}

export default function UnpaidBookingsPage() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("todo");
  const [marks, setMarks] = useState(loadMarks);

  const [loadedAt, setLoadedAt] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchAllBookings()
      .then((rows) => {
        if (cancelled) return;
        setBookings(rows);
        setLoadedAt(Date.now());
        setError("");
      })
      .catch((err) => {
        if (!cancelled) setError(err.response?.data?.detail || err.message || "Couldn't load bookings. Please try again.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [reloadKey]);

  const load = () => {
    setLoading(true);
    setReloadKey((key) => key + 1);
  };

  const setMark = (key, status) => {
    setMarks((previous) => {
      const next = { ...previous };
      if (status) next[key] = { status, at: new Date().toISOString() };
      else delete next[key];
      localStorage.setItem(MARKS_KEY, JSON.stringify(next));
      return next;
    });
  };

  // One card per person per departure, newest try first. Skip anyone who
  // later paid for the same departure, and departures that already started.
  const people = useMemo(() => {
    const paidKeys = new Set(bookings.filter(isPaid).map((b) => `${b.user_id}|${b.schedule_id}`));
    const now = loadedAt;
    const byKey = new Map();
    for (const b of bookings) {
      if (isPaid(b)) continue;
      const key = `${b.user_id}|${b.schedule_id}`;
      if (paidKeys.has(key)) continue;
      if (!b.event_internal_id) continue; // trip was deleted
      const start = new Date(b.event_start_datetime || 0).getTime();
      if (b.event_start_datetime && !Number.isNaN(start) && start < now) continue;
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, { ...b, key, tries: 1, emailedAt: b.finish_reminded_at || null });
      } else {
        existing.tries += 1;
        const emailedAt = [existing.emailedAt, b.finish_reminded_at].filter(Boolean).sort().pop() || null;
        if (new Date(b.created_at || 0) > new Date(existing.created_at || 0)) {
          byKey.set(key, { ...b, key, tries: existing.tries, emailedAt });
        } else {
          existing.emailedAt = emailedAt;
        }
      }
    }
    return [...byKey.values()].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  }, [bookings, loadedAt]);

  const byTab = useMemo(() => {
    const groups = { todo: [], contacted: [], hidden: [] };
    for (const p of people) groups[marks[p.key]?.status || "todo"].push(p);
    return groups;
  }, [people, marks]);

  const shown = byTab[tab];
  const openValue = byTab.todo.reduce((sum, p) => sum + Number(p.final_amount || 0), 0);

  return (
    <div style={{ background: C.cream, minHeight: "100vh", fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif", color: C.ink }}>
      <Navbar />
      <main style={{ padding: "clamp(18px, 3vw, 42px)", maxWidth: 1100, margin: "0 auto" }}>
        <Link to="/admin/bookings" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: C.muted, textDecoration: "none", marginBottom: 14 }}>
          <ArrowLeft size={14} /> All bookings
        </Link>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 12, marginBottom: 20 }}>
          <div>
            <h1 style={{ fontSize: "clamp(26px,4vw,38px)", margin: 0, fontWeight: 600 }}>Unpaid bookings</h1>
            <p style={{ color: C.muted, margin: "8px 0 0", fontSize: 13, maxWidth: 620, lineHeight: 1.5 }}>
              Started booking an upcoming trip but didn't pay. They leave this list once they pay or the trip starts.
            </p>
          </div>
          <button onClick={load} disabled={loading} style={buttonStyle()} aria-label="Refresh">
            <RefreshCw size={15} className={loading ? "unpaid-spin" : undefined} /><span className="unpaid-hide-sm">Refresh</span>
          </button>
        </div>

        {error && <div style={{ padding: 14, marginBottom: 18, background: C.redBg, border: `1px solid ${C.redBorder}`, borderRadius: 9, color: C.red, fontSize: 13 }}>{error}</div>}

        <FinishEmailPanel reloadKey={reloadKey} />

        <div className="unpaid-stats" style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 10, marginBottom: 18 }}>
          <Stat label="To contact" value={loading ? "—" : byTab.todo.length} />
          <Stat label="Value waiting" value={loading ? "—" : money(openValue)} />
          <Stat label="Contacted" value={loading ? "—" : byTab.contacted.length} />
        </div>

        <div role="tablist" style={{ display: "flex", gap: 6, marginBottom: 14, overflowX: "auto", paddingBottom: 2 }}>
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              style={{
                border: `1px solid ${tab === t.id ? C.navy : C.border}`,
                background: tab === t.id ? C.navy : C.card,
                color: tab === t.id ? "#fff" : C.ink,
                borderRadius: 999, padding: "8px 14px", fontSize: 12, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0,
              }}
            >
              {t.label} ({byTab[t.id].length})
            </button>
          ))}
        </div>

        {loading ? (
          <Empty text="Loading bookings…" />
        ) : shown.length === 0 ? (
          <Empty text={tab === "todo" ? "Nobody to follow up right now." : "Nothing here."} />
        ) : (
          <div style={{ display: "grid", gap: 12 }}>
            {shown.map((p) => (
              <PersonCard key={p.key} person={p} mark={marks[p.key]} onMark={(status) => setMark(p.key, status)} />
            ))}
          </div>
        )}

        <p style={{ marginTop: 18, fontSize: 11, color: C.muted }}>
          "Contacted" and "Hidden" are saved on this computer only.
        </p>
        <style>{`
          @keyframes unpaid-spin { to { transform: rotate(360deg) } }
          .unpaid-spin { animation: unpaid-spin 1s linear infinite }
          .unpaid-btn:active { transform: scale(.97) }
          @media (max-width: 640px) {
            .unpaid-hide-sm { display: none }
            .unpaid-stat { padding: 12px !important }
            .unpaid-stat-value { font-size: 18px !important }
            .unpaid-actions { display: grid !important; grid-template-columns: 1fr 1fr; width: 100% }
            .unpaid-actions > * { justify-content: center; padding: 11px 10px !important }
            .unpaid-card { padding: 14px !important }
          }
        `}</style>
      </main>
    </div>
  );
}

function PersonCard({ person: p, mark, onMark }) {
  const phone = p.user_phone;
  const wa = whatsappNumber(phone);
  return (
    <article className="unpaid-card" style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: "16px 18px", display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
      <div style={{ minWidth: 0, flex: "1 1 320px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
          <strong style={{ fontSize: 15, color: C.navy, minWidth: 0, overflowWrap: "anywhere" }}>{p.user_name || "Name not given"}</strong>
          <strong style={{ fontSize: 15, color: C.ink, whiteSpace: "nowrap" }}>{money(p.final_amount, p.currency)}</strong>
        </div>
        <div style={{ marginTop: 2, fontSize: 12, color: C.muted }}>{phone || "No phone number"}</div>
        <div style={{ marginTop: 8, fontSize: 13, lineHeight: 1.4 }}>{p.event_title || "Trip"}</div>
        <div style={{ display: "flex", gap: "6px 14px", flexWrap: "wrap", marginTop: 6, fontSize: 12, color: C.muted }}>
          <Meta icon={CalendarDays}>{dateOnly(p.event_start_datetime)}</Meta>
          <Meta icon={Users}>{p.number_of_people} {p.number_of_people === 1 ? "person" : "people"}</Meta>
          <Meta icon={Clock}>{timeAgo(p.created_at)}{p.tries > 1 ? ` · ${p.tries} tries` : ""}</Meta>
          {String(p.payment_status).toUpperCase() === "FAILED" && <span style={{ color: C.red, fontWeight: 700 }}>Payment failed</span>}
          {p.emailedAt && <span style={{ color: C.blue, fontWeight: 700 }}>Email sent {timeAgo(p.emailedAt)}</span>}
        </div>
        {mark && <div style={{ marginTop: 6, fontSize: 11, color: C.muted }}>Marked {mark.status} {timeAgo(mark.at)}</div>}
      </div>

      <div className="unpaid-actions" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {phone && <a className="unpaid-btn" href={`tel:${phone}`} style={actionStyle()}><Phone size={14} /> Call</a>}
        {wa && (
          <a className="unpaid-btn" href={`https://wa.me/${wa}?text=${encodeURIComponent(whatsappMessage(p))}`} target="_blank" rel="noreferrer" style={actionStyle("green")}>
            <MessageCircle size={14} /> WhatsApp
          </a>
        )}
        {mark?.status !== "contacted" && <button className="unpaid-btn" onClick={() => onMark("contacted")} style={actionStyle()}><Check size={14} /> Contacted</button>}
        {mark?.status !== "hidden" && <button className="unpaid-btn" onClick={() => onMark("hidden")} style={actionStyle()} title="Not interested or a test booking"><EyeOff size={14} /> Hide</button>}
        {mark && <button className="unpaid-btn" onClick={() => onMark(null)} style={actionStyle()}><RotateCcw size={14} /> Move back</button>}
      </div>
    </article>
  );
}

function Meta({ icon: Icon, children }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, whiteSpace: "nowrap" }}>
      <Icon size={13} aria-hidden="true" />{children}
    </span>
  );
}

function Stat({ label, value }) {
  return (
    <div className="unpaid-stat" style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: "16px 18px", minWidth: 0 }}>
      <div style={{ fontSize: 11, color: C.muted, marginBottom: 6, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{label}</div>
      <div className="unpaid-stat-value" style={{ fontSize: "clamp(20px,2.4vw,26px)", fontWeight: 600, whiteSpace: "nowrap" }}>{value}</div>
    </div>
  );
}

function Empty({ text }) {
  return <div style={{ padding: 45, textAlign: "center", color: C.muted, background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, fontSize: 13 }}>{text}</div>;
}

function buttonStyle() {
  return { display: "inline-flex", alignItems: "center", gap: 8, border: `1px solid ${C.border}`, borderRadius: 9, padding: "10px 14px", background: C.card, color: C.ink, fontSize: 12, fontWeight: 700, cursor: "pointer" };
}

function actionStyle(kind) {
  const green = kind === "green";
  return {
    display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 12px", borderRadius: 8,
    border: `1px solid ${green ? "transparent" : C.border}`, background: green ? "#1f9d55" : C.card,
    color: green ? "#fff" : C.navy, textDecoration: "none", fontSize: 12, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap",
  };
}
