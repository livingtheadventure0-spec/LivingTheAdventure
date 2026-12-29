import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Check, ChevronDown, Copy, Eye, EyeOff, Pause, Pencil, Play, Plus, RefreshCw, Search, Shuffle, TicketPercent, Trash2, Users, X,
} from "lucide-react";
import API from "../api";
import Navbar from "../components/Navbar/NavBar";
import { Dialog, Field } from "../components/AdminDialog";
import { btn, errorText, inputStyle } from "../components/adminUi";

/**
 * Coupon codes customers type at checkout (e.g. MONSOON10).
 * Each code shows its offer, its rules, how often it was used (paid bookings),
 * how much money it took off and who used it last.
 * Backend: Backend/coupons/api.py
 */

const C = {
  cream: "var(--bk-cream)", card: "var(--bk-card)", navy: "var(--bk-navy)", ink: "var(--bk-ink)",
  border: "var(--bk-border)", muted: "var(--bk-muted)", soft: "var(--bk-soft)", track: "var(--bk-track)",
  green: "var(--bk-green)", greenBg: "var(--bk-green-bg)", amber: "var(--bk-amber)", amberBg: "var(--bk-amber-bg)",
  red: "var(--bk-red)", redBg: "var(--bk-red-bg)", redBorder: "var(--bk-red-border)", blue: "var(--bk-blue)", blueBg: "var(--bk-blue-bg)",
};

const STATUS = {
  active: { label: "Live", color: C.green, bg: C.greenBg },
  scheduled: { label: "Starts later", color: C.blue, bg: C.blueBg },
  paused: { label: "Paused", color: C.muted, bg: C.track },
  expired: { label: "Ended", color: C.muted, bg: C.track },
  used_up: { label: "All used", color: C.amber, bg: C.amberBg },
};

const TABS = [
  ["all", "All"],
  ["live", "Live"],
  ["paused", "Paused"],
  ["ended", "Ended"],
];

function tabOf(status) {
  if (status === "active" || status === "scheduled") return "live";
  if (status === "paused") return "paused";
  return "ended";
}

// Who can use a code (Backend/coupons/service.py AUDIENCES).
const AUDIENCES = [
  ["everyone", "Everyone", "Anyone who has the code."],
  ["booked_events", "Booked these trips", "Customers with a paid booking on the trips you pick."],
  ["reviewed", "Wrote a review", "Customers who left a trip review."],
  ["past_customers", "Past customers", "Anyone with at least one paid booking."],
  ["new_customers", "New customers", "People who haven't paid for a trip yet."],
  ["selected", "Chosen customers", "Only the customers you add."],
];

const rupees = (n) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;

