import { useState } from "react";
import { Trash2 } from "lucide-react";
import API from "../api";
import { Dialog, Field } from "../components/AdminDialog";
import { btn, C, errorText, inputStyle } from "../components/adminUi";

const SERVICES = ["Runs the trip", "Stay / hotel", "Food", "Transport", "Equipment", "Local guide", "Activity", "Photography", "Other"];
const EMPTY = {
  kind: "vendor", name: "", contact_name: "", phone: "", email: "", service: "Stay / hotel", area: "",
  vehicle_details: "", seats: "", commission_type: "percent", commission_value: "", upi_id: "", bank_holder: "", bank_account: "", bank_ifsc: "", notes: "", is_active: true, event_ids: [],
};

/** Add or edit a vendor, driver (and the events they work on) or travel partner (and their commission). */
export default function VendorForm({ vendor, events, onClose, onSaved }) {
  const isNew = !vendor.id;
  const [form, setForm] = useState(() => ({ ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, vendor[k] ?? EMPTY[k]])) }));
  const [eventSearch, setEventSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (key) => (e) => { const { value } = e.target; setForm((f) => ({ ...f, [key]: value })); };

  const isDriver = form.kind === "driver";
  const isB2B = form.kind === "b2b";
  const word = isDriver ? "driver" : isB2B ? "travel partner" : "vendor";
  const percent = form.commission_type === "percent";
  const services = !form.service || SERVICES.includes(form.service) ? SERVICES : [form.service, ...SERVICES];
  const shownEvents = events.filter((e) => e.title.toLowerCase().includes(eventSearch.trim().toLowerCase()));
  const toggleEvent = (id) => setForm((f) => ({
    ...f, event_ids: f.event_ids.includes(id) ? f.event_ids.filter((x) => x !== id) : [...f.event_ids, id],
  }));

  const save = async (e) => {
    e.preventDefault();
    if (form.phone.replace(/\D/g, "").length < 10) { setError("Enter a 10-digit mobile number."); return; }
    setBusy(true);
    setError("");
    try {
      const payload = { ...form, seats: form.seats === "" ? null : Number(form.seats), commission_value: isB2B ? Number(form.commission_value) : null, commission_type: isB2B ? form.commission_type : null };
      const { data } = isNew ? await API.post("/vendors", payload) : await API.put(`/vendors/${vendor.id}`, payload);
      onSaved(isNew ? data : null);
    } catch (err) {
      setError(errorText(err, "Couldn't save."));
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setError("");
    try {
      await API.delete(`/vendors/${vendor.id}`);
      onSaved(null);
    } catch (err) {
      setError(errorText(err, "Couldn't remove."));
      setBusy(false);
    }
  };

  return (
    <Dialog title={isNew ? `Add ${word}` : `Edit ${vendor.name}`} onClose={onClose} wide>
      <form onSubmit={save}>
        <div role="group" aria-label="Who are you adding?" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8, marginBottom: 14 }}>
          {[["vendor", "Vendor", "Runs trips, hotel, food…"], ["driver", "Driver", "With a vehicle"], ["b2b", "Travel partner", "Sells your events"]].map(([kind, label, hint]) => {
            const on = form.kind === kind;
            return (
              <button key={kind} type="button" aria-pressed={on} onClick={() => setForm((f) => ({ ...f, kind }))}
                style={{ textAlign: "left", padding: "10px 12px", borderRadius: 10, cursor: "pointer", color: C.ink, background: on ? "var(--bk-blue-bg)" : C.card, border: `1px solid ${on ? "var(--bk-blue)" : C.border}` }}>
                <span style={{ display: "block", fontSize: 13, fontWeight: 700 }}>{label}</span>
                <span style={{ display: "block", fontSize: 12, color: C.muted, marginTop: 2 }}>{hint}</span>
              </button>
            );
          })}
        </div>

        <div className="vendor-form-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <Field label={isDriver ? "Driver's name" : isB2B ? "Company or person" : "Business name"}><input required maxLength={120} value={form.name} onChange={set("name")} style={inputStyle} /></Field>
          <Field label="Mobile number (WhatsApp)"><input required maxLength={30} value={form.phone} onChange={set("phone")} inputMode="tel" placeholder="10-digit number" style={inputStyle} /></Field>
          {isDriver ? (
            <>
              <Field label="Vehicle and number"><input maxLength={200} value={form.vehicle_details} onChange={set("vehicle_details")} placeholder="Tempo Traveller · MH-04 AB 1234" style={inputStyle} /></Field>
              <Field label="Seats (optional)"><input type="number" min="1" max="100" value={form.seats} onChange={set("seats")} placeholder="17" style={inputStyle} /></Field>
            </>
          ) : isB2B ? (
            <>
              <Field label="Commission type">
                <select value={form.commission_type} onChange={set("commission_type")} style={inputStyle}>
                  <option value="percent">% of the price</option>
                  <option value="fixed">Fixed ₹ amount</option>
                </select>
              </Field>
              <Field label={percent ? "Commission per person (%)" : "Commission per person (₹)"}>
                <input required type="number" min="0.1" max={percent ? 100 : 100000} step="any" value={form.commission_value} onChange={set("commission_value")} placeholder={percent ? "10" : "300"} style={inputStyle} />
              </Field>
              <Field label="Contact person (optional)" full><input maxLength={120} value={form.contact_name} onChange={set("contact_name")} style={inputStyle} /></Field>
            </>
          ) : (
            <>
              <Field label="What they provide">
                <select value={form.service} onChange={set("service")} style={inputStyle}>{services.map((s) => <option key={s}>{s}</option>)}</select>
              </Field>
              <Field label="Contact person (optional)"><input maxLength={120} value={form.contact_name} onChange={set("contact_name")} style={inputStyle} /></Field>
            </>
          )}
          <Field label="Email (optional)"><input type="email" maxLength={200} value={form.email} onChange={set("email")} style={inputStyle} /></Field>
          <Field label="Town or area (optional)"><input maxLength={120} value={form.area} onChange={set("area")} placeholder="e.g. Lonavala" style={inputStyle} /></Field>
        </div>

        {!isB2B && !isDriver && (
          <fieldset style={{ border: 0, margin: "16px 0 0", padding: 0, minWidth: 0 }}>
            <legend style={{ fontSize: 13, fontWeight: 700, padding: 0, marginBottom: 8 }}>Where to pay them <span style={{ fontWeight: 400, color: C.muted }}>(optional)</span></legend>
            <div className="vendor-form-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <Field label="UPI ID"><input maxLength={120} value={form.upi_id} onChange={set("upi_id")} placeholder="name@bank" autoCapitalize="none" autoComplete="off" spellCheck={false} style={inputStyle} /></Field>
              <Field label="Bank account name"><input maxLength={120} value={form.bank_holder} onChange={set("bank_holder")} autoComplete="off" style={inputStyle} /></Field>
              <Field label="Bank account number"><input maxLength={40} inputMode="numeric" value={form.bank_account} onChange={set("bank_account")} autoComplete="off" style={inputStyle} /></Field>
              <Field label="IFSC"><input maxLength={20} value={form.bank_ifsc} onChange={set("bank_ifsc")} placeholder="ABCD0123456" autoCapitalize="characters" autoComplete="off" spellCheck={false} style={inputStyle} /></Field>
            </div>
          </fieldset>
        )}

        {isB2B && (
          <p style={{ margin: "16px 0 0", padding: "10px 12px", borderRadius: 10, background: "var(--bk-soft)", fontSize: 13, lineHeight: 1.5, color: C.muted }}>
            They sign in on the website with this mobile number and land on their dashboard. Set their price on each event in <strong>Event deals</strong>.
          </p>
        )}

        {!isB2B && <fieldset style={{ border: 0, margin: "16px 0 0", padding: 0, minWidth: 0 }}>
          <legend style={{ fontSize: 13, fontWeight: 700, padding: 0, marginBottom: 8 }}>
            Events they work on <span style={{ fontWeight: 400, color: C.muted }}>({form.event_ids.length} chosen)</span>
          </legend>
          {events.length > 8 && <input value={eventSearch} onChange={(e) => setEventSearch(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} placeholder="Search events" aria-label="Search events" style={{ ...inputStyle, marginBottom: 8 }} />}
          <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, maxHeight: 190, overflowY: "auto", padding: "4px 12px" }}>
            {shownEvents.map((e) => (
              <label key={e.event_id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "8px 0", fontSize: 13, cursor: "pointer" }}>
                <input type="checkbox" checked={form.event_ids.includes(e.event_id)} onChange={() => toggleEvent(e.event_id)} style={{ width: 16, height: 16, flexShrink: 0 }} />
                <span>{e.title}</span>
              </label>
            ))}
            {shownEvents.length === 0 && <p style={{ fontSize: 13, color: C.muted, margin: "8px 0" }}>{events.length ? "No event matches." : "No events yet."}</p>}
          </div>
        </fieldset>}

        <div style={{ marginTop: 14 }}>
          <Field label="Notes for your team (optional)">
            <textarea value={form.notes} maxLength={3000} onChange={set("notes")} rows={2} placeholder="Rates, timings, anything to remember" style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }} />
          </Field>
        </div>

        {!isNew && (
          <label style={{ display: "flex", gap: 10, alignItems: "start", fontSize: 13, marginTop: 14 }}>
            <input type="checkbox" checked={form.is_active} onChange={(e) => { const on = e.target.checked; setForm((f) => ({ ...f, is_active: on })); }} style={{ marginTop: 2, width: 16, height: 16 }} />
            <span>Active<span style={{ display: "block", fontSize: 12, color: C.muted }}>Untick if you no longer work with them.</span></span>
          </label>
        )}

        {error && <p role="alert" style={{ fontSize: 13, color: C.red, margin: "12px 0 0" }}>{error}</p>}

        {!isNew && (
          <div style={{ marginTop: 16, paddingTop: 12, borderTop: `1px solid ${C.border}` }}>
            {confirmDelete ? (
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
                <span style={{ color: C.red }}>Remove {vendor.name}? This can't be undone.</span>
                <button type="button" onClick={remove} disabled={busy} style={btn("dangerSolid")}>Remove</button>
                <button type="button" onClick={() => setConfirmDelete(false)} style={btn()}>Keep</button>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)} style={{ ...btn(), color: C.red, border: 0, background: "transparent", padding: 0 }}><Trash2 size={13} /> Remove {word}</button>
            )}
          </div>
        )}

        <div className="bk-dialog-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
          <button type="button" onClick={onClose} style={btn()}>Close</button>
          <button type="submit" disabled={busy || !form.name.trim() || !form.phone.trim()} style={btn("primary")}>{busy ? "Saving…" : isNew ? `Add ${word}` : "Save"}</button>
        </div>
      </form>
      <style>{"@media(max-width:560px){.vendor-form-grid{grid-template-columns:1fr!important}}"}</style>
    </Dialog>
  );
}
