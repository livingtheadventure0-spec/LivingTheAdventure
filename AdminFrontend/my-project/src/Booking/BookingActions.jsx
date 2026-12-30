import { useEffect, useMemo, useState } from "react";
import { Ban, Check, FileText, Plus, RotateCcw, UserX } from "lucide-react";
import API from "../api";
import { Dialog, Field } from "../components/AdminDialog";
import { Button } from "../components/page";
import { btn, errorText, inputStyle, labelStyle } from "../components/adminUi";

/**
 * Admin actions on bookings:
 *  - cancel a booking, optionally refunding (part of) a Razorpay payment
 *  - mark whether the traveller turned up
 *  - add a booking the customer paid by cash / UPI / bank transfer
 *  - download the payment receipt PDF (Backend/receipts)
 */

const PAID = ["SUCCESS", "REFUNDED", "PARTIALLY_REFUNDED"];

async function downloadReceipt(bookingId) {
  try {
    const res = await API.get(`/receipts/admin/${bookingId}`, { responseType: "blob" });
    const name = /filename="([^"]+)"/.exec(res.headers?.["content-disposition"] || "")?.[1] || `Receipt-${String(bookingId).slice(0, 8)}.pdf`;
    const url = URL.createObjectURL(res.data);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (err) {
    // Errors come back as a Blob because of responseType: read the message out of it.
    let detail = "";
    try { detail = JSON.parse(await err?.response?.data?.text?.())?.detail || ""; } catch { /* not JSON */ }
    throw new Error(typeof detail === "string" && detail ? detail : errorText(err, "Couldn't get the receipt."), { cause: err });
  }
}

const C = {
  card: "var(--bk-card)", navy: "var(--bk-navy)", ink: "var(--bk-ink)", border: "var(--bk-border)",
  muted: "var(--bk-muted)", green: "var(--bk-green)", greenBg: "var(--bk-green-bg)", red: "var(--bk-red)",
  redBg: "var(--bk-red-bg)", redBorder: "var(--bk-red-border)", soft: "var(--bk-soft)",
};

const METHODS = [
  { value: "UPI", label: "UPI" },
  { value: "CASH", label: "Cash" },
  { value: "BANK_TRANSFER", label: "Bank transfer" },
  { value: "OTHER", label: "Other" },
];

function money(value) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(value || 0));
}


/* ------------------------------------------------------------------ */
/* Actions shown under an opened booking                               */
/* ------------------------------------------------------------------ */

