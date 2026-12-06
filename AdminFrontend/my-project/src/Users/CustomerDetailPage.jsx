import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft, CalendarDays, ExternalLink, Inbox, Mail, MapPin, MessageCircle, Phone,
  RefreshCw, StickyNote, Users,
} from "lucide-react";
import API from "../api";
import Navbar from "../components/Navbar/NavBar";
import { btn, errorText, inputStyle } from "../components/adminUi";

/**
 * One customer: their details, every trip they booked or tried to pay for,
 * what they paid and got back, their website enquiries, and a private note
 * the team keeps about them (never shown to the customer).
 */

const C = {
  cream: "var(--bk-cream)", card: "var(--bk-card)", navy: "var(--bk-navy)", ink: "var(--bk-ink)",
  border: "var(--bk-border)", muted: "var(--bk-muted)", soft: "var(--bk-soft)", track: "var(--bk-track)",
  green: "var(--bk-green)", greenBg: "var(--bk-green-bg)", amber: "var(--bk-amber)", amberBg: "var(--bk-amber-bg)",
  red: "var(--bk-red)", redBg: "var(--bk-red-bg)", redBorder: "var(--bk-red-border)", blue: "var(--bk-blue)", blueBg: "var(--bk-blue-bg)",
};
const WEBSITE = "https://www.livingtheadventure.in";
const PAID = new Set(["CONFIRMED", "REFUNDED", "PARTIALLY_REFUNDED"]);
const STATUS = {
  CONFIRMED: ["green", "Paid"],
  REFUNDED: ["red", "Cancelled · refunded"],
  PARTIALLY_REFUNDED: ["blue", "Cancelled · part refund"],
  CANCELLED: ["muted", "Cancelled"],
};

const money = (n) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;

function fmtDate(value, withTime = false) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", {
    day: "numeric", month: "short", year: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  });
}

function fullName(c) {
  return [c?.first_name, c?.last_name].filter(Boolean).join(" ").trim() || "No name yet";
}

function waNumber(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits.length === 10 ? `91${digits}` : digits;
}

function Pill({ tone = "muted", children }) {
  const colors = {
    green: [C.green, C.greenBg], amber: [C.amber, C.amberBg], red: [C.red, C.redBg],
    blue: [C.blue, C.blueBg], muted: [C.muted, C.track],
  }[tone];
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 9px", borderRadius: 999, fontSize: 11, fontWeight: 700, color: colors[0], background: colors[1], whiteSpace: "nowrap" }}>
      {children}
    </span>
  );
}

function Card({ children, style }) {
  return <section style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: "clamp(14px,2.4vw,20px)", minWidth: 0, ...style }}>{children}</section>;
}

function SectionTitle({ icon: Icon, children, right }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 12 }}>
      <h2 style={{ display: "flex", alignItems: "center", gap: 8, margin: 0, fontSize: 15, fontWeight: 700 }}>
        <Icon size={16} color={C.muted} /> {children}
      </h2>
      {right}
    </div>
  );
}

function Stat({ label, value, hint, tone }) {
  return (
    <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: "12px 14px", minWidth: 0 }}>
      <div style={{ fontSize: 11, color: C.muted, fontWeight: 600 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4, color: tone ? C[tone] : C.ink }}>{value}</div>
      {hint && <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{hint}</div>}
    </div>
  );
}

