import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Mail, MessageCircle, Phone, SlidersHorizontal } from "lucide-react";
import API from "../api";
import { Dialog } from "../components/AdminDialog";
import { btn, errorText, inputStyle, labelStyle } from "../components/adminUi";
import { whatsappLink } from "../components/contact";
import { Button, Figures, Loading, Nothing, Page, Problem, SearchBox, Switch, Tabs, Tag } from "../components/page";
import { Meter } from "../Dashboard/parts";
import useLoad from "../hooks/useLoad";

/**
 * Pay part now, rest later.
 * First the customers who still owe the balance (WhatsApp, call, email a
 * reminder, or mark it paid if they paid by cash / UPI), then the website
 * switch with its amounts, then the same choice for single events.
 * Backend: Backend/part_payment/api.py
 */

const C = { ink: "var(--bk-ink)", border: "var(--bk-border)", muted: "var(--bk-muted)", navy: "var(--bk-navy)", card: "var(--bk-card)", red: "var(--bk-red)", blueBg: "var(--bk-blue-bg)" };
const money = (v) => `₹${Number(v || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const people = (n) => `${n} ${n === 1 ? "person" : "people"}`;
const METHODS = [["UPI", "UPI"], ["CASH", "Cash"], ["BANK_TRANSFER", "Bank transfer"], ["OTHER", "Other"]];
const loadDue = () => API.get("/part-payment/admin/due").then((r) => r.data);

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
  if (!item.balance_due_by) return { text: "No due date", tone: "grey" };
  const n = daysUntil(item.balance_due_by, today);
  if (n < 0) return { text: `Overdue ${-n} ${-n === 1 ? "day" : "days"}`, tone: "red" };
  if (n === 0) return { text: "Due today", tone: "red" };
  if (n <= 3) return { text: `Due in ${n} ${n === 1 ? "day" : "days"}`, tone: "amber" };
  return { text: `Due ${day(item.balance_due_by)}`, tone: "blue" };
}

const BOX = "rounded-2xl border border-[#E3E8F0] bg-white";
const H2 = "text-base font-semibold text-[#0F172A]";

export default function PartPaymentsPage() {
  const { data, loading, error, reload, setData } = useLoad(loadDue, "Couldn't load part payments.");
  const [paying, setPaying] = useState(null);
  const counts = data?.counts || {};

  return (
    <Page narrow title="Part payments" text="Customers can book with an advance and pay the rest before the trip. Their seats are confirmed once the advance is paid." onRefresh={reload} loading={loading}>
      <Problem>{error}</Problem>
      <Figures loading={!data} items={[
        { label: "Still to collect", value: money(counts.outstanding) },
        { label: "Customers who owe", value: counts.due || 0 },
        { label: "Overdue", value: counts.overdue || 0, tone: counts.overdue ? "text-[#B42318]" : undefined },
      ]} />
      {!data ? loading && <Loading rows={3} /> : (
        <div className="space-y-5">
          <section aria-label="Balance still to pay">
            <h2 className={`mb-3 ${H2}`}>Balance still to pay</h2>
            {data.due.length === 0 ? (
              <Nothing title="Nobody owes a balance">{data.settings.enabled ? "Customers who pay an advance show here until they pay the rest." : "Turn on part payment below to let customers book with an advance."}</Nothing>
            ) : <ul className={`divide-y divide-[#E3E8F0] ${BOX}`}>{data.due.map((item) => <DueRow key={item.booking_id} item={item} today={data.today} onMarkPaid={() => setPaying(item)} onReminded={reload} />)}</ul>}
          </section>

          <SettingsCard initial={data.settings} onSaved={(settings) => setData((d) => ({ ...d, settings }))} />
          <EventOverrides siteKey={JSON.stringify(data.settings)} />

          {data.paid.length > 0 && (
            <section aria-label="Paid in full recently">
              <h2 className={`mb-3 ${H2}`}>Paid in full recently</h2>
              <ul className={`divide-y divide-[#E3E8F0] ${BOX}`}>
                {data.paid.map((item) => (
                  <li key={item.booking_id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm sm:px-5">
                    <span className="min-w-0">
                      <Link to={`/admin/users/${item.user_id}`} className="font-semibold text-[#0F172A] hover:underline">{item.name || item.phone || "Customer"}</Link>
                      <span className="block text-[#5B6475]">{item.event_title} · {day(item.start_datetime)}</span>
                    </span>
                    <span className="text-[#5B6475]"><span className="font-medium text-[#15803D]">{money(item.balance_amount)} paid</span> · {item.balance_method === "ONLINE" ? "online" : (METHODS.find(([k]) => k === item.balance_method)?.[1] || "offline").toLowerCase()} · {day(item.balance_paid_at)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
      {paying && <MarkPaidDialog item={paying} onClose={() => setPaying(null)} onDone={() => { setPaying(null); reload(); }} />}
    </Page>
  );
}

function Amount({ id, label, value, onChange, ...rest }) {
  return (
    <label htmlFor={id} className="block min-w-0">
      <span className="mb-1.5 block text-sm text-[#5B6475]">{label}</span>
      <input id={id} type="number" inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value)} {...rest}
        className="h-11 w-full rounded-xl border border-[#E3E8F0] bg-white px-3 text-base text-[#0F172A] outline-none focus:border-[#1E4FB4]" />
    </label>
  );
}

function Note({ note }) {
  return note?.text ? <p role="status" className={`mt-2 text-sm font-medium ${note.ok ? "text-[#15803D]" : "text-[#B42318]"}`}>{note.text}</p> : null;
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
    <section className={`p-5 ${BOX}`} aria-labelledby="pp-switch-label">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id="pp-switch-label" className={H2}>Pay part now, rest later</h2>
          <p className="mt-0.5 text-sm text-[#5B6475]">{enabled ? "On: customers can choose it at checkout." : "Off: everyone pays in full."}</p>
        </div>
        <Switch on={enabled} aria-labelledby="pp-switch-label" disabled={busy} onClick={() => save({ enabled: !enabled })} />
      </div>
      <div className="mt-4 grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <Amount id="pp-advance" label="Advance per person (₹)" min={100} step={100} value={advance} onChange={(v) => { setAdvance(v); setNote(null); }} />
        <Amount id="pp-days" label="Rest due, days before trip" min={1} max={60} value={days} onChange={(v) => { setDays(v); setNote(null); }} />
        <Button kind="primary" icon={Check} className="col-span-2 h-11 sm:col-span-1" onClick={() => save()} disabled={busy || !changed}>{busy ? "Saving…" : "Save"}</Button>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-[#5B6475]">
        Example: 2 people pay {money(ex)} when they book, and the rest {Number(days) || "?"} days before the trip.
        It isn't offered when the trip is too close for that, or when the advance would be almost the full price.
      </p>
      <Note note={note} />
    </section>
  );
}

// Part payment for each event: follow the switch above, or on / off just for one event.
const EVENT_FILTERS = [
  ["all", "All"],
  ["on", "On"],
  ["off", "Off"],
  ["custom", "Own setting"],
];
const MODE_OPTIONS = [
  ["default", "Same as website"],
  ["on", "On"],
  ["off", "Off"],
];
const TYPE_NAMES = { trek: "Trek", trip: "Tour", adventure: "Adventure", peak: "Peak", peek: "Peak", special_event: "Special event" };
const PAGE = 8;

function EventOverrides({ siteKey }) {
  const [rows, setRows] = useState(null);
  const [site, setSite] = useState(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let cancelled = false;
    API.get("/part-payment/admin/events")
      .then(({ data }) => { if (!cancelled) { setRows(Array.isArray(data?.events) ? data.events : []); setSite(data?.site || null); setError(""); } })
      .catch((err) => { if (!cancelled) { setRows([]); setError(errorText(err, "Couldn't load the events.")); } });
    return () => { cancelled = true; };
  }, [siteKey]);

  const replace = (next) => setRows((list) => list.map((r) => (r.event_id === next.event_id ? next : r)));

  const all = rows || [];
  const counts = {
    all: all.length,
    on: all.filter((r) => r.effective.enabled).length,
    off: all.filter((r) => !r.effective.enabled).length,
    custom: all.filter((r) => r.custom).length,
  };
  const q = query.trim().toLowerCase();
  const shown = all.filter((r) => {
    if (filter === "on" && !r.effective.enabled) return false;
    if (filter === "off" && r.effective.enabled) return false;
    if (filter === "custom" && !r.custom) return false;
    return !q || r.title.toLowerCase().includes(q);
  });
  const visible = showAll || q ? shown : shown.slice(0, PAGE);

  return (
    <section className={`p-5 ${BOX}`} aria-labelledby="pp-events-title">
      <h2 id="pp-events-title" className={H2}>Part payment for one event</h2>
      <p className="mt-0.5 text-sm text-[#5B6475]">"Same as website" follows the switch above. Pick On or Off to change it for one event only.</p>
      <SearchBox className="mt-4" value={query} onChange={setQuery} placeholder="Search events" label="Search events" />
      <Tabs className="mt-3" value={filter} onChange={(key) => { setFilter(key); setShowAll(false); }} items={EVENT_FILTERS.map(([id, label]) => ({ id, label, count: rows ? counts[id] : null }))} />
      {error && <p role="alert" className="mt-3 text-sm text-[#B42318]">{error}</p>}

      {rows === null ? <div className="mt-4"><Loading rows={3} /></div> : shown.length === 0 ? (
        <p className="mt-4 rounded-xl bg-[#F8FAFD] px-4 py-6 text-center text-sm text-[#5B6475]">{all.length === 0 ? "No events yet." : "No events match."}</p>
      ) : <ul className="mt-3 divide-y divide-[#E3E8F0]">{visible.map((row) => <EventPayRow key={row.event_id} row={row} site={site} onSaved={replace} />)}</ul>}

      {!q && shown.length > PAGE && <Button className="mt-3" onClick={() => setShowAll((v) => !v)}>{showAll ? "Show fewer" : `Show all ${shown.length} events`}</Button>}
    </section>
  );
}

const MIN_BALANCE = 100; // same rule as the server: below this it's simpler to pay in full

// Trip price per person, and how it splits into "now" and "later".
function PriceSplit({ row, advance, days, enabled, inline }) {
  const from = Number(row.price_from) || 0;
  const to = Number(row.price_to) || from;
  const price = from ? (from === to ? money(from) : `${money(from)}–${money(to)}`) : null;
  const tooHigh = enabled && from && from - advance < MIN_BALANCE;
  const later = from ? from - advance : 0;

  if (inline) {
    if (tooHigh) return <b className="font-medium text-[#B45309]">the advance is almost the full price, so customers pay in full</b>;
    return <b className="font-medium text-[#0F172A]">{money(advance)} now + {money(later)}{from !== to ? "+" : ""} later ({days} days before)</b>;
  }
  return (
    <p className="text-sm text-[#5B6475] sm:text-right">
      <span className="block font-medium tabular-nums text-[#0F172A]">{price ? `${price} per person` : "No price yet"}</span>
      <span className={!enabled ? "" : tooHigh ? "text-[#B45309]" : "text-[#15803D]"}>
        {!enabled ? "Pays in full" : tooHigh ? "Advance too high: pays in full" : from ? `${money(advance)} now, ${money(later)}${from !== to ? "+" : ""} later` : `${money(advance)} now, rest ${days} days before`}
      </span>
    </p>
  );
}

function EventPayRow({ row, site, onSaved }) {
  const [open, setOpen] = useState(false);
  const [advance, setAdvance] = useState(row.advance_per_person ? String(row.advance_per_person) : "");
  const [days, setDays] = useState(row.due_days_before ? String(row.due_days_before) : "");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);

  const send = async (body, okText) => {
    setBusy(true);
    setNote(null);
    try {
      const { data } = await API.put(`/part-payment/event/${row.event_id}`, {
        mode: row.mode,
        advance_per_person: row.advance_per_person,
        due_days_before: row.due_days_before,
        ...body,
      });
      const o = data.override;
      onSaved({
        ...row,
        mode: o.mode,
        advance_per_person: o.advance_per_person,
        due_days_before: o.due_days_before,
        custom: o.mode !== "default" || Boolean(o.advance_per_person || o.due_days_before),
        effective: data.effective,
      });
      setNote({ ok: true, text: okText });
      return true;
    } catch (err) {
      setNote({ ok: false, text: errorText(err, "Couldn't save.") });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveAmounts = async () => {
    if (advance && Number(advance) < 100) return setNote({ ok: false, text: "Advance must be at least ₹100." });
    if (days && !(Number(days) >= 1 && Number(days) <= 60)) return setNote({ ok: false, text: "Pick 1 to 60 days." });
    if (await send({ advance_per_person: Number(advance) || null, due_days_before: Number(days) || null }, "Amounts saved.")) setOpen(false);
  };

  const eff = row.effective;
  const meta = [
    TYPE_NAMES[String(row.event_type || "").trim().toLowerCase()] || null,
    row.next_trip ? `Next trip ${day(row.next_trip)}` : "No upcoming dates",
    row.status === "draft" ? "Draft" : null,
  ].filter(Boolean).join(" · ");

  return (
    <li className={`py-3.5 ${busy ? "opacity-60" : ""}`}>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center lg:grid-cols-[minmax(0,1fr)_auto_auto]">
        <div className="min-w-0">
          <Link to={`/admin/events/${row.event_id}`} className="block break-words text-sm font-semibold text-[#0F172A] hover:underline">{row.title}</Link>
          <p className="mt-0.5 text-sm text-[#5B6475]">{meta}</p>
        </div>
        <PriceSplit row={row} advance={eff.advance_per_person} days={eff.due_days_before} enabled={eff.enabled} />
        <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-1">
          <div role="radiogroup" aria-label={`Part payment for ${row.title}`} className="inline-flex rounded-xl bg-[#EEF2F6] p-1">
            {MODE_OPTIONS.map(([key, label]) => (
              <button key={key} type="button" role="radio" aria-checked={row.mode === key} disabled={busy}
                onClick={() => row.mode !== key && send({ mode: key }, key === "default" ? "Following the website switch." : key === "on" ? "On for this event." : "Off for this event.")}
                className={`h-9 whitespace-nowrap rounded-lg px-3 text-sm font-medium ${row.mode === key ? "bg-white text-[#0F3D91]" : "text-[#5B6475] hover:text-[#0F172A]"}`}>{label}</button>
            ))}
          </div>
          <Button icon={SlidersHorizontal} aria-expanded={open} aria-label={`Change amounts for ${row.title}`} title="Change advance and due days" disabled={row.mode === "off"} onClick={() => { setOpen((v) => !v); setNote(null); }} />
        </div>
      </div>
      {open && row.mode !== "off" && (
        <div className="mt-3 rounded-xl bg-[#F8FAFD] p-4">
          <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <Amount id={`pp-adv-${row.event_id}`} label="Advance per person (₹)" min={100} step={100} value={advance} placeholder={`Website: ${site?.advance_per_person ?? ""}`} onChange={setAdvance} />
            <Amount id={`pp-days-${row.event_id}`} label="Rest due, days before" min={1} max={60} value={days} placeholder={`Website: ${site?.due_days_before ?? ""}`} onChange={setDays} />
            <Button kind="primary" icon={Check} className="col-span-2 h-11 sm:col-span-1" onClick={saveAmounts} disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
          </div>
          {row.price_from && <p className="mt-3 text-sm text-[#5B6475]">With these amounts: <PriceSplit row={row} advance={Number(advance) || site?.advance_per_person || eff.advance_per_person} days={Number(days) || site?.due_days_before || eff.due_days_before} enabled inline /></p>}
        </div>
      )}
      <Note note={note} />
    </li>
  );
}

function DueRow({ item, today, onMarkPaid, onReminded }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const label = dueLabel(item, today);
  const reminder = `Hi ${(item.name || "").split(" ")[0] || "there"}, a reminder from Living The Adventure: the balance of ${money(item.balance_due)} for ${item.event_title} is due by ${day(item.balance_due_by)}. You can pay it from your profile at https://www.livingtheadventure.in/profile`;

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
    <li className="p-4 sm:p-5">
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_14rem]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link to={`/admin/users/${item.user_id}`} className="min-w-0 break-words font-semibold text-[#0F172A] hover:underline">{item.name || item.phone || "Customer"}</Link>
            <Tag tone={label.tone}>{label.text}</Tag>
          </div>
          <p className="mt-1 break-words text-sm text-[#0F172A]">{item.event_title}</p>
          <p className="mt-0.5 text-sm text-[#5B6475]">{day(item.start_datetime)} · {people(item.people)} · booking #{item.short_id}</p>
          {item.reminded_at && <p className="mt-0.5 text-sm text-[#5B6475]">Reminder emailed {day(item.reminded_at, { day: "numeric", month: "short" })}</p>}
        </div>
        <div>
          <p className="mb-2 text-base font-semibold tabular-nums text-[#0F172A]">{money(item.balance_due)} <span className="text-sm font-normal text-[#5B6475]">to pay</span></p>
          <Meter part={Number(item.amount_paid || 0) / Number(item.final_amount || 1)} />
          <p className="mt-1.5 text-sm text-[#5B6475]">Paid {money(item.amount_paid)} of {money(item.final_amount)}</p>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {item.phone && <Button kind="whatsapp" icon={MessageCircle} href={whatsappLink(item.phone, reminder)} target="_blank" rel="noreferrer">WhatsApp</Button>}
        {item.phone && <Button icon={Phone} href={`tel:${item.phone}`}>Call</Button>}
        {item.email && <Button icon={Mail} onClick={remind} disabled={busy} title={item.email}>{busy ? "Sending…" : "Email reminder"}</Button>}
        <Button icon={Check} onClick={onMarkPaid}>Mark paid</Button>
      </div>
      <Note note={note} />
    </li>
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
            style={{ ...btn(), justifyContent: "center", borderColor: method === key ? "var(--bk-primary)" : C.border, background: method === key ? C.blueBg : C.card, color: method === key ? C.navy : C.ink }}>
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
        <button onClick={submit} disabled={busy} style={btn("primary")}>{busy ? "Saving…" : `Mark ${money(item.balance_due)} paid`}</button>
      </div>
    </Dialog>
  );
}