function day(value) {
  if (!value) return "";
  const d = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function whenText(c) {
  if (c.starts_on && c.ends_on) return `${day(c.starts_on)} – ${day(c.ends_on)}`;
  if (c.ends_on) return `Until ${day(c.ends_on)}`;
  if (c.starts_on) return `From ${day(c.starts_on)}, no end date`;
  return "No end date";
}

function offerText(type, value, max) {
  const v = Number(value);
  if (!v) return "";
  if (type === "percentage") return `${v}% off${Number(max) > 0 ? ` (up to ${rupees(max)})` : ""}`;
  return `${rupees(v)} off`;
}

function rulesText(c) {
  const parts = [];
  parts.push(c.event_ids?.length ? (c.event_ids.length === 1 ? c.event_titles?.[0] || "1 trip" : `${c.event_ids.length} trips`) : "All trips");
  if (c.min_people) parts.push(`${c.min_people}+ people`);
  if (c.min_amount) parts.push(`Booking ${rupees(c.min_amount)}+`);
  parts.push(c.per_customer ? (c.per_customer === 1 ? "Once per customer" : `${c.per_customer}× per customer`) : "No limit per customer");
  return parts;
}

function audienceText(c) {
  const a = c.audience || "everyone";
  if (a === "b2b") return c.client_name ? `Only ${c.client_name}` : "Travel partner (removed or off)";
  if (a === "booked_events") {
    const n = c.audience_event_ids?.length || 0;
    return n === 1 ? `Booked ${c.audience_event_titles?.[0] || "1 trip"}` : `Booked one of ${n} trips`;
  }
  if (a === "selected") {
    const n = c.audience_user_ids?.length || 0;
    return `${n} chosen ${n === 1 ? "customer" : "customers"}`;
  }
  return (AUDIENCES.find(([id]) => id === a) || AUDIENCES[0])[1];
}

function randomCode() {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "LTA";
  for (let i = 0; i < 5; i += 1) out += letters[Math.floor(Math.random() * letters.length)];
  return out;
}

export default function CouponsPage() {
  const [data, setData] = useState({ coupons: [], trips: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [tab, setTab] = useState("all");
  // Opened from the admin search with ?q=...: start with that search.
  const [searchParams] = useSearchParams();
  const urlQ = searchParams.get("q") || "";
  const [seenQ, setSeenQ] = useState(urlQ);
  const [search, setSearch] = useState(urlQ);

  if (seenQ !== urlQ) {
    setSeenQ(urlQ);
    setSearch(urlQ);
    if (urlQ) setTab("all");
  }
  const [editing, setEditing] = useState(null); // null = closed, {} = new, coupon = edit

  useEffect(() => {
    let cancelled = false;
    API.get("/coupons")
      .then(({ data: d }) => { if (!cancelled) { setData({ coupons: d.coupons || [], trips: d.trips || [] }); setError(""); } })
      .catch((err) => { if (!cancelled) setError(errorText(err, "Couldn't load coupon codes.")); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [reloadKey]);

  const reload = () => { setLoading(true); setReloadKey((k) => k + 1); };
  const { coupons, trips } = data;

  const counts = useMemo(() => {
    const out = { all: coupons.length, live: 0, paused: 0, ended: 0 };
    coupons.forEach((c) => { out[tabOf(c.status)] += 1; });
    return out;
  }, [coupons]);

  const totals = useMemo(() => coupons.reduce((t, c) => ({
    uses: t.uses + (c.uses || 0),
    off: t.off + (c.discount_given || 0),
    revenue: t.revenue + (c.revenue || 0),
  }), { uses: 0, off: 0, revenue: 0 }), [coupons]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return coupons
      .filter((c) => tab === "all" || tabOf(c.status) === tab)
      .filter((c) => !q || [c.code, c.description, ...(c.event_titles || [])].some((v) => String(v || "").toLowerCase().includes(q)));
  }, [coupons, tab, search]);

  const replace = (updated) => setData((d) => ({ ...d, coupons: d.coupons.map((c) => (c.id === updated.id ? updated : c)) }));

  return (
    <div style={{ background: C.cream, minHeight: "100vh", fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif", color: C.ink }}>
      <Navbar />
      <main style={{ padding: "clamp(16px, 3vw, 42px)", maxWidth: 1200, margin: "0 auto" }}>
        <style>{`
          .cp-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 18px }
          .cp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(340px, 100%), 1fr)); gap: 14px }
          .cp-btn:active { transform: scale(.97) }
          .cp-spin { animation: cp-spin 1s linear infinite }
          @keyframes cp-spin { to { transform: rotate(360deg) } }
          @media (max-width: 760px) { .cp-stats { grid-template-columns: repeat(2, minmax(0, 1fr)) } }
          @media (max-width: 640px) {
            .cp-grid { grid-template-columns: minmax(0, 1fr) }
            .cp-hide-sm { display: none }
            .cp-actions { display: grid !important; grid-template-columns: 1fr 1fr }
            .cp-actions > * { justify-content: center; padding: 11px 10px !important }
            .cp-tabs { width: 100%; display: grid !important; grid-template-columns: repeat(4, minmax(0, 1fr)) }
            .cp-tabs > button { padding: 9px 4px !important }
          }
        `}</style>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 12, marginBottom: 18 }}>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: "clamp(26px,4vw,38px)", margin: 0, fontWeight: 600 }}>Coupon codes</h1>
            <p style={{ color: C.muted, margin: "8px 0 0", fontSize: 13, lineHeight: 1.5, maxWidth: 620 }}>
              Codes customers type at checkout for money off. A code counts as used once the booking is paid.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
            <button className="cp-btn" onClick={reload} disabled={loading} style={btn()} aria-label="Refresh">
              <RefreshCw size={15} className={loading ? "cp-spin" : undefined} />
            </button>
            <button className="cp-btn" onClick={() => setEditing({})} style={{ ...btn("primary"), padding: "9px 14px" }}>
              <Plus size={15} /> New<span className="cp-hide-sm">&nbsp;code</span>
            </button>
          </div>
        </div>

        {error && <div style={{ padding: 14, marginBottom: 16, background: C.redBg, border: `1px solid ${C.redBorder}`, borderRadius: 10, color: C.red, fontSize: 13 }}>{error}</div>}

        {coupons.length > 0 && (
          <div className="cp-stats">
            <Stat label="Live codes" value={counts.live} />
            <Stat label="Times used" value={totals.uses} />
            <Stat label="Money taken off" value={rupees(totals.off)} />
            <Stat label="Paid with a code" value={rupees(totals.revenue)} />
          </div>
        )}

        {coupons.length > 0 && (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 16 }}>
            <div style={{ position: "relative", flex: "1 1 240px", minWidth: 0 }}>
              <Search size={15} style={{ position: "absolute", left: 12, top: 13, color: C.muted }} />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search code, note or trip" aria-label="Search coupon codes" style={{ ...inputStyle, paddingLeft: 36, fontSize: 16 }} />
            </div>
            <div role="tablist" className="cp-tabs" style={{ display: "flex", gap: 6 }}>
              {TABS.map(([id, label]) => (
                <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                  style={{ border: `1px solid ${tab === id ? C.navy : C.border}`, background: tab === id ? "var(--bk-primary)" : C.card, color: tab === id ? C.cream : C.ink, borderRadius: 999, padding: "8px 14px", fontSize: 12, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
                  {label} {counts[id]}
                </button>
              ))}
            </div>
          </div>
        )}

        {loading && coupons.length === 0 ? (
          <Empty>Loading coupon codes…</Empty>
        ) : coupons.length === 0 && !error ? (
          <Empty>
            <TicketPercent size={30} style={{ color: C.muted }} />
            <div style={{ fontWeight: 700, color: C.ink, margin: "10px 0 4px" }}>No coupon codes yet</div>
            <div style={{ maxWidth: 380, lineHeight: 1.5 }}>Make a code like MONSOON10 for an offer, an influencer or a returning customer.</div>
            <button onClick={() => setEditing({})} style={{ ...btn("primary"), marginTop: 14 }}><Plus size={14} /> New code</button>
          </Empty>
        ) : shown.length === 0 ? (
          <Empty>{search ? "No code matches your search." : "No codes here."}</Empty>
        ) : (
          <div className="cp-grid">
            {shown.map((c) => <CouponCard key={c.id} coupon={c} onEdit={() => setEditing(c)} onChanged={replace} />)}
          </div>
        )}
      </main>

      {editing && (
        <CouponForm
          coupon={editing}
          trips={trips}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); reload(); }}
        />
      )}
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div style={{ minWidth: 0, background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: "14px 16px" }}>
      <div style={{ fontSize: 12, color: C.muted }}>{label}</div>
      <div style={{ fontSize: "clamp(20px, 3vw, 26px)", fontWeight: 600, color: C.navy, marginTop: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{value}</div>
    </div>
  );
}

function CouponCard({ coupon: c, onEdit, onChanged }) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const st = STATUS[c.status] || STATUS.active;
  const dim = c.status === "paused" || c.status === "expired";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(c.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard blocked: the code is on screen anyway */ }
  };

  const toggle = async () => {
    setBusy(true);
    setError("");
    try {
      const { data } = await API.patch(`/coupons/${c.id}`, { is_active: !c.is_active });
      onChanged(data);
    } catch (err) {
      setError(errorText(err, "Couldn't change it."));
    } finally {
      setBusy(false);
    }
  };

  const pct = c.max_uses ? Math.min(100, Math.round((c.uses / c.max_uses) * 100)) : 0;

  return (
    <article style={{ minWidth: 0, background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "start" }}>
        <div style={{ minWidth: 0, flex: 1, opacity: dim ? 0.65 : 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <button onClick={copy} title="Copy code" aria-label={`Copy ${c.code}`}
              style={{ display: "inline-flex", alignItems: "center", gap: 8, maxWidth: "100%", border: `1.5px dashed ${C.navy}`, background: C.blueBg, color: C.navy, borderRadius: 8, padding: "5px 10px", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 16, fontWeight: 700, letterSpacing: ".04em", cursor: "pointer" }}>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.code}</span>
              {copied ? <Check size={14} /> : <Copy size={14} />}
            </button>
            <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 9px", borderRadius: 999, background: st.bg, color: st.color, whiteSpace: "nowrap" }}>{st.label}</span>
          </div>
          <div style={{ fontSize: 20, fontWeight: 600, color: C.ink, marginTop: 10 }}>{c.offer}</div>
          {c.description && <div style={{ fontSize: 12, color: C.muted, marginTop: 3, overflowWrap: "anywhere" }}>{c.description}</div>}
        </div>
        {c.audience === "b2b"
          ? <Link to="/admin/vendors" title="Change it on the Vendors & Partners page" aria-label={`Change ${c.code} on the Vendors & Partners page`} style={{ ...btn(), padding: 8 }}><Pencil size={14} /></Link>
          : <button onClick={onEdit} aria-label={`Edit ${c.code}`} style={{ ...btn(), padding: 8 }}><Pencil size={14} /></button>}
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {rulesText(c).map((r) => (
          <span key={r} style={{ fontSize: 11, padding: "4px 8px", borderRadius: 7, background: C.soft, border: `1px solid ${C.border}`, color: C.ink, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r}</span>
        ))}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, fontSize: 12 }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 8px", borderRadius: 7, background: C.blueBg, color: C.navy, fontWeight: 700, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          <Users size={12} /> {audienceText(c)}
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 8px", borderRadius: 7, background: c.show_to_customers ? C.greenBg : C.track, color: c.show_to_customers ? C.green : C.muted, fontWeight: 700, whiteSpace: "nowrap" }}>
          {c.show_to_customers ? <><Eye size={12} /> Shown on website</> : <><EyeOff size={12} /> Hidden: share the code</>}
        </span>
      </div>
      <div style={{ fontSize: 12, color: c.status === "expired" ? C.red : C.muted }}>{whenText(c)}</div>

      <div style={{ background: C.soft, borderRadius: 10, padding: "10px 12px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13 }}>
          <strong style={{ color: C.ink }}>{c.max_uses ? `${c.uses} of ${c.max_uses} used` : c.uses ? `Used ${c.uses} ${c.uses === 1 ? "time" : "times"}` : "Not used yet"}</strong>
          {c.uses > 0 && <span style={{ color: C.muted }}>{c.people} {c.people === 1 ? "person" : "people"}</span>}
        </div>
        {c.max_uses ? (
          <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Uses" style={{ height: 6, background: C.track, borderRadius: 99, marginTop: 8, overflow: "hidden" }}>
            <div style={{ width: `${Math.max(pct, c.uses ? 4 : 0)}%`, height: "100%", borderRadius: 99, background: pct >= 100 ? C.amber : C.navy }} />
          </div>
        ) : null}
        {c.uses > 0 && (
          <div style={{ fontSize: 12, color: C.muted, marginTop: 6 }}>
            {rupees(c.discount_given)} taken off · {rupees(c.revenue)} paid
          </div>
        )}
        {c.recent?.length > 0 && (
          <>
            <button onClick={() => setOpen((v) => !v)} aria-expanded={open}
              style={{ display: "inline-flex", alignItems: "center", gap: 4, border: 0, background: "transparent", color: C.blue, fontSize: 12, fontWeight: 700, cursor: "pointer", padding: "8px 0 0" }}>
              <Users size={13} /> Who used it <ChevronDown size={13} style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform .15s" }} />
            </button>
            {open && (
              <ul style={{ listStyle: "none", margin: "6px 0 0", padding: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 6 }}>
                {c.recent.map((u) => (
                  <li key={u.booking_id} style={{ minWidth: 0, fontSize: 12, display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      <Link to={`/admin/users/${u.user_id}`} style={{ color: C.navy, fontWeight: 700 }}>{u.name}</Link>
                      <span style={{ color: C.muted }}> · {u.event_title}</span>
                    </span>
                    <span style={{ flexShrink: 0, color: C.muted }}>−{rupees(u.discount)}</span>
                  </li>
                ))}
                {c.uses > c.recent.length && <li style={{ fontSize: 11, color: C.muted }}>…and {c.uses - c.recent.length} more</li>}
              </ul>
            )}
          </>
        )}
      </div>

      {error && <div style={{ fontSize: 12, color: C.red }}>{error}</div>}

      <div className="cp-actions" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: "auto" }}>
        <button className="cp-btn" onClick={copy} style={btn()}>{copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy code"}</button>
        <button className="cp-btn" onClick={toggle} disabled={busy} style={btn()}>
          {c.is_active ? <><Pause size={13} /> Pause</> : <><Play size={13} /> Turn on</>}
        </button>
      </div>
    </article>
  );
}

const EMPTY = {
  code: "", description: "", discount_type: "percentage", value: "", max_discount: "",
  min_people: "", min_amount: "", event_ids: [], starts_on: "", ends_on: "", max_uses: "", per_customer: "1", is_active: true,
  audience: "everyone", audience_event_ids: [], audience_user_ids: [], show_to_customers: false,
};

function toForm(c) {
  if (!c.id) return { ...EMPTY, code: randomCode() };
  const s = (v) => (v === null || v === undefined ? "" : String(v));
  return {
    code: c.code, description: s(c.description), discount_type: c.discount_type, value: s(c.value), max_discount: s(c.max_discount),
    min_people: s(c.min_people), min_amount: s(c.min_amount), event_ids: c.event_ids || [], starts_on: s(c.starts_on).slice(0, 10),
    ends_on: s(c.ends_on).slice(0, 10), max_uses: s(c.max_uses), per_customer: c.per_customer ? String(c.per_customer) : "", is_active: c.is_active,
    audience: c.audience || "everyone", audience_event_ids: c.audience_event_ids || [], audience_user_ids: c.audience_user_ids || [],
    show_to_customers: !!c.show_to_customers,
  };
}

function CouponForm({ coupon, trips, onClose, onSaved }) {
  const isNew = !coupon.id;
  const [form, setForm] = useState(() => toForm(coupon));
  const [allTrips, setAllTrips] = useState(() => !(coupon.event_ids || []).length);
  const [tripSearch, setTripSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const used = (coupon.uses || 0) > 0;
  const pct = form.discount_type === "percentage";

  const num = (v) => (String(v).trim() === "" ? null : Number(v));
  const codeOk = /^[A-Z0-9_-]{3,30}$/.test(form.code);
  const valueOk = Number(form.value) > 0 && (!pct || Number(form.value) <= 100);
  const tripsOk = allTrips || form.event_ids.length > 0;
  const datesOk = !form.starts_on || !form.ends_on || form.ends_on >= form.starts_on;
  const audienceOk = (form.audience !== "booked_events" || form.audience_event_ids.length > 0)
    && (form.audience !== "selected" || form.audience_user_ids.length > 0);

  const shownTrips = useMemo(() => {
    const q = tripSearch.trim().toLowerCase();
    return trips.filter((t) => !q || t.title.toLowerCase().includes(q));
  }, [trips, tripSearch]);

  const toggleTrip = (id) => set("event_ids", form.event_ids.includes(id) ? form.event_ids.filter((x) => x !== id) : [...form.event_ids, id]);

  const save = async () => {
    setBusy(true);
    setError("");
    const body = {
      code: form.code,
      description: form.description,
      discount_type: form.discount_type,
      value: Number(form.value),
      max_discount: pct ? num(form.max_discount) : null,
      min_people: num(form.min_people),
      min_amount: num(form.min_amount),
      event_ids: allTrips ? [] : form.event_ids,
      starts_on: form.starts_on || null,
      ends_on: form.ends_on || null,
      max_uses: num(form.max_uses),
      per_customer: num(form.per_customer),
      is_active: form.is_active,
      audience: form.audience,
      audience_event_ids: form.audience === "booked_events" ? form.audience_event_ids : [],
      audience_user_ids: form.audience === "selected" ? form.audience_user_ids : [],
      show_to_customers: form.show_to_customers,
    };
    try {
      if (isNew) await API.post("/coupons", body);
      else await API.put(`/coupons/${coupon.id}`, body);
      onSaved();
    } catch (err) {
      setError(errorText(err, "Couldn't save."));
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await API.delete(`/coupons/${coupon.id}`);
      onSaved();
    } catch (err) {
      setError(errorText(err, "Couldn't delete."));
      setBusy(false);
    }
  };

  const offer = offerText(form.discount_type, form.value, form.max_discount);
  const segment = (active) => ({
    flex: 1, padding: "10px 12px", fontSize: 13, fontWeight: 700, cursor: "pointer", borderRadius: 8,
    border: `1px solid ${active ? C.navy : C.border}`, background: active ? C.blueBg : C.card, color: active ? C.navy : C.ink,
  });

  return (
    <Dialog title={isNew ? "New coupon code" : `Edit ${coupon.code}`} onClose={onClose} wide>
      <div className="cp-form" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 6 }}>
        <Field label={used ? "Code (can't change: already used)" : "Code customers type"} full>
          <div style={{ display: "flex", gap: 8 }}>
            <input value={form.code} disabled={used} onChange={(e) => set("code", e.target.value.toUpperCase().replace(/\s+/g, ""))} maxLength={30}
              autoCapitalize="characters" spellCheck={false}
              style={{ ...inputStyle, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontWeight: 700, letterSpacing: ".04em", fontSize: 16 }} />
            {!used && (
              <button type="button" onClick={() => set("code", randomCode())} title="Make a random code" aria-label="Make a random code" style={{ ...btn(), flexShrink: 0 }}>
                <Shuffle size={14} />
              </button>
            )}
          </div>
          {form.code && !codeOk && <span style={{ display: "block", fontSize: 11, color: C.red, marginTop: 4 }}>3–30 letters or numbers (- and _ are fine).</span>}
        </Field>

        <div style={{ gridColumn: "1 / -1" }}>
          <span style={{ display: "block", fontSize: 11, color: C.muted, marginBottom: 6 }}>Discount</span>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" onClick={() => set("discount_type", "percentage")} style={segment(pct)} aria-pressed={pct}>% off</button>
            <button type="button" onClick={() => set("discount_type", "fixed")} style={segment(!pct)} aria-pressed={!pct}>₹ off</button>
          </div>
        </div>
        <Field label={pct ? "Percent off" : "Rupees off (whole booking)"}>
          <input value={form.value} onChange={(e) => set("value", e.target.value)} inputMode="decimal" type="number" min="1" max={pct ? 100 : undefined} placeholder={pct ? "e.g. 10" : "e.g. 500"} style={{ ...inputStyle, fontSize: 16 }} />
        </Field>
        {pct ? (
          <Field label="Most it can take off, ₹ (optional)">
            <input value={form.max_discount} onChange={(e) => set("max_discount", e.target.value)} inputMode="decimal" type="number" min="1" placeholder="No limit" style={{ ...inputStyle, fontSize: 16 }} />
          </Field>
        ) : <div className="cp-hide-sm" />}

        <Field label="Note for the team (optional)" full>
          <input value={form.description} onChange={(e) => set("description", e.target.value)} maxLength={500} placeholder="e.g. Instagram Diwali offer, or for Rahul's friends" style={{ ...inputStyle, fontSize: 16 }} />
        </Field>

        <div style={{ gridColumn: "1 / -1", fontSize: 13, fontWeight: 700, color: C.navy, marginTop: 6, paddingTop: 12, borderTop: `1px dashed ${C.border}` }}>Rules (all optional)</div>

        <Field label="First day">
          <input type="date" value={form.starts_on} onChange={(e) => set("starts_on", e.target.value)} style={{ ...inputStyle, fontSize: 16 }} />
        </Field>
        <Field label="Last day">
          <input type="date" value={form.ends_on} min={form.starts_on || undefined} onChange={(e) => set("ends_on", e.target.value)} style={{ ...inputStyle, fontSize: 16 }} />
          {!datesOk && <span style={{ display: "block", fontSize: 11, color: C.red, marginTop: 4 }}>The last day is before the first day.</span>}
        </Field>
        <Field label="How many bookings in total">
          <input value={form.max_uses} onChange={(e) => set("max_uses", e.target.value)} inputMode="numeric" type="number" min="1" placeholder="No limit" style={{ ...inputStyle, fontSize: 16 }} />
        </Field>
        <Field label="Each customer can use it">
          <select value={form.per_customer} onChange={(e) => set("per_customer", e.target.value)} style={{ ...inputStyle, fontSize: 16 }}>
            <option value="1">Once</option>
            <option value="2">2 times</option>
            <option value="3">3 times</option>
            <option value="">No limit</option>
          </select>
        </Field>
        <Field label="At least this many people">
          <input value={form.min_people} onChange={(e) => set("min_people", e.target.value)} inputMode="numeric" type="number" min="1" max="20" placeholder="Any" style={{ ...inputStyle, fontSize: 16 }} />
        </Field>
        <Field label="Booking at least, ₹">
          <input value={form.min_amount} onChange={(e) => set("min_amount", e.target.value)} inputMode="decimal" type="number" min="1" placeholder="Any amount" style={{ ...inputStyle, fontSize: 16 }} />
        </Field>

        <div style={{ gridColumn: "1 / -1" }}>
          <span style={{ display: "block", fontSize: 11, color: C.muted, marginBottom: 6 }}>Works on</span>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" onClick={() => setAllTrips(true)} style={segment(allTrips)} aria-pressed={allTrips}>All trips</button>
            <button type="button" onClick={() => setAllTrips(false)} style={segment(!allTrips)} aria-pressed={!allTrips}>Only some trips</button>
          </div>
          {!allTrips && (
            <div style={{ marginTop: 8, border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden" }}>
              <div style={{ position: "relative", borderBottom: `1px solid ${C.border}` }}>
                <Search size={14} style={{ position: "absolute", left: 11, top: 13, color: C.muted }} />
                <input value={tripSearch} onChange={(e) => setTripSearch(e.target.value)} placeholder="Find a trip" aria-label="Find a trip" style={{ ...inputStyle, border: 0, borderRadius: 0, paddingLeft: 32, fontSize: 16 }} />
              </div>
              <div style={{ maxHeight: 200, overflowY: "auto", padding: 4 }}>
                {shownTrips.length === 0 && <div style={{ padding: 10, fontSize: 12, color: C.muted }}>No trip found.</div>}
                {shownTrips.map((t) => (
                  <label key={t.event_id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "9px 8px", fontSize: 13, borderRadius: 7, cursor: "pointer", background: form.event_ids.includes(t.event_id) ? C.blueBg : "transparent" }}>
                    <input type="checkbox" checked={form.event_ids.includes(t.event_id)} onChange={() => toggleTrip(t.event_id)} />
                    <span style={{ minWidth: 0, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.title}</span>
                  </label>
                ))}
              </div>
              <div style={{ padding: "7px 11px", fontSize: 11, color: form.event_ids.length ? C.muted : C.red, borderTop: `1px solid ${C.border}` }}>
                {form.event_ids.length ? `${form.event_ids.length} ${form.event_ids.length === 1 ? "trip" : "trips"} chosen` : "Choose at least one trip"}
              </div>
            </div>
          )}
        </div>
      </div>

      <AudiencePicker form={form} set={set} trips={trips} segment={segment} />

      {offer && (
        <p style={{ fontSize: 13, background: C.greenBg, color: C.ink, borderRadius: 10, padding: "10px 12px", margin: "14px 0 0", lineHeight: 1.5 }}>
          Customers who type <strong style={{ fontFamily: "ui-monospace, monospace" }}>{form.code || "…"}</strong> get <strong>{offer}</strong>
          {allTrips ? " on any trip" : " on the chosen trips"}, after any group discount.
          {form.show_to_customers && " It shows in their Profile and at checkout."}
        </p>
      )}

      {!isNew && (
        <label style={{ display: "flex", gap: 10, alignItems: "start", fontSize: 13, marginTop: 14 }}>
          <input type="checkbox" checked={form.is_active} onChange={(e) => set("is_active", e.target.checked)} style={{ marginTop: 3 }} />
          <span>Turned on<span style={{ display: "block", fontSize: 11, color: C.muted }}>Paused codes stop working at checkout straight away.</span></span>
        </label>
      )}

      {error && <p style={{ fontSize: 12, color: C.red, margin: "12px 0 0" }}>{error}</p>}

      {!isNew && !used && (
        <div style={{ marginTop: 16, paddingTop: 12, borderTop: `1px dashed ${C.border}` }}>
          {confirmDelete ? (
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12 }}>
              <span style={{ color: C.red }}>Delete {coupon.code}? Nobody has used it yet.</span>
              <button onClick={remove} disabled={busy} style={btn("dangerSolid")}>Delete</button>
              <button onClick={() => setConfirmDelete(false)} style={btn()}>Keep</button>
            </div>
          ) : (
            <button onClick={() => setConfirmDelete(true)} style={{ ...btn(), color: C.red, border: 0, background: "transparent", padding: 0 }}><Trash2 size={13} /> Delete code</button>
          )}
        </div>
      )}

      <div className="bk-dialog-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
        <button onClick={onClose} style={btn()}>Close</button>
        <button onClick={save} disabled={busy || !codeOk || !valueOk || !tripsOk || !datesOk || !audienceOk} style={btn("primary")}>
          {busy ? "Saving…" : isNew ? "Make code" : "Save"}
        </button>
      </div>
      <style>{"@media(max-width:560px){.cp-form{grid-template-columns:minmax(0,1fr)!important}.cp-form .cp-hide-sm{display:none}}"}</style>
    </Dialog>
  );
}

/** "Who can use it" + "Show it to them": the audience part of the coupon form. */
function AudiencePicker({ form, set, trips, segment }) {
  const [tripSearch, setTripSearch] = useState("");
  const [count, setCount] = useState(null); // {count, label} from the backend
  const a = form.audience;
  const eventKey = form.audience_event_ids.join(",");
  const userKey = form.audience_user_ids.join(",");

  // How many customers this reaches (debounced; "everyone" needs no call).
  useEffect(() => {
    if (a === "everyone") return undefined;
    let cancelled = false;
    const t = setTimeout(() => {
      API.post("/coupons/audience-count", {
        audience: a,
        audience_event_ids: eventKey ? eventKey.split(",") : [],
        audience_user_ids: userKey ? userKey.split(",") : [],
      })
        .then(({ data }) => { if (!cancelled) setCount(data); })
        .catch(() => { if (!cancelled) setCount(null); });
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [a, eventKey, userKey]);

  const shownTrips = useMemo(() => {
    const q = tripSearch.trim().toLowerCase();
    return trips.filter((t) => !q || t.title.toLowerCase().includes(q));
  }, [trips, tripSearch]);
  const toggleTrip = (id) => set("audience_event_ids", form.audience_event_ids.includes(id)
    ? form.audience_event_ids.filter((x) => x !== id) : [...form.audience_event_ids, id]);

  const hint = (AUDIENCES.find(([id]) => id === a) || AUDIENCES[0])[2];
  const n = a === "everyone" ? null : count?.count;

  return (
    <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px dashed ${C.border}` }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: C.navy, marginBottom: 8 }}>Who can use it</div>
      <div className="cp-aud" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6 }}>
        {AUDIENCES.map(([id, label]) => (
          <button key={id} type="button" onClick={() => set("audience", id)} aria-pressed={a === id} style={{ ...segment(a === id), padding: "9px 8px", fontSize: 12 }}>
            {label}
          </button>
        ))}
      </div>
      <div style={{ fontSize: 12, color: C.muted, marginTop: 6 }}>
        {hint}
        {n !== null && n !== undefined && <strong style={{ color: C.navy }}> · {n} {n === 1 ? "customer" : "customers"} right now</strong>}
      </div>

      {a === "booked_events" && (
        <div style={{ marginTop: 8, border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden" }}>
          <div style={{ position: "relative", borderBottom: `1px solid ${C.border}` }}>
            <Search size={14} style={{ position: "absolute", left: 11, top: 13, color: C.muted }} />
            <input value={tripSearch} onChange={(e) => setTripSearch(e.target.value)} placeholder="Find a trip they booked" aria-label="Find a trip they booked" style={{ ...inputStyle, border: 0, borderRadius: 0, paddingLeft: 32, fontSize: 16 }} />
          </div>
          <div style={{ maxHeight: 180, overflowY: "auto", padding: 4 }}>
            {shownTrips.length === 0 && <div style={{ padding: 10, fontSize: 12, color: C.muted }}>No trip found.</div>}
            {shownTrips.map((t) => (
              <label key={t.event_id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "9px 8px", fontSize: 13, borderRadius: 7, cursor: "pointer", background: form.audience_event_ids.includes(t.event_id) ? C.blueBg : "transparent" }}>
                <input type="checkbox" checked={form.audience_event_ids.includes(t.event_id)} onChange={() => toggleTrip(t.event_id)} />
                <span style={{ minWidth: 0, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.title}</span>
              </label>
            ))}
          </div>
          <div style={{ padding: "7px 11px", fontSize: 11, color: form.audience_event_ids.length ? C.muted : C.red, borderTop: `1px solid ${C.border}` }}>
            {form.audience_event_ids.length ? `${form.audience_event_ids.length} ${form.audience_event_ids.length === 1 ? "trip" : "trips"} chosen` : "Choose at least one trip"}
          </div>
        </div>
      )}

      {a === "selected" && (
        <CustomerPicker ids={form.audience_user_ids} onChange={(ids) => set("audience_user_ids", ids)} />
      )}

      <label style={{ display: "flex", gap: 10, alignItems: "start", fontSize: 13, marginTop: 12, padding: "10px 12px", borderRadius: 10, background: form.show_to_customers ? C.greenBg : C.soft, cursor: "pointer" }}>
        <input type="checkbox" checked={form.show_to_customers} onChange={(e) => set("show_to_customers", e.target.checked)} style={{ marginTop: 3 }} />
        <span>
          Show it to them on the website
          <span style={{ display: "block", fontSize: 11, color: C.muted, marginTop: 2 }}>
            {a === "everyone"
              ? "Every signed-in customer sees it in Profile and under the coupon box at checkout."
              : "These customers see it in Profile and under the coupon box at checkout."} Leave off to keep it secret (only people you give the code to).
          </span>
        </span>
      </label>
      <style>{"@media(max-width:560px){.cp-aud{grid-template-columns:repeat(2,minmax(0,1fr))!important}}"}</style>
    </div>
  );
}

/** Search customers by name / phone / email and keep a list of chosen ones. */
function CustomerPicker({ ids, onChange }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState([]);
  const [known, setKnown] = useState({}); // user_id -> customer
  const missing = ids.filter((id) => !known[id]).join(",");

  // Names for ids already on the coupon.
  useEffect(() => {
    if (!missing) return undefined;
    let cancelled = false;
    API.get("/coupons/customers", { params: { ids: missing } })
      .then(({ data }) => {
        if (cancelled) return;
        setKnown((k) => {
          const next = { ...k };
          (data.customers || []).forEach((cu) => { next[cu.user_id] = cu; });
          missing.split(",").forEach((id) => { if (!next[id]) next[id] = { user_id: id, name: "Customer", phone: "" }; });
          return next;
        });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [missing]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return undefined;
    let cancelled = false;
    const t = setTimeout(() => {
      API.get("/coupons/customers", { params: { q: term } })
        .then(({ data }) => { if (!cancelled) setResults(data.customers || []); })
        .catch(() => { if (!cancelled) setResults([]); });
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [q]);

  const add = (cu) => {
    setKnown((k) => ({ ...k, [cu.user_id]: cu }));
    if (!ids.includes(cu.user_id)) onChange([...ids, cu.user_id]);
    setQ("");
    setResults([]);
  };
  const shown = q.trim().length >= 2 ? results : [];

  return (
    <div style={{ marginTop: 8, border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden" }}>
      <div style={{ position: "relative", borderBottom: `1px solid ${C.border}` }}>
        <Search size={14} style={{ position: "absolute", left: 11, top: 13, color: C.muted }} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone or email" aria-label="Search customers" style={{ ...inputStyle, border: 0, borderRadius: 0, paddingLeft: 32, fontSize: 16 }} />
      </div>
      {shown.length > 0 && (
        <div style={{ maxHeight: 180, overflowY: "auto", padding: 4, borderBottom: `1px solid ${C.border}` }}>
          {shown.map((cu) => {
            const picked = ids.includes(cu.user_id);
            return (
              <button key={cu.user_id} type="button" onClick={() => add(cu)} disabled={picked}
                style={{ display: "flex", width: "100%", gap: 10, alignItems: "center", padding: "9px 8px", fontSize: 13, borderRadius: 7, border: 0, background: picked ? C.blueBg : "transparent", color: C.ink, cursor: picked ? "default" : "pointer", textAlign: "left" }}>
                <span style={{ minWidth: 0, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  <strong>{cu.name}</strong> <span style={{ color: C.muted }}>{cu.phone}</span>
                </span>
                {picked ? <Check size={14} /> : <Plus size={14} />}
              </button>
            );
          })}
        </div>
      )}
      {q.trim().length >= 2 && shown.length === 0 && <div style={{ padding: 10, fontSize: 12, color: C.muted, borderBottom: `1px solid ${C.border}` }}>No customer found.</div>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, padding: 8 }}>
        {ids.length === 0 && <span style={{ fontSize: 11, color: C.red, padding: 2 }}>Add at least one customer</span>}
        {ids.map((id) => (
          <span key={id} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, padding: "4px 6px 4px 10px", borderRadius: 999, background: C.blueBg, color: C.navy, maxWidth: "100%" }}>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{known[id]?.name || "…"}</span>
            <button type="button" onClick={() => onChange(ids.filter((x) => x !== id))} aria-label={`Remove ${known[id]?.name || "customer"}`}
              style={{ border: 0, background: "transparent", color: C.navy, cursor: "pointer", padding: 2, display: "inline-flex" }}>
              <X size={12} />
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}

function Empty({ children }) {
  return <div style={{ padding: 40, textAlign: "center", color: C.muted, background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, fontSize: 13, display: "flex", flexDirection: "column", alignItems: "center" }}>{children}</div>;
}
