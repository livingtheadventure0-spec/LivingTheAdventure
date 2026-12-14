import { useEffect, useState } from "react";
import { Check, Copy, MessageCircle, Trash2 } from "lucide-react";
import API from "../api";
import { Dialog, Field } from "../components/AdminDialog";
import { btn, C, errorText, inputStyle } from "../components/adminUi";
import { fmtDay, tripDates, whatsappLink } from "../Trips/tripText";
import { EmailButton, EmailStatus } from "./EmailSend";
import { useVendorEmail } from "./useVendorEmail";
import { batchesOf, indiaToday, money, settlementMessage } from "./vendorText";

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const sum = (list, key) => Math.round(list.reduce((n, t) => n + t[key], 0) * 100) / 100;

/**
 * Pay one vendor for many bookings with one payment: tick the dates, pay by UPI or bank, save it
 * once, and send the vendor the list of bookings. `trips` are the dates this vendor runs.
 */
export default function VendorPayDialog({ vendor, trips, onClose, onSaved, onEditVendor }) {
  const [bookings, setBookings] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [flipped, setFlipped] = useState([]); // dates changed by hand: owed dates start ticked, paid-ahead ones don't
  const [typed, setTyped] = useState(null); // the amount, once changed by hand
  const [form, setForm] = useState({ method: vendor.upi_id || !vendor.bank_account ? "UPI" : "Bank transfer", paid_on: indiaToday(), note: "" });
  const [share, setShare] = useState(null); // null = paying, "" = details before paying, or a batch id
  const [removing, setRemoving] = useState(null);

  useEffect(() => {
    let cancelled = false;
    // The newest numbers and their bookings together, so the amount and the list agree.
    Promise.all([API.get("/vendors/trips"), API.get(`/vendors/trips/bookings/${vendor.id}`)])
      .then(([list, booked]) => { if (!cancelled) { onSaved(list.data.trips); setBookings(booked.data.bookings); } })
      .catch((err) => { if (!cancelled) setError(errorText(err, "Couldn't load the bookings.")); });
    return () => { cancelled = true; };
  }, [vendor.id]); // eslint-disable-line react-hooks/exhaustive-deps -- once, when it opens

  const open = trips.filter((t) => t.left !== 0);
  const ticked = (t) => (t.left > 0) !== flipped.includes(t.schedule_id);
  const chosen = open.filter(ticked);
  const total = sum(chosen, "left");
  const amount = typed ?? (total > 0 ? String(total) : "");
  const batches = batchesOf(trips);
  const set = (key) => (e) => { const { value } = e.target; setForm((f) => ({ ...f, [key]: value })); };
  const toggle = (id) => { setFlipped((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id])); setTyped(null); };

  const send = async (request, done) => {
    setBusy(true);
    setError("");
    try {
      const { data } = await request();
      onSaved(data.trips);
      setBookings(data.bookings); // a booking made meanwhile is in the new totals, so it must be in the list too
      done(data);
    } catch (err) {
      setError(errorText(err, "Couldn't save."));
    } finally {
      setBusy(false);
    }
  };
  const save = (e) => {
    e.preventDefault();
    send(() => API.post("/vendors/trips/pay-together", { ...form, amount: Number(amount), vendor_id: vendor.id, schedule_ids: chosen.map((t) => t.schedule_id) }),
      (data) => { setFlipped([]); setTyped(null); setForm((f) => ({ ...f, note: "" })); setShare(data.batch_id); });
  };

  if (!bookings) {
    return <Dialog title={`Pay ${vendor.name}`} onClose={onClose} wide>{error ? <p role="alert" style={{ fontSize: 13, color: C.red }}>{error}</p> : <p style={{ fontSize: 13, color: C.muted }}>Loading bookings…</p>}</Dialog>;
  }
  if (share !== null) {
    const batch = batches.find((b) => b.id === share);
    return <ShareDetails vendor={vendor} trips={batch ? batch.trips : chosen} bookings={bookings} payment={batch} onBack={() => setShare(null)} onClose={onClose} />;
  }

  return (
    <Dialog title={`Pay ${vendor.name}`} onClose={onClose} wide>
      <form onSubmit={save}>
        {open.length === 0 ? <p style={{ margin: "0 0 8px", fontSize: 14, color: C.muted }}>Nothing is left to pay right now.</p> : (
          <>
            <fieldset style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
              <legend style={{ fontSize: 13, fontWeight: 700, padding: 0, marginBottom: 8 }}>1. Which trips are you paying for?</legend>
              <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, maxHeight: 250, overflowY: "auto", padding: "2px 12px" }}>
                {open.map((t, i) => (
                  <label key={t.schedule_id} style={{ display: "flex", gap: 10, alignItems: "start", padding: "10px 0", borderTop: i ? `1px solid ${C.border}` : 0, fontSize: 13, cursor: "pointer" }}>
                    <input type="checkbox" checked={ticked(t)} onChange={() => toggle(t.schedule_id)} style={{ width: 16, height: 16, flexShrink: 0, marginTop: 2 }} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <strong style={{ overflowWrap: "anywhere" }}>{t.event_title}</strong>
                      <span style={{ display: "block", color: C.muted, marginTop: 2 }}>{t.start_datetime ? tripDates(t) : "Date deleted"}</span>
                      <span style={{ display: "block", color: C.muted }}>{plural(t.bookings, "booking")}, {t.people} × {money(t.rate)}{t.paid !== 0 ? `, ${money(t.paid)} paid` : ""}</span>
                    </span>
                    <span style={{ textAlign: "right", flexShrink: 0 }}>
                      <strong style={{ fontSize: 15 }}>{money(Math.abs(t.left))}</strong>
                      {t.left < 0 && <span style={{ display: "block", color: C.muted }}>paid ahead</span>}
                    </span>
                  </label>
                ))}
              </div>
              {open.some((t) => t.left < 0) && <p style={{ margin: "6px 0 0", fontSize: 12, color: C.muted }}>Tick a “paid ahead” trip to take that money off this payment.</p>}
            </fieldset>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", margin: "12px 0 18px", padding: "12px 14px", borderRadius: 10, background: "var(--bk-blue-bg)" }}>
              <span style={{ fontSize: 14 }}>{plural(sum(chosen, "bookings"), "booking")}, {plural(sum(chosen, "people"), "person", "people")}<br />Total <strong style={{ fontSize: 20, color: C.navy }}>{money(Math.max(0, total))}</strong></span>
              <button type="button" disabled={!chosen.length} onClick={() => setShare("")} style={{ ...btn(), padding: "10px 12px" }}><MessageCircle size={14} /> Send booking details</button>
            </div>

            <h3 style={{ margin: "0 0 8px", fontSize: 13 }}>2. Pay them in your UPI or bank app</h3>
            <PayTo vendor={vendor} onEdit={onEditVendor} />

            <h3 style={{ margin: "18px 0 8px", fontSize: 13 }}>3. Save the payment here</h3>
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 12 }}>
              <Field label="Amount paid (₹)"><input required type="number" inputMode="decimal" min="1" step="any" value={amount} onChange={(e) => setTyped(e.target.value)} style={inputStyle} /></Field>
              <Field label="Paid on"><input required type="date" max={indiaToday()} value={form.paid_on} onChange={set("paid_on")} style={inputStyle} /></Field>
              <Field label="Paid by"><select value={form.method} onChange={set("method")} style={inputStyle}>{["UPI", "Bank transfer", "Cash", "Other"].map((m) => <option key={m}>{m}</option>)}</select></Field>
              <Field label="UPI or bank reference (optional)"><input maxLength={300} value={form.note} onChange={set("note")} placeholder="The vendor sees this" style={inputStyle} /></Field>
            </div>
            {Number(amount) > 0 && Number(amount) < total && <p style={{ margin: "8px 0 0", fontSize: 13, color: C.muted }}>Part payment: the oldest trips are paid first, and {money(total - Number(amount))} stays left to pay.</p>}
          </>
        )}
        {error && <p role="alert" style={{ fontSize: 13, color: C.red, margin: "12px 0 0" }}>{error}</p>}

        {batches.length > 0 && (
          <details style={{ marginTop: 18 }} open={open.length === 0 || undefined}>
            <summary style={{ fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Earlier payments for many trips ({batches.length})</summary>
            <ul style={{ listStyle: "none", margin: "4px 0 0", padding: 0 }}>
              {batches.map((b) => (
                <li key={b.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "10px 0", borderBottom: `1px solid ${C.border}`, fontSize: 13 }}>
                  <span style={{ minWidth: 0 }}><strong style={{ fontSize: 15 }}>{money(b.amount)}</strong> by {b.method === "Other" ? "other way" : b.method}
                    <span style={{ display: "block", color: C.muted, overflowWrap: "anywhere" }}>{[fmtDay(b.paid_on), plural(b.trips.length, "trip"), b.note].filter(Boolean).join(", ")}</span>
                  </span>
                  {removing === b.id ? (
                    <span style={{ display: "flex", gap: 6 }}>
                      <button type="button" disabled={busy} onClick={() => send(() => API.delete(`/vendors/trips/payments/${b.payment_id}`), () => setRemoving(null))} style={btn("dangerSolid")}>Remove</button>
                      <button type="button" onClick={() => setRemoving(null)} style={btn()}>Keep</button>
                    </span>
                  ) : (
                    <span style={{ display: "flex", gap: 6 }}>
                      <button type="button" onClick={() => setShare(b.id)} style={{ ...btn(), padding: "9px 12px" }}><MessageCircle size={14} /> Send details</button>
                      <button type="button" aria-label={`Remove payment of ${money(b.amount)}`} onClick={() => setRemoving(b.id)} style={{ ...btn(), padding: 10 }}><Trash2 size={14} /></button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}

        <div className="bk-dialog-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 10 }}>
          <button type="button" onClick={onClose} style={btn()}>Close</button>
          {open.length > 0 && <button type="submit" disabled={busy || !chosen.length || !(total > 0) || !(Number(amount) > 0)} style={btn("primary")}>{busy ? "Saving…" : `Save payment${Number(amount) > 0 ? ` of ${money(Number(amount))}` : ""}`}</button>}
        </div>
      </form>
    </Dialog>
  );
}

/** Their UPI ID and bank details, each with a copy button. */
export function PayTo({ vendor, onEdit }) {
  const rows = [["UPI ID", vendor.upi_id], ["Account name", vendor.bank_holder], ["Account number", vendor.bank_account], ["IFSC", vendor.bank_ifsc]].filter(([, value]) => value);
  return (
    <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, padding: "4px 12px" }}>
      {rows.map(([label, value]) => (
        <div key={label} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "6px 0", fontSize: 14 }}>
          <span style={{ minWidth: 0, overflowWrap: "anywhere" }}><span style={{ color: C.muted, fontSize: 12, display: "block" }}>{label}</span>{value}</span>
          <CopyButton text={value} label={`Copy ${label}`} />
        </div>
      ))}
      <div style={{ padding: "8px 0", fontSize: 13, color: C.muted }}>
        {rows.length === 0 && "No UPI or bank details saved yet. "}
        {onEdit && <button type="button" onClick={onEdit} style={{ border: 0, background: "none", padding: 0, color: "var(--bk-blue)", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>{rows.length ? "Change details" : "Add UPI or bank details"}</button>}
      </div>
    </div>
  );
}

function CopyButton({ text, label, children }) {
  const [copied, setCopied] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
    } catch { /* not allowed here: the text can still be selected */ }
  };
  const done = copied === text;
  return <button type="button" onClick={copy} aria-label={children ? undefined : label} style={{ ...btn(), padding: "9px 12px", flexShrink: 0 }}>{done ? <><Check size={14} /> Copied</> : <><Copy size={14} /> {children || "Copy"}</>}</button>;
}

/** The message with every booking of these trips, and the payment once there is one. */
function ShareDetails({ vendor, trips, bookings, payment, onBack, onClose }) {
  const [names, setNames] = useState(false);
  const [edited, setEdited] = useState(null);
  const text = edited ?? settlementMessage(vendor, trips, bookings, payment, names);
  const mail = useVendorEmail(vendor, payment ? "Payment and booking details" : "Booking details", text);
  return (
    <Dialog title={payment ? "Send payment and booking details" : "Send booking details"} onClose={onClose} wide>
      <label style={{ display: "flex", gap: 9, alignItems: "start", fontSize: 13, margin: "4px 0 14px", cursor: "pointer" }}>
        <input type="checkbox" checked={names} onChange={() => { setNames((v) => !v); setEdited(null); }} style={{ marginTop: 2, width: 16, height: 16, flexShrink: 0 }} />
        <span>Customer names<span style={{ display: "block", fontSize: 12, color: C.muted }}>Only if the vendor needs them. Phone numbers are never added.</span></span>
      </label>
      <Field label="Message (you can edit it)">
        <textarea value={text} onChange={(e) => setEdited(e.target.value)} rows={15} style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit", lineHeight: 1.5 }} />
      </Field>
      <EmailStatus mail={mail} />
      <div className="bk-dialog-footer vp-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
        <button type="button" onClick={onBack} style={btn()}>Back</button>
        <CopyButton text={text}>Copy</CopyButton>
        {vendor.email && <EmailButton mail={mail} disabled={!text.trim()} />}
        <a href={whatsappLink(vendor.phone, text)} target="_blank" rel="noreferrer" style={{ ...btn("primary"), textDecoration: "none", justifyContent: "center", background: "#17803f" }}><MessageCircle size={14} /> Open in WhatsApp</a>
      </div>
      <style>{"@media(max-width:560px){.vp-footer>a{padding:12px!important}.vp-footer>a:last-child{grid-column:1/-1}}"}</style>
    </Dialog>
  );
}