export function BookingActionBar({ booking: b, onChanged }) {
  const [cancelOpen, setCancelOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const status = String(b.booking_status || "").toUpperCase();
  const [receiptBusy, setReceiptBusy] = useState(false);

  const receipt = async () => {
    setReceiptBusy(true);
    setError("");
    try {
      await downloadReceipt(b.booking_id);
    } catch (err) {
      setError(err.message);
    } finally {
      setReceiptBusy(false);
    }
  };

  const mark = async (attended) => {
    setBusy(true);
    setError("");
    try {
      await API.post(`/payments/admin/${b.booking_id}/attendance`, { attended });
      onChanged();
    } catch (err) {
      setError(errorText(err, "Couldn't save."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="bk-action-bar" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", paddingTop: 16, borderTop: `1px solid ${C.border}` }}>
        <style>{".bk-action-bar button:disabled{opacity:.45;cursor:wait}@media(max-width:700px){.bk-action-bar>span[data-spacer]{display:none}.bk-action-bar>button{flex:1 1 40%;justify-content:center;padding:11px 10px!important}.bk-action-bar>.bk-attend-label{flex-basis:100%}}"}</style>
        {status === "CONFIRMED" && (
          <>
            <span className="bk-attend-label" style={{ fontSize: 13, color: C.muted, marginRight: 4 }}>
              On the trip day:{" "}
              <strong style={{ color: C.ink }}>
                {b.attended === true ? "Came" : b.attended === false ? "Didn't come" : "Not marked"}
              </strong>
            </span>
            {b.attended !== true && <button disabled={busy} onClick={() => mark(true)} style={btn()}><Check size={13} /> Came</button>}
            {b.attended !== false && <button disabled={busy} onClick={() => mark(false)} style={btn()}><UserX size={13} /> Didn't come</button>}
            {b.attended != null && <button disabled={busy} onClick={() => mark(null)} style={btn()}><RotateCcw size={13} /> Clear</button>}
          </>
        )}
        <span data-spacer style={{ flex: 1 }} />
        {PAID.includes(String(b.payment_status || "").toUpperCase()) && (
          <button disabled={receiptBusy} onClick={receipt} style={btn()}><FileText size={13} /> {receiptBusy ? "Preparing…" : "Receipt"}</button>
        )}
        {status !== "CANCELLED" && (
          <button onClick={() => setCancelOpen(true)} style={btn("danger")}><Ban size={13} /> Cancel booking</button>
        )}
      </div>
      {error && <div style={{ marginTop: 8, fontSize: 12, color: C.red }}>{error}</div>}
      {cancelOpen && <CancelDialog booking={b} onClose={() => setCancelOpen(false)} onDone={() => { setCancelOpen(false); onChanged(); }} />}
    </div>
  );
}

function CancelDialog({ booking: b, onClose, onDone }) {
  const paidOnline = String(b.payment_status).toUpperCase() === "SUCCESS" && !!b.razorpay_payment_id;
  const refundable = Math.max(0, Number(b.amount_paid || 0) - Number(b.refunded_amount || 0));
  const [refund, setRefund] = useState(paidOnline ? "full" : "none");
  const [amount, setAmount] = useState(String(refundable));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refundAmount = refund === "full" ? refundable : refund === "part" ? Number(amount || 0) : 0;
  const invalid = refund === "part" && (!(refundAmount > 0) || refundAmount > refundable);

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      await API.post(`/payments/admin/${b.booking_id}/cancel`, { reason, refund_amount: refundAmount });
      onDone();
    } catch (err) {
      setError(errorText(err, "Couldn't cancel. Please try again."));
      setBusy(false);
    }
  };

  return (
    <Dialog title="Cancel booking" onClose={onClose}>
      <p style={{ margin: "0 0 14px", fontSize: 13, color: C.muted }}>
        {b.user_name || "Customer"} · {b.event_title} · {b.number_of_people} {b.number_of_people === 1 ? "person" : "people"}
      </p>

      {paidOnline ? (
        <fieldset style={{ border: 0, padding: 0, margin: "0 0 14px" }}>
          <legend style={labelStyle}>Refund through Razorpay (paid {money(b.amount_paid)})</legend>
          {[
            ["full", `Full refund: ${money(refundable)}`],
            ["part", "Part refund (keep a cancellation fee)"],
            ["none", "No refund"],
          ].map(([value, label]) => (
            <label key={value} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, marginBottom: 6 }}>
              <input type="radio" name="refund" checked={refund === value} onChange={() => setRefund(value)} /> {label}
            </label>
          ))}
          {refund === "part" && (
            <input type="number" min="1" max={refundable} value={amount} onChange={(e) => setAmount(e.target.value)} style={{ ...inputStyle, marginTop: 4, maxWidth: 200 }} aria-label="Refund amount in rupees" />
          )}
        </fieldset>
      ) : (
        <p style={{ fontSize: 12, color: C.muted, background: C.soft, padding: 10, borderRadius: 8, margin: "0 0 14px" }}>
          {String(b.payment_status).toUpperCase() === "SUCCESS"
            ? "This booking was paid by cash / UPI, not online. If you return money, do it yourself."
            : "Nothing was paid for this booking, so there's nothing to refund."}
        </p>
      )}

      <label style={labelStyle} htmlFor="cancel-reason">Reason (only admins see this)</label>
      <input id="cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. customer asked, trip cancelled" style={inputStyle} />

      {refundAmount > 0 && (
        <p style={{ fontSize: 12, color: C.red, background: C.redBg, padding: 10, borderRadius: 8, margin: "14px 0 0" }}>
          {money(refundAmount)} will go back to the customer's card / UPI. This can't be undone.
        </p>
      )}
      {error && <p style={{ fontSize: 12, color: C.red, margin: "12px 0 0" }}>{error}</p>}

      <div className="bk-dialog-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
        <button onClick={onClose} style={btn()}>Keep booking</button>
        <button onClick={submit} disabled={busy || invalid} style={btn("dangerSolid")}>
          {busy ? "Working…" : refundAmount > 0 ? `Cancel and refund ${money(refundAmount)}` : "Cancel booking"}
        </button>
      </div>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Add a booking paid by cash / UPI                                    */
/* ------------------------------------------------------------------ */

export function AddOfflineBookingButton({ onSaved }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button kind="primary" icon={Plus} onClick={() => setOpen(true)}>Cash / UPI booking</Button>
      {open && <OfflineBookingDialog onClose={() => setOpen(false)} onSaved={() => { setOpen(false); onSaved(); }} />}
    </>
  );
}

function OfflineBookingDialog({ onClose, onSaved }) {
  const [events, setEvents] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [now] = useState(() => Date.now());
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState({
    event_id: "", schedule_id: "", pickup_uuid: "", number_of_people: 1,
    name: "", phone: "", email: "", amount_paid: "", payment_method: "UPI", note: "", send_email: true,
  });
  const [amountTouched, setAmountTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([
      API.get("/events/", { params: { skip: 0, limit: 500 } }),
      API.get("/event-schedules/", { params: { limit: 500 } }),
    ])
      .then(([e, s]) => { setEvents(e.data || []); setSchedules(s.data || []); })
      .catch((err) => setLoadError(errorText(err, "Couldn't load trips.")));
  }, []);

  // Upcoming departures only, grouped under their trip.
  const departures = useMemo(() => {
    return schedules.filter((s) => {
      const start = new Date(s.schedule_data?.basic_details?.start_datetime || 0).getTime();
      return start > now && (s.schedule_data?.pickups || []).length > 0;
    });
  }, [schedules, now]);
  const tripIds = new Set(departures.map((s) => String(s.event_id)));
  const trips = events.filter((e) => tripIds.has(String(e.event_id)));
  const tripDepartures = departures
    .filter((s) => String(s.event_id) === String(form.event_id))
    .sort((a, b) => new Date(a.schedule_data.basic_details.start_datetime) - new Date(b.schedule_data.basic_details.start_datetime));
  const departure = tripDepartures.find((s) => String(s.schedule_id) === String(form.schedule_id));
  const pickups = departure?.schedule_data?.pickups || [];
  const pickup = pickups.find((p) => p.pickup_uuid === form.pickup_uuid);
  // Each pickup has its own vehicle; "room" is what its biggest vehicle can still take (null = no limit).
  const seats = pickup && "room" in pickup ? pickup.room : departure?.schedule_data?.pickups?.some((p) => "room" in p) ? null : departure?.schedule_data?.capacity_pricing?.seats_available;
  const fullPrice = pickup ? Number(pickup.price_per_person || 0) * Number(form.number_of_people || 0) : 0;
  const amount = amountTouched ? form.amount_paid : (fullPrice ? String(fullPrice) : "");

  const set = (key, value) => setForm((f) => {
    const next = { ...f, [key]: value };
    if (key === "event_id") { next.schedule_id = ""; next.pickup_uuid = ""; }
    if (key === "schedule_id") next.pickup_uuid = "";
    return next;
  });

  const ready = form.event_id && form.schedule_id && form.pickup_uuid && form.name.trim() && form.phone.trim()
    && Number(form.number_of_people) >= 1 && amount !== "" && Number(amount) >= 0;

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      await API.post("/payments/admin/offline-booking", {
        ...form,
        number_of_people: Number(form.number_of_people),
        amount_paid: Number(amount),
        email: form.email.trim() || null,
      });
      onSaved();
    } catch (err) {
      setError(errorText(err, "Couldn't save the booking."));
      setBusy(false);
    }
  };

  const dateLabel = (s) => new Date(s.schedule_data.basic_details.start_datetime).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

  return (
    <Dialog title="Add cash / UPI booking" onClose={onClose} wide>
      <p style={{ margin: "0 0 16px", fontSize: 12, color: C.muted }}>
        For customers who paid you directly. The booking is saved as confirmed and shows in bookings and the trip sheet.
      </p>
      {loadError && <p style={{ color: C.red, fontSize: 12 }}>{loadError}</p>}

      <div className="offline-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Trip" full>
          <select value={form.event_id} onChange={(e) => set("event_id", e.target.value)} style={inputStyle}>
            <option value="">Choose a trip…</option>
            {trips.map((t) => <option key={t.event_id} value={t.event_id}>{t.title}</option>)}
          </select>
        </Field>
        <Field label="Departure date">
          <select value={form.schedule_id} onChange={(e) => set("schedule_id", e.target.value)} style={inputStyle} disabled={!form.event_id}>
            <option value="">Choose a date…</option>
            {tripDepartures.map((s) => <option key={s.schedule_id} value={s.schedule_id}>{dateLabel(s)}</option>)}
          </select>
        </Field>
        <Field label="Pickup point">
          <select value={form.pickup_uuid} onChange={(e) => set("pickup_uuid", e.target.value)} style={inputStyle} disabled={!departure}>
            <option value="">Choose a pickup…</option>
            {pickups.map((p) => (
              <option key={p.pickup_uuid} value={p.pickup_uuid}>
                {[p.pickup_point, p.city_name].filter(Boolean).join(", ")} · {money(p.price_per_person)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={`People${seats != null ? ` (up to ${seats})` : ""}`}>
          <input type="number" min="1" value={form.number_of_people} onChange={(e) => set("number_of_people", e.target.value)} style={inputStyle} />
        </Field>
        <Field label={`Amount received${fullPrice ? ` (full price ${money(fullPrice)})` : ""}`}>
          <input type="number" min="0" value={amount} onChange={(e) => { setAmountTouched(true); set("amount_paid", e.target.value); }} style={inputStyle} />
        </Field>
        <Field label="Customer name">
          <input value={form.name} onChange={(e) => set("name", e.target.value)} style={inputStyle} />
        </Field>
        <Field label="Mobile number">
          <input value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="10-digit number" inputMode="tel" style={inputStyle} />
        </Field>
        <Field label="Email (optional)">
          <input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} style={inputStyle} />
        </Field>
        <Field label="Paid by">
          <select value={form.payment_method} onChange={(e) => set("payment_method", e.target.value)} style={inputStyle}>
            {METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </Field>
        <Field label="Note (optional, e.g. UPI reference)" full>
          <input value={form.note} onChange={(e) => set("note", e.target.value)} style={inputStyle} />
        </Field>
      </div>

      {form.email.trim() && (
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, marginTop: 12 }}>
          <input type="checkbox" checked={form.send_email} onChange={(e) => set("send_email", e.target.checked)} />
          Email the booking confirmation to the customer
        </label>
      )}
      {error && <p style={{ fontSize: 12, color: C.red, margin: "12px 0 0" }}>{error}</p>}

      <div className="bk-dialog-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
        <button onClick={onClose} style={btn()}>Close</button>
        <button onClick={submit} disabled={!ready || busy} style={btn("primary")}>{busy ? "Saving…" : "Save booking"}</button>
      </div>
      <style>{"@media(max-width:560px){.offline-grid{grid-template-columns:1fr!important}}"}</style>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
