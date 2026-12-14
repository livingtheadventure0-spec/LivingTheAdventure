import { useState } from "react";
import API from "../api";
import { Dialog, Field } from "../components/AdminDialog";
import { btn, C, errorText, inputStyle } from "../components/adminUi";
import { fmtDay } from "../Trips/tripText";
import { afterDeal, priceRange, suggestCode } from "./vendorText";

/**
 * Set the travel partners' price on one event: for all of them, or for one (that one wins).
 * The team types the price partners pay; it is saved as ₹ or % off per person.
 */
export default function EventDealDialog({ event, clients, firstWho, onClose, onChanged }) {
  const [who, setWho] = useState(firstWho);
  const client = who === "all" ? null : clients.find((c) => c.id === who);
  const share = client?.shares.find((x) => x.event_id === event.event_id);
  const current = client ? (share && !share.from_all ? share : null) : event.deal;
  const live = current?.status === "active";

  return (
    <Dialog title="Deal for travel partners" onClose={onClose} wide>
      <p style={{ margin: "0 0 14px", fontSize: 14, fontWeight: 700, overflowWrap: "anywhere" }}>{event.title}
        <span style={{ display: "block", fontWeight: 400, fontSize: 13, color: C.muted, marginTop: 2 }}>{event.offer.prices ? `Web price ${priceRange(event.offer.prices)} per person` : "No coming date with a price yet"}</span>
      </p>
      <Field label="Who gets this deal">
        <select value={who} onChange={(e) => setWho(e.target.value === "all" ? "all" : Number(e.target.value))} style={inputStyle}>
          <option value="all">All partners</option>
          {clients.map((c) => <option key={c.id} value={c.id}>Only {c.name}</option>)}
        </select>
      </Field>
      {/* A fresh form for each partner, and after a save */}
      <DealForm key={`${who}:${JSON.stringify(current)}`} event={event} client={client} clients={clients} share={share} current={current} live={live} onClose={onClose} onChanged={onChanged} />
    </Dialog>
  );
}

