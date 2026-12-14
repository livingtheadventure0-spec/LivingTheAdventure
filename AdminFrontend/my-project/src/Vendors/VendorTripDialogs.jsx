import { useState } from "react";
import { Trash2 } from "lucide-react";
import API from "../api";
import { Dialog, Field } from "../components/AdminDialog";
import { btn, C, errorText, inputStyle } from "../components/adminUi";
import { fmtDay, tripDates } from "../Trips/tripText";
import { indiaToday, money, priceRange } from "./vendorText";

/** Saving for the three windows: sends the change, hands the new list on, shows what went wrong. */
function useSave(onSaved, after) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (request, then = after) => {
    setBusy(true);
    setError("");
    try {
      const { data } = await request();
      onSaved(data.trips);
      then?.();
    } catch (err) {
      setError(errorText(err, "Couldn't save."));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

const Wrong = ({ text }) => (text ? <p role="alert" style={{ fontSize: 13, color: C.red, margin: "12px 0 0" }}>{text}</p> : null);

/** Who runs which dates, and our rate per person. With `trip`, changes that one date. */
export function VendorTripDialog({ trip, trips, data, vendors, firstEvent = "", onClose, onSaved }) {
  const last = [...trips].reverse().find((t) => t.event_id === firstEvent); // same vendor and rate as their other dates
  const [eventId, setEventId] = useState(trip?.event_id || firstEvent);
  const [vendorId, setVendorId] = useState(String(trip?.vendor_id || last?.vendor_id || (vendors.length === 1 ? vendors[0].id : "")));
  const [rate, setRate] = useState(trip?.rate ?? last?.rate ?? "");
  const [note, setNote] = useState(trip?.note || "");
  const [off, setOff] = useState([]); // dates not to add
  const [confirm, setConfirm] = useState(false);
  const { busy, error, run } = useSave(onSaved, onClose);

  const free = data.departures.filter((d) => !trips.some((t) => t.schedule_id === d.schedule_id));
  const events = data.events.filter((e) => free.some((d) => d.event_id === e.event_id));
  const dates = trip ? [trip] : free.filter((d) => d.event_id === eventId);
  const chosen = dates.filter((d) => !off.includes(d.schedule_id));
  const prices = chosen.filter((d) => d.prices).flatMap((d) => d.prices);
  const range = prices.length ? [Math.min(...prices), Math.max(...prices)] : null;
  const ours = Number(rate) || 0;
  const choices = trip && !vendors.some((v) => v.id === trip.vendor_id) ? [...data.vendors.filter((v) => v.id === trip.vendor_id), ...vendors] : vendors;

  const save = (e) => {
    e.preventDefault();
    run(() => API.put("/vendors/trips", { schedule_ids: chosen.map((d) => d.schedule_id), vendor_id: Number(vendorId), rate: ours, note }));
  };

  return (
    <Dialog title={trip ? "Change vendor trip" : "Add vendor trip"} onClose={onClose}>
      <form onSubmit={save}>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14 }}>
          {trip ? <p style={{ margin: 0, fontSize: 14 }}><strong>{trip.event_title}</strong><br /><span style={{ color: C.muted }}>{tripDates(trip)}</span></p> : (
            <Field label="Event">
              <select required value={eventId} onChange={(e) => { setEventId(e.target.value); setOff([]); }} style={inputStyle}>
                <option value="">Choose an event</option>
                {events.map((e) => <option key={e.event_id} value={e.event_id}>{e.title}</option>)}
              </select>
            </Field>
          )}
          {!trip && events.length === 0 && <p style={{ margin: 0, fontSize: 13, color: C.muted }}>Every coming date has a vendor already. Add a new date to the event first.</p>}

          {!trip && dates.length > 0 && (
            <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
              <legend style={{ fontSize: 11, color: C.muted, marginBottom: 6, padding: 0 }}>Dates the vendor runs</legend>
              <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, maxHeight: 180, overflowY: "auto", padding: "4px 12px" }}>
                {dates.map((d) => (
                  <label key={d.schedule_id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "8px 0", fontSize: 14, cursor: "pointer" }}>
                    <input type="checkbox" checked={!off.includes(d.schedule_id)} onChange={() => setOff((v) => (v.includes(d.schedule_id) ? v.filter((x) => x !== d.schedule_id) : [...v, d.schedule_id]))} style={{ width: 16, height: 16, flexShrink: 0 }} />
                    <span>{tripDates(d)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <Field label="Vendor who runs it">
            <select required value={vendorId} onChange={(e) => setVendorId(e.target.value)} style={inputStyle}>
              <option value="">Choose a vendor</option>
              {choices.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </Field>
          <Field label="Our rate: what you pay the vendor per person (₹)">
            <input required type="number" inputMode="decimal" min="1" max="1000000" step="any" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="700" style={inputStyle} />
          </Field>
          {range && ours > 0 && (
            <p style={{ margin: "-4px 0 0", fontSize: 13, lineHeight: 1.5, color: ours > range[0] ? C.red : C.muted }}>
              Website price {priceRange(range)}. {ours > range[0] ? "This rate is higher than your lowest price, so you would lose money on those seats."
                : `You keep ${priceRange(range.map((p) => p - ours))} per person, before discounts and other costs.`}
            </p>
          )}
          <Field label="Note for your team (optional)">
            <textarea value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="e.g. Lunch and permit included, bus not included" style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }} />
          </Field>
        </div>
        <Wrong text={error} />

        {trip && (confirm ? (
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13, marginTop: 14 }}>
            <span style={{ color: C.red }}>You run this date yourself?</span>
            <button type="button" disabled={busy} onClick={() => run(() => API.delete(`/vendors/trips/${trip.schedule_id}`))} style={btn("dangerSolid")}>Take vendor off</button>
            <button type="button" onClick={() => setConfirm(false)} style={btn()}>Keep</button>
          </div>
        ) : <button type="button" onClick={() => setConfirm(true)} style={{ ...btn(), color: C.red, border: 0, background: "transparent", padding: 0, marginTop: 14 }}><Trash2 size={13} /> Take vendor off this date</button>)}

        <div className="bk-dialog-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 10 }}>
          <button type="button" onClick={onClose} style={btn()}>Close</button>
          <button type="submit" disabled={busy || !chosen.length || !vendorId || !(ours > 0)} style={btn("primary")}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </Dialog>
  );
}