function NoteCard({ userId, note, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note.text || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const { data } = await API.put(`/customers/${userId}/note`, { note: text });
      onSaved(data);
      setEditing(false);
    } catch (err) {
      setError(errorText(err, "Couldn't save the note."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card style={{ background: note.text ? C.amberBg : C.card }}>
      <SectionTitle
        icon={StickyNote}
        right={!editing && (
          <button className="cd-btn" style={btn()} onClick={() => { setText(note.text || ""); setEditing(true); }}>
            {note.text ? "Edit" : "Add note"}
          </button>
        )}
      >
        Team note
      </SectionTitle>
      {editing ? (
        <>
          <textarea
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            maxLength={3000}
            placeholder="E.g. vegetarian, has asthma, prefers the Pune pickup, asked for a GST invoice…"
            style={{ ...inputStyle, fontSize: 16, resize: "vertical", lineHeight: 1.5 }}
          />
          {error && <p style={{ color: C.red, fontSize: 12, margin: "8px 0 0" }}>{error}</p>}
          <div className="cd-note-actions" style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button className="cd-btn" style={btn("primary")} onClick={save} disabled={saving}>{saving ? "Saving…" : "Save note"}</button>
            <button className="cd-btn" style={btn()} onClick={() => setEditing(false)} disabled={saving}>Cancel</button>
          </div>
        </>
      ) : note.text ? (
        <>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{note.text}</p>
          <p style={{ margin: "8px 0 0", fontSize: 11, color: C.muted }}>
            {note.by ? `${note.by} · ` : ""}{fmtDate(note.at, true)}
          </p>
        </>
      ) : (
        <p style={{ margin: 0, fontSize: 13, color: C.muted }}>Only the team sees this. Write anything useful for the next trip.</p>
      )}
    </Card>
  );
}

function BookingRow({ b, now }) {
  const start = b.start_datetime ? new Date(b.start_datetime).getTime() : null;
  const upcoming = b.booking_status === "CONFIRMED" && start && start >= now;
  const [tone, label] = STATUS[b.booking_status] || ["amber", "Payment not finished"];
  const paid = PAID.has(b.booking_status);
  return (
    <li style={{ listStyle: "none", padding: "14px 0", borderTop: `1px solid ${C.border}`, minWidth: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "start" }}>
        <div style={{ minWidth: 0 }}>
          {b.event_page_id ? (
            <a href={`${WEBSITE}/eventDetails/${b.event_page_id}`} target="_blank" rel="noreferrer" style={{ color: C.ink, fontWeight: 700, fontSize: 14, textDecoration: "none", overflowWrap: "anywhere" }}>
              {b.event_title} <ExternalLink size={12} color={C.muted} style={{ verticalAlign: "-1px" }} />
            </a>
          ) : (
            <span style={{ fontWeight: 700, fontSize: 14, overflowWrap: "anywhere" }}>{b.event_title}</span>
          )}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px", marginTop: 5, fontSize: 12, color: C.muted }}>
            {b.start_datetime && <span className="cd-meta"><CalendarDays size={13} /> {fmtDate(b.start_datetime)}</span>}
            {(b.pickup_point || b.pickup_city) && <span className="cd-meta"><MapPin size={13} /> {[b.pickup_point, b.pickup_city].filter(Boolean).join(", ")}</span>}
            <span className="cd-meta"><Users size={13} /> {b.number_of_people} {b.number_of_people === 1 ? "person" : "people"}</span>
          </div>
        </div>
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 15 }}>{money(paid ? b.amount_paid ?? b.final_amount : b.final_amount)}</div>
          {b.refunded_amount > 0 && <div style={{ fontSize: 11, color: C.red, marginTop: 2 }}>−{money(b.refunded_amount)} back</div>}
        </div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        <Pill tone={tone}>{label}</Pill>
        {upcoming && <Pill tone="blue">Upcoming</Pill>}
        {b.attended === true && <Pill tone="green">Came</Pill>}
        {b.attended === false && <Pill tone="red">Didn't come</Pill>}
        {b.coupon_code && <Pill>Code {b.coupon_code}</Pill>}
        {b.source === "OFFLINE" && <Pill>Added by team{b.payment_method ? ` · ${b.payment_method.replace("_", " ").toLowerCase()}` : ""}</Pill>}
        <span style={{ fontSize: 11, color: C.muted, alignSelf: "center" }}>Booked {fmtDate(b.created_at)}</span>
      </div>
      {(b.cancel_reason || b.admin_note) && (
        <p style={{ margin: "8px 0 0", fontSize: 12, color: C.muted, overflowWrap: "anywhere" }}>
          {b.cancel_reason ? `Cancel reason: ${b.cancel_reason}` : b.admin_note}
        </p>
      )}
    </li>
  );
}

export default function CustomerDetailPage() {
  const { userId } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [showUnfinished, setShowUnfinished] = useState(false);

  useEffect(() => {
    let cancelled = false;
    API.get(`/customers/${userId}`)
      .then(({ data: d }) => {
        if (cancelled) return;
        setData(d);
        setError("");
        setNow(Date.now());
      })
      .catch((err) => { if (!cancelled) setError(errorText(err, "Couldn't load this customer.")); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [userId, reloadKey]);

  const reload = () => { setLoading(true); setReloadKey((k) => k + 1); };

  const c = data?.customer;
  const s = data?.summary || {};
  const bookings = data?.bookings || [];
  const trips = bookings.filter((b) => PAID.has(b.booking_status) || b.booking_status === "CANCELLED");
  const unfinished = bookings.filter((b) => !PAID.has(b.booking_status) && b.booking_status !== "CANCELLED");
  const enquiries = data?.enquiries || [];
  const first = (c?.first_name || "").split(" ")[0];

  return (
    <div style={{ background: C.cream, minHeight: "100vh", fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif", color: C.ink }}>
      <Navbar />
      <main style={{ padding: "clamp(16px, 3vw, 42px)", maxWidth: 1000, margin: "0 auto" }}>
        <style>{`
          .cd-btn:active { transform: scale(.97) }
          .cd-btn:disabled { opacity: .45; cursor: default }
          .cd-spin { animation: cd-spin 1s linear infinite }
          @keyframes cd-spin { to { transform: rotate(360deg) } }
          .cd-meta { display: inline-flex; align-items: center; gap: 4px; min-width: 0; overflow-wrap: anywhere }
          .cd-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px }
          .cd-grid { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); grid-template-rows: auto 1fr; grid-template-areas: "trips note" "trips enq"; gap: 14px; align-items: start }
          @media (max-width: 760px) {
            .cd-grid { grid-template-columns: minmax(0, 1fr); grid-template-rows: none; grid-template-areas: "note" "trips" "enq" }
            .cd-stats { grid-template-columns: repeat(2, minmax(0, 1fr)) }
          }
          @media (max-width: 640px) {
            .cd-contact { display: grid !important; grid-template-columns: repeat(3, 1fr) }
            .cd-contact > * { justify-content: center; padding: 11px 8px !important }
            .cd-note-actions > * { flex: 1; justify-content: center; padding: 11px 10px !important }
          }
        `}</style>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 14 }}>
          <Link to="/admin/users" style={{ display: "inline-flex", alignItems: "center", gap: 6, color: C.navy, fontSize: 13, fontWeight: 700, textDecoration: "none" }}>
            <ArrowLeft size={16} /> All customers
          </Link>
          <button className="cd-btn" onClick={reload} disabled={loading} style={btn()} aria-label="Refresh">
            <RefreshCw size={15} className={loading ? "cd-spin" : undefined} />
          </button>
        </div>

        {error && <div style={{ padding: 14, marginBottom: 16, background: C.redBg, border: `1px solid ${C.redBorder}`, borderRadius: 10, color: C.red, fontSize: 13 }}>{error}</div>}

        {!c && loading && (
          <div style={{ display: "grid", gap: 12 }}>
            {[120, 80, 220].map((h) => <div key={h} style={{ height: h, borderRadius: 14, background: C.card, opacity: 0.7 }} />)}
          </div>
        )}

        {c && (
          <div style={{ display: "grid", gap: 14 }}>
            <Card>
              <div style={{ display: "flex", gap: 14, alignItems: "center", minWidth: 0 }}>
                <span style={{ width: 52, height: 52, borderRadius: "50%", background: C.blueBg, color: C.blue, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 18, flexShrink: 0 }}>
                  {fullName(c).split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase()}
                </span>
                <div style={{ minWidth: 0 }}>
                  <h1 style={{ margin: 0, fontSize: "clamp(20px,3.4vw,28px)", fontWeight: 700, overflowWrap: "anywhere" }}>{fullName(c)}</h1>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px", marginTop: 4, fontSize: 13, color: C.muted }}>
                    <span>{c.phone}</span>
                    {c.email && <span style={{ overflowWrap: "anywhere" }}>{c.email}</span>}
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 12 }}>
                {!c.is_active && <Pill tone="red">Blocked</Pill>}
                {c.is_verified && <Pill tone="green">Email verified</Pill>}
                {c.gender && c.gender !== "Prefer not to say" && <Pill>{c.gender}</Pill>}
                <Pill>Joined {fmtDate(c.created_at)}</Pill>
                {c.last_login && <Pill>Last login {fmtDate(c.last_login)}</Pill>}
              </div>
              <div className="cd-contact" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
                <a className="cd-btn" href={`tel:${c.phone}`} style={{ ...btn(), textDecoration: "none" }}><Phone size={14} /> Call</a>
                <a className="cd-btn" href={`https://wa.me/${waNumber(c.phone)}?text=${encodeURIComponent(`Hi${first ? ` ${first}` : ""}, this is Living The Adventure.`)}`} target="_blank" rel="noreferrer" style={{ ...btn(), textDecoration: "none" }}><MessageCircle size={14} /> WhatsApp</a>
                {c.email
                  ? <a className="cd-btn" href={`mailto:${c.email}`} style={{ ...btn(), textDecoration: "none" }}><Mail size={14} /> Email</a>
                  : <span className="cd-btn" style={{ ...btn(), opacity: 0.45, cursor: "default" }}><Mail size={14} /> No email</span>}
              </div>
            </Card>

            <div className="cd-stats">
              <Stat label="Trips done" value={s.trips_done ?? 0} hint={s.no_shows ? `${s.no_shows} didn't come` : null} />
              <Stat label="Upcoming" value={s.upcoming ?? 0} tone={s.upcoming ? "blue" : undefined} />
              <Stat label="Total paid" value={money(s.net_spent)} hint={s.refunded ? `${money(s.refunded)} refunded` : null} />
              <Stat label="Payment not finished" value={s.unfinished_payments ?? 0} tone={s.unfinished_payments ? "amber" : undefined} />
            </div>

            <div className="cd-grid">
              <Card style={{ gridArea: "trips" }}>
                <SectionTitle icon={CalendarDays}>Trips</SectionTitle>
                {trips.length === 0 ? (
                  <p style={{ margin: 0, fontSize: 13, color: C.muted }}>No paid trips yet.</p>
                ) : (
                  <ul style={{ margin: "0 0 -14px", padding: 0 }}>
                    {trips.map((b) => <BookingRow key={b.booking_id} b={b} now={now} />)}
                  </ul>
                )}

                {unfinished.length > 0 && (
                  <div style={{ marginTop: 18 }}>
                    <button className="cd-btn" style={{ ...btn(), width: "100%", justifyContent: "space-between", color: C.amber }} onClick={() => setShowUnfinished((v) => !v)}>
                      <span>Tried to pay but didn't finish ({unfinished.length})</span>
                      <span>{showUnfinished ? "Hide" : "Show"}</span>
                    </button>
                    {showUnfinished && (
                      <ul style={{ margin: "4px 0 -14px", padding: 0 }}>
                        {unfinished.map((b) => <BookingRow key={b.booking_id} b={b} now={now} />)}
                      </ul>
                    )}
                  </div>
                )}
              </Card>

              <div style={{ gridArea: "note", minWidth: 0 }}>
                <NoteCard
                  key={`${data.note.at || ""}`}
                  userId={c.user_id}
                  note={data.note}
                  onSaved={(note) => setData((d) => ({ ...d, note }))}
                />
              </div>

              <Card style={{ gridArea: "enq" }}>
                  <SectionTitle
                    icon={Inbox}
                    right={enquiries.length > 0 && <Link to="/admin/enquiries" style={{ fontSize: 12, fontWeight: 700, color: C.navy, textDecoration: "none" }}>Open inbox</Link>}
                  >
                    Enquiries
                  </SectionTitle>
                  {enquiries.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 13, color: C.muted }}>No enquiries from this customer.</p>
                  ) : (
                    <ul style={{ margin: 0, padding: 0, display: "grid", gap: 10 }}>
                      {enquiries.map((e) => (
                        <li key={e.id} style={{ listStyle: "none", minWidth: 0 }}>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                            <Pill tone={e.kind === "INTEREST" ? "blue" : "muted"}>{e.kind === "INTEREST" ? "Interested" : "Contact form"}</Pill>
                            <span style={{ fontSize: 11, color: C.muted }}>{fmtDate(e.created_at)} · {e.status.toLowerCase()}</span>
                          </div>
                          <p style={{ margin: "5px 0 0", fontSize: 13, overflowWrap: "anywhere" }}>
                            {e.kind === "INTEREST" ? e.event_title : (e.subject || e.message)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
              </Card>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