function DealForm({ event, client, clients, share, current, live, onClose, onChanged }) {
  const prices = event.offer.prices;
  const low = prices?.[0];
  const base = current || (client && event.running ? event.deal : null); // an own deal starts from the one for all
  const asPrice = prices && (!base || (base.commission_type === "fixed" && base.commission_value < low));
  const [form, setForm] = useState({
    mode: asPrice ? "price" : base?.commission_type || "fixed",
    value: !base ? "" : asPrice ? low - base.commission_value : base.commission_value,
    ends_on: (base?.status === "active" && base.ends_on) || event.offer.lastDay || "",
    part: Boolean(base?.part_advance), advance: base?.part_advance ?? "", days: base?.part_due_days ?? 7,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sure, setSure] = useState(false);
  const set = (field, value) => { setError(""); setSure(false); setForm((f) => ({ ...f, [field]: value })); };

  const typed = Number(form.value);
  const percent = form.mode === "percent";
  const off = form.mode === "price" ? Math.round((low - typed) * 100) / 100 : typed;
  const deal = { commission_type: percent ? "percent" : "fixed", commission_value: off };
  const problem = form.value === "" || !(typed > 0) ? "empty"
    : percent && typed >= 100 ? "The discount must be less than 100%."
      : form.mode === "price" && off <= 0 ? `The partner price must be less than the web price (${priceRange([low, low])}).`
        : form.mode === "fixed" && prices && typed >= low ? "This takes off the whole price. Please check it." : "";
  const after = prices && !problem ? afterDeal(prices, deal) : null;
  const advance = Number(form.advance);
  const days = Number(form.days);
  const partProblem = !form.part ? ""
    : !(Number.isInteger(advance) && advance >= 100 && advance <= 100000) ? "Enter the advance per person, at least ₹100."
      : !(Number.isInteger(days) && days >= 1 && days <= 60) ? "Enter 1 to 60 days before the trip."
        : after && after[0] - advance < 100 ? `The advance is too high. They pay ${priceRange([after[0], after[0]])} per person.` : "";
  const changeMode = (mode) => { set("mode", mode); set("value", ""); };

  const run = async (call, close) => {
    setBusy(true);
    setError("");
    try {
      await call();
      await onChanged();
      if (close) onClose();
    } catch (err) {
      setError(errorText(err, "Couldn't save the deal."));
    } finally {
      setBusy(false);
    }
  };
  const save = (e) => {
    e.preventDefault();
    const terms = { ...deal, ends_on: form.ends_on, part_advance: form.part ? advance : null, part_due_days: form.part ? days : null };
    run(() => (client
      ? API.put(`/vendors/${client.id}/shares`, { ...terms, event_id: event.event_id, code: share?.code || suggestCode(client, event, "", clients.flatMap((c) => c.shares).map((x) => x.code)) })
      : API.put(`/vendors/deals/${event.event_id}`, terms)), Boolean(client) || live);
  };
  const stop = () => {
    if (!sure) { setSure(true); return; }
    run(() => API.delete(client ? `/vendors/${client.id}/shares/${share.id}` : `/vendors/deals/${event.event_id}`), true);
  };
  const include = (id, included) => run(() => API.put(`/vendors/deals/${event.event_id}/partners/${id}`, { included }), false);

  return (
    <form onSubmit={save} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14, marginTop: 14 }}>
      {client && !current && event.running && (
        <p style={{ margin: 0, fontSize: 13, color: C.muted, lineHeight: 1.5 }}>
          {event.deal.left_out.includes(client.id) ? `${client.name} is left out of the deal for all partners.` : `${client.name} has the deal for all partners now.`} A deal saved here is used instead.
        </p>
      )}
      <div className="event-deal-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
        <Field label="Set it as">
          <select value={form.mode} onChange={(e) => changeMode(e.target.value)} style={inputStyle}>
            {prices && <option value="price">Partner price (₹)</option>}
            <option value="fixed">₹ off the web price</option>
            <option value="percent">% off the web price</option>
          </select>
        </Field>
        <Field label={form.mode === "price" ? (prices[0] === prices[1] ? "Partner price per person" : `Partner price when web is ${priceRange([low, low])}`) : "Off per person"}>
          <input type="number" inputMode="decimal" min="0" step="any" required value={form.value} onChange={(e) => set("value", e.target.value)} placeholder={percent ? "e.g. 10" : form.mode === "price" ? "e.g. 7499" : "e.g. 1000"} style={inputStyle} />
        </Field>
        <Field label="Last day to book">
          <input type="date" required value={form.ends_on} onChange={(e) => set("ends_on", e.target.value)} style={inputStyle} />
        </Field>
      </div>
      {problem && problem !== "empty" && <p role="alert" style={{ margin: 0, fontSize: 13, color: C.red }}>{problem}</p>}

      {after && (
        <section aria-label="Prices" style={{ border: `1px solid ${C.border}`, borderRadius: 10, padding: "4px 14px", fontSize: 13 }}>
          {event.offer.dates.slice(0, 6).map((d, i) => (
            <div key={d.schedule_id} style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", padding: "9px 0", borderTop: i ? `1px solid ${C.border}` : 0 }}>
              <span>{fmtDay(d.start_datetime)}</span>
              <span><s style={{ color: C.muted }}>{priceRange(d.prices)}</s> <strong>{priceRange(afterDeal(d.prices, deal))}</strong></span>
            </div>
          ))}
          {event.offer.dates.length > 6 && <p style={{ margin: 0, padding: "9px 0", borderTop: `1px solid ${C.border}`, color: C.muted }}>and {event.offer.dates.length - 6} more dates</p>}
        </section>
      )}

      <div>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
          <input type="checkbox" checked={form.part} onChange={(e) => set("part", e.target.checked)} /> Allow part payment
        </label>
        {form.part && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 10 }}>
            <Field label="Pay now, per person (₹)"><input type="number" inputMode="numeric" min="100" step="1" value={form.advance} placeholder="e.g. 500" onChange={(e) => set("advance", e.target.value)} style={inputStyle} /></Field>
            <Field label="Rest due (days before trip)"><input type="number" inputMode="numeric" min="1" max="60" value={form.days} onChange={(e) => set("days", e.target.value)} style={inputStyle} /></Field>
          </div>
        )}
        {partProblem && <p role="alert" style={{ margin: "8px 0 0", fontSize: 13, color: C.red }}>{partProblem}</p>}
      </div>

      {!client && event.running && (
        <section>
          <h3 style={{ margin: "0 0 4px", fontSize: 13, fontWeight: 700 }}>Who has it</h3>
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {clients.map((c) => {
              const x = c.shares.find((s) => s.event_id === event.event_id && s.status === "active");
              const own = x && !x.from_all;
              return (
                <li key={c.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "8px 0", borderTop: `1px solid ${C.border}`, fontSize: 13 }}>
                  <span style={{ minWidth: 0, overflowWrap: "anywhere" }}><strong>{c.name}</strong><span style={{ color: C.muted }}> · {own ? "has an own deal" : x ? "has this deal" : "left out"}</span></span>
                  <button type="button" disabled={busy} onClick={() => include(c.id, !x || own)} style={{ ...btn(), flexShrink: 0 }}>{own ? "Use this deal" : x ? "Leave out" : "Add back"}</button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {!client && <p style={{ margin: 0, fontSize: 12, color: C.muted, lineHeight: 1.5 }}>Partners with an own deal on this event keep it. Partners you add later get this deal too. Bookings already made keep their price.</p>}
      {error && <p role="alert" style={{ margin: 0, fontSize: 13, color: C.red }}>{error}</p>}

      <div className="bk-dialog-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
        {live && <button type="button" disabled={busy} onClick={stop} style={{ ...btn("danger"), marginRight: "auto" }}>{sure ? "Yes, stop it" : "Stop this deal"}</button>}
        <button type="submit" disabled={busy || Boolean(problem) || Boolean(partProblem) || !form.ends_on} style={btn("primary")}>{busy ? "Saving…" : live ? "Save changes" : client ? `Save for ${client.name}` : "Save for all partners"}</button>
      </div>
      <style>{"@media(max-width:560px){.event-deal-grid{grid-template-columns:1fr!important}}"}</style>
    </form>
  );
}