/** What was paid to the vendor for one date. Only a record: no money moves from here. */
export function PaymentsDialog({ trip: t, vendor, onClose, onSaved }) {
  const first = { amount: t.left > 0 ? t.left : "", paid_on: indiaToday(), method: "UPI", note: "" };
  const [form, setForm] = useState(first);
  const [removing, setRemoving] = useState(null);
  const { busy, error, run } = useSave(onSaved);
  const set = (key) => (e) => { const { value } = e.target; setForm((f) => ({ ...f, [key]: value })); };
  const save = (e) => {
    e.preventDefault();
    run(() => API.post(`/vendors/trips/${t.schedule_id}/payments`, { ...form, amount: Number(form.amount) }), () => setForm({ ...first, amount: "" }));
  };
  return (
    <Dialog title={`Payments to ${vendor?.name || "vendor"}`} onClose={onClose}>
      <p style={{ margin: "0 0 12px", fontSize: 13, color: C.muted, lineHeight: 1.5 }}>{t.event_title}, {t.start_datetime ? tripDates(t) : "date deleted"}</p>
      <p style={{ margin: "0 0 14px", padding: "10px 12px", borderRadius: 10, background: "var(--bk-soft)", fontSize: 14, lineHeight: 1.6 }}>
        To pay {money(t.to_pay)} ({t.people} × {money(t.rate)}), paid {money(t.paid)}. <strong>{t.left < 0 ? `${money(-t.left)} paid ahead.` : t.left === 0 ? "Nothing left." : `${money(t.left)} left.`}</strong>
      </p>

      {t.payments.length > 0 && (
        <ul style={{ listStyle: "none", margin: "0 0 16px", padding: 0 }}>
          {t.payments.map((p) => (
            <li key={p.id} style={{ display: "flex", gap: 10, justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: `1px solid ${C.border}`, fontSize: 13 }}>
              <div style={{ minWidth: 0 }}>
                <strong style={{ fontSize: 15 }}>{money(Math.abs(p.amount))}</strong> {p.amount < 0 ? "used for other trips" : <>by {p.method === "Other" ? "other way" : p.method}</>}
                {p.batch_id && <div style={{ color: C.muted }}>Part of one payment for many trips. Removing it removes the whole payment.</div>}
                <div style={{ color: C.muted, overflowWrap: "anywhere" }}>{[fmtDay(p.paid_on), p.note, p.added_by && `saved by ${p.added_by}`].filter(Boolean).join(", ")}</div>
              </div>
              {removing === p.id ? (
                <span style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                  <button type="button" disabled={busy} onClick={() => run(() => API.delete(`/vendors/trips/payments/${p.id}`), () => setRemoving(null))} style={btn("dangerSolid")}>{p.batch_id ? "Remove whole payment" : "Remove"}</button>
                  <button type="button" onClick={() => setRemoving(null)} style={btn()}>Keep</button>
                </span>
              ) : <button type="button" aria-label={`Remove payment of ${money(p.amount)}`} onClick={() => setRemoving(p.id)} style={{ ...btn(), padding: 10, flexShrink: 0 }}><Trash2 size={14} /></button>}
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={save}>
        <h3 style={{ margin: "0 0 4px", fontSize: 14, color: C.navy }}>Save a payment you made</h3>
        <p style={{ margin: "0 0 12px", fontSize: 13, color: C.muted }}>Pay the vendor first, then write it here. This does not send money.</p>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 12 }}>
          <Field label="Amount (₹)"><input required type="number" inputMode="decimal" min="1" step="any" value={form.amount} onChange={set("amount")} style={inputStyle} /></Field>
          <Field label="Paid on"><input required type="date" max={indiaToday()} value={form.paid_on} onChange={set("paid_on")} style={inputStyle} /></Field>
          <Field label="Paid by"><select value={form.method} onChange={set("method")} style={inputStyle}>{["UPI", "Bank transfer", "Cash", "Other"].map((m) => <option key={m}>{m}</option>)}</select></Field>
          <Field label="Note (optional)"><input maxLength={300} value={form.note} onChange={set("note")} placeholder="Advance, UPI number…" style={inputStyle} /></Field>
        </div>
        <Wrong text={error} />
        <div className="bk-dialog-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 10 }}>
          <button type="button" onClick={onClose} style={btn()}>Close</button>
          <button type="submit" disabled={busy || !(Number(form.amount) > 0)} style={btn("primary")}>{busy ? "Saving…" : "Save payment"}</button>
        </div>
      </form>
    </Dialog>
  );
}

/** The coordinator the vendor sends. Saved in the trip's details, so customers get it too. */
export function CoordinatorDialog({ trip: t, onClose, onSaved }) {
  const [name, setName] = useState(t.coordinator_name || "");
  const [phone, setPhone] = useState(t.coordinator_phone || "");
  const { busy, error, run } = useSave(onSaved, onClose);
  const save = (e) => { e.preventDefault(); run(() => API.put(`/vendors/trips/${t.schedule_id}/coordinator`, { name, phone })); };
  return (
    <Dialog title="Trip coordinator" onClose={onClose}>
      <form onSubmit={save}>
        <p style={{ margin: "0 0 14px", fontSize: 13, color: C.muted, lineHeight: 1.5 }}>{t.event_title}, {tripDates(t)}. Customers and travel partners get this name and phone in their trip details.</p>
        <div style={{ display: "grid", gap: 12 }}>
          <Field label="Coordinator's name"><input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} style={inputStyle} /></Field>
          <Field label="Coordinator's phone"><input required type="tel" inputMode="tel" maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10-digit number" style={inputStyle} /></Field>
        </div>
        <Wrong text={error} />
        <div className="bk-dialog-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 10 }}>
          <button type="button" onClick={onClose} style={btn()}>Close</button>
          <button type="submit" disabled={busy || !name.trim() || phone.replace(/\D/g, "").length < 10} style={btn("primary")}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </Dialog>
  );
}
