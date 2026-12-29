import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Check, Copy, Pause, Pencil, Play, Plus, Search, Shuffle, Trash2, X } from "lucide-react";
import API from "../api";
import { plural, rupees } from "../Dashboard/numbers";
import { Dialog, Field } from "../components/AdminDialog";
import { btn, errorText, inputStyle } from "../components/adminUi";
import { Button, Figures, Loading, Nothing, Page, Problem, SearchBox, Tabs, Tag } from "../components/page";
import useLoad from "../hooks/useLoad";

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

const STATUS = { active: ["Live", "green"], scheduled: ["Starts later", "blue"], paused: ["Paused", "grey"], expired: ["Ended", "grey"], used_up: ["All used", "amber"] };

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

const loadCoupons = () => API.get("/coupons").then(({ data }) => ({ coupons: data.coupons || [], trips: data.trips || [] }));

function day(value) {
  if (!value) return "";
  const d = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function whenText(c) {
  if (c.starts_on && c.ends_on) return `${day(c.starts_on)} to ${day(c.ends_on)}`;
  if (c.ends_on) return `Until ${day(c.ends_on)}`;
  if (c.starts_on) return `From ${day(c.starts_on)}, no end date`;
  return "No end date";
}

function offerText(type, value, max) {
  const v = Number(value);
  if (!v) return "";
  if (type === "percentage") return `${v}% off${Number(max) > 0 ? ` (up to ${rupees(Number(max))})` : ""}`;
  return `${rupees(v)} off`;
}

function rulesText(c) {
  const parts = [];
  parts.push(c.event_ids?.length ? (c.event_ids.length === 1 ? c.event_titles?.[0] || "1 trip" : `${c.event_ids.length} trips`) : "All trips");
  if (c.min_people) parts.push(`${c.min_people} or more people`);
  if (c.min_amount) parts.push(`booking of ${rupees(c.min_amount)} or more`);
  parts.push(c.per_customer ? (c.per_customer === 1 ? "once per customer" : `${c.per_customer} times per customer`) : "no limit per customer");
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
  const { data, loading, error, reload, setData } = useLoad(loadCoupons, "Couldn't load coupon codes.");
  // Opened from the admin search with ?q=...: start with that search.
  const [searchParams] = useSearchParams();
  const urlQ = searchParams.get("q") || "";
  const [saved, setView] = useState({ urlQ, tab: "all", search: urlQ });
  const view = saved.urlQ === urlQ ? saved : { urlQ, tab: "all", search: urlQ };
  const { tab, search } = view;
  const [editing, setEditing] = useState(null); // null = closed, {} = new, coupon = edit
  const coupons = useMemo(() => data?.coupons || [], [data]);

  const count = (id) => coupons.filter((c) => id === "all" || tabOf(c.status) === id).length;
  const total = (key) => coupons.reduce((sum, c) => sum + (c[key] || 0), 0);
  const q = search.trim().toLowerCase();
  const shown = coupons.filter((c) => (tab === "all" || tabOf(c.status) === tab)
    && (!q || [c.code, c.description, ...(c.event_titles || [])].some((v) => String(v || "").toLowerCase().includes(q))));
  const replace = (updated) => setData((d) => ({ ...d, coupons: d.coupons.map((c) => (c.id === updated.id ? updated : c)) }));

  return (
    <Page narrow title="Coupon codes" text="Codes customers type at checkout for money off. A code counts as used once the booking is paid." onRefresh={reload} loading={loading}
      actions={data && <Button kind="primary" icon={Plus} onClick={() => setEditing({})}>New code</Button>}>
      <Problem>{error}</Problem>
      {!data ? loading && <Loading /> : coupons.length === 0 ? (
        <Nothing title="No coupon codes yet">Make a code like MONSOON10 for an offer, an influencer or a returning customer.</Nothing>
      ) : (
        <>
          <Figures items={[{ label: "Live codes", value: count("live") }, { label: "Times used", value: total("uses") }, { label: "Money taken off", value: rupees(total("discount_given")) }, { label: "Paid with a code", value: rupees(total("revenue")) }]} />
          <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Tabs value={tab} onChange={(id) => setView({ ...view, tab: id })} items={TABS.map(([id, label]) => ({ id, label, count: count(id) }))} />
            <SearchBox className="flex-1" label="Search coupon codes" value={search} onChange={(text) => setView({ ...view, search: text })} placeholder="Search code, note or trip" />
          </div>
          {shown.length === 0
            ? <Nothing title={search ? "No code matches your search" : "No codes here"} />
            : <div className="grid items-start gap-4 md:grid-cols-2">{shown.map((c) => <CouponCard key={c.id} coupon={c} onEdit={() => setEditing(c)} onChanged={replace} />)}</div>}
        </>
      )}
      {editing && <CouponForm coupon={editing} trips={data.trips} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </Page>
  );
}

function CouponCard({ coupon: c, onEdit, onChanged }) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [label, tone] = STATUS[c.status] || STATUS.active;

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
    }
    setBusy(false);
  };

  const used = c.max_uses ? Math.min(100, Math.round((c.uses / c.max_uses) * 100)) : 0;

  return (
    <article className="min-w-0 rounded-2xl border border-[#E3E8F0] bg-white p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="min-w-0 break-all text-base font-semibold text-[#0F172A]">{c.code}</h2>
        <Tag tone={tone}>{label}</Tag>
      </div>
      <p className="mt-1 text-lg font-semibold tracking-tight text-[#1E4FB4]">{c.offer}</p>
      {c.description && <p className="mt-0.5 break-words text-sm text-[#5B6475]">{c.description}</p>}

      <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
        {[["Works on", rulesText(c).join(", ")], ["Who", audienceText(c)], ["When", whenText(c)], ["On website", c.show_to_customers ? "Shown to them" : "Hidden, share the code yourself"]].map(([name, text]) => (
          <div key={name} className="contents"><dt className="text-[#5B6475]">{name}</dt><dd className="break-words text-[#0F172A]">{text}</dd></div>
        ))}
      </dl>

      <div className="mt-4 rounded-xl bg-[#F8FAFD] px-4 py-3 text-sm">
        <p className="font-semibold text-[#0F172A]">{c.max_uses ? `${c.uses} of ${c.max_uses} used` : c.uses ? `Used ${plural(c.uses, "time")}` : "Not used yet"}</p>
        {c.max_uses > 0 && (
          <div role="progressbar" aria-valuenow={used} aria-valuemin={0} aria-valuemax={100} aria-label="Uses" className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#EEF2F6]">
            <div className="h-full rounded-full bg-[#1E4FB4]" style={{ width: `${Math.max(used, c.uses ? 4 : 0)}%` }} />
          </div>
        )}
        {c.uses > 0 && <p className="mt-1 text-[#5B6475]">{plural(c.people, "person", "people")}, {rupees(c.discount_given)} taken off, {rupees(c.revenue)} paid</p>}
        {c.recent?.length > 0 && (
          <>
            <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="mt-1 font-medium text-[#1E4FB4] hover:underline">{open ? "Hide who used it" : "Who used it"}</button>
            {open && (
              <ul className="mt-2 space-y-1.5">
                {c.recent.map((u) => (
                  <li key={u.booking_id} className="flex justify-between gap-3">
                    <span className="min-w-0 truncate text-[#5B6475]"><Link to={`/admin/users/${u.user_id}`} className="font-medium text-[#0F172A] hover:underline">{u.name}</Link>, {u.event_title}</span>
                    <span className="shrink-0 tabular-nums text-[#5B6475]">{rupees(u.discount)} off</span>
                  </li>
                ))}
                {c.uses > c.recent.length && <li className="text-[#5B6475]">and {c.uses - c.recent.length} more</li>}
              </ul>
            )}
          </>
        )}
      </div>

      {error && <p role="alert" className="mt-3 text-sm text-[#B42318]">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button icon={copied ? Check : Copy} onClick={copy}>{copied ? "Copied" : "Copy"}</Button>
        <Button icon={c.is_active ? Pause : Play} disabled={busy} onClick={toggle}>{c.is_active ? "Pause" : "Turn on"}</Button>
        {c.audience === "b2b"
          ? <Link to="/admin/vendors" className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#E3E8F0] bg-white px-3.5 text-sm font-medium text-[#334155] hover:bg-[#F8FAFD]"><Pencil size={16} aria-hidden="true" /> Edit in Vendors</Link>
          : <Button icon={Pencil} onClick={onEdit}>Edit</Button>}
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
          <span style={{ display: "block", fontSize: 12, color: C.muted, marginBottom: 6 }}>Discount</span>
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
          <span style={{ display: "block", fontSize: 12, color: C.muted, marginBottom: 6 }}>Works on</span>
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
