import { useEffect, useMemo, useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";
import API from "../api";
import { Dialog, Field } from "../components/AdminDialog";
import { btn, C, errorText, inputStyle } from "../components/adminUi";
import { tripDates, whatsappLink } from "../Trips/tripText";
import { EmailButton, EmailStatus } from "./EmailSend";
import { useVendorEmail } from "./useVendorEmail";
import { vendorMessage } from "./vendorText";

/** Send one trip date's details to a vendor or driver, on WhatsApp or email. Starts on `firstTrip`, or on `eventId`'s next trip.
 *  `vendorTrips`: the dates this vendor runs for us, which add our rate and the amount to pay. */
export default function SendTripDialog({ vendor, departures, eventId, scheduleId: firstTrip = "", vendorTrips = [], onClose, onDriverSaved }) {
  const linked = departures.filter((d) => vendor.event_ids.includes(d.event_id));
  const others = departures.filter((d) => !vendor.event_ids.includes(d.event_id));
  const isDriver = vendor.kind === "driver";

  const [scheduleId, setScheduleId] = useState(firstTrip || (eventId ? departures.find((d) => d.event_id === eventId) : linked[0])?.schedule_id || "");
  const [loaded, setLoaded] = useState(null); // { id, trip } or { id, error }
  const [include, setInclude] = useState({ pickups: true, coordinator: true, money: true, names: false, phones: false });
  const [note, setNote] = useState("");
  const [edited, setEdited] = useState(null); // the message, once changed by hand
  const [copied, setCopied] = useState(false);
  const [driver, setDriver] = useState({ busy: false, error: "", savedOn: "" });

  useEffect(() => {
    if (!scheduleId) return undefined;
    let cancelled = false;
    API.get(`/trips/${scheduleId}`)
      .then(({ data }) => { if (!cancelled) setLoaded({ id: scheduleId, trip: data }); })
      .catch((err) => { if (!cancelled) setLoaded({ id: scheduleId, error: errorText(err, "Couldn't load this trip.") }); });
    return () => { cancelled = true; };
  }, [scheduleId]);

  const current = loaded?.id === scheduleId ? loaded : null;
  const trip = current?.trip;
  const run = vendorTrips.find((t) => t.schedule_id === scheduleId) || null;
  const ready = useMemo(() => (trip ? vendorMessage(trip, vendor, include, note, run) : ""), [trip, vendor, include, note, run]);
  const text = edited ?? ready;

  const mail = useVendorEmail(vendor, trip ? `${trip.event_title}: ${tripDates(trip)}` : "", text);

  // Changing an option writes the message again, so hand edits are dropped.
  const change = (fn) => { fn(); setEdited(null); setCopied(false); };
  const toggle = (key) => change(() => setInclude((v) => ({ ...v, [key]: !v[key], ...(key === "names" && v.names ? { phones: false } : {}) })));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch { /* not allowed here: the text can still be selected */ }
  };

  const saveDriver = async () => {
    setDriver({ busy: true, error: "", savedOn: "" });
    try {
      await API.post(`/vendors/${vendor.id}/drive`, { schedule_id: scheduleId });
      setDriver({ busy: false, error: "", savedOn: scheduleId });
      onDriverSaved();
    } catch (err) {
      setDriver({ busy: false, error: errorText(err, "Couldn't save the driver."), savedOn: "" });
    }
  };

  const option = (d) => <option key={d.schedule_id} value={d.schedule_id}>{tripDates(d)} · {d.event_title}</option>;
  const tripDriver = driver.savedOn === scheduleId && scheduleId ? vendor.name : trip?.sheet?.driver_name;
  const linkStyle = (kind, extra = {}) => ({ ...btn(kind), textDecoration: "none", justifyContent: "center", ...extra, ...(trip ? {} : { opacity: 0.45, pointerEvents: "none" }) });

  return (
    <Dialog title={`Send trip details to ${vendor.name}`} onClose={onClose} wide>
      {departures.length === 0 ? (
        <p style={{ fontSize: 13, color: C.muted }}>There are no upcoming trips. Add a date to an event first.</p>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14 }}>
          <Field label="Which trip?">
            <select value={scheduleId} onChange={(e) => change(() => setScheduleId(e.target.value))} style={inputStyle}>
              <option value="">Choose a trip date</option>
              {linked.length > 0 && <optgroup label="Events they work on">{linked.map(option)}</optgroup>}
              {others.length > 0 && <optgroup label="Other events">{others.map(option)}</optgroup>}
            </select>
          </Field>

          {current?.error && <p role="alert" style={{ margin: 0, fontSize: 13, color: C.red }}>{current.error}</p>}
          {scheduleId && !current && <p style={{ margin: 0, fontSize: 13, color: C.muted }}>Loading trip details…</p>}

          {trip && (
            <>
              <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
                <legend style={{ fontSize: 11, color: C.muted, marginBottom: 8, padding: 0 }}>What to include</legend>
                <div className="vendor-send-options" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px 16px" }}>
                  <Option checked={include.pickups} onChange={() => toggle("pickups")} title="Pickup points and people at each" />
                  <Option checked={include.coordinator} onChange={() => toggle("coordinator")} title={run ? "Trip coordinator" : "Our coordinator's phone"}
                    hint={trip.sheet?.coordinator_name ? "" : run ? "None saved yet, so the message asks the vendor for one." : "No coordinator is saved for this trip yet."} />
                  {run && <Option checked={include.money} onChange={() => toggle("money")} title="Our rate and amount to pay" />}
                  <Option checked={include.names} onChange={() => toggle("names")} title="Customer names" hint="Only if they need the list." />
                  <Option checked={include.phones} disabled={!include.names} onChange={() => toggle("phones")} title="Customer phone numbers" hint="Private. Share only when needed." />
                </div>
              </fieldset>

              <Field label="Extra note (optional)">
                <input value={note} onChange={(e) => change(() => setNote(e.target.value))} placeholder="e.g. 12 veg and 3 non-veg dinners" style={inputStyle} />
              </Field>

              <Field label="Message (you can edit it)">
                <textarea value={text} onChange={(e) => { setEdited(e.target.value); setCopied(false); }} rows={12} style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit", lineHeight: 1.5 }} />
              </Field>

              {isDriver && (
                <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, padding: 12, display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
                  <div style={{ fontSize: 13, minWidth: 0, flex: "1 1 220px" }}>
                    Driver saved on this trip: <strong>{tripDriver || "none"}</strong>
                    <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>Customers see the saved driver in their trip messages.</div>
                    {driver.error && <div role="alert" style={{ fontSize: 12, color: C.red, marginTop: 4 }}>{driver.error}</div>}
                  </div>
                  {tripDriver !== vendor.name && (
                    <button type="button" onClick={saveDriver} disabled={driver.busy} style={btn()}>
                      {driver.busy ? "Saving…" : tripDriver ? `Change to ${vendor.name}` : `Save ${vendor.name}`}
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      <EmailStatus mail={mail} />
      <div className="bk-dialog-footer vendor-send-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
        <button type="button" onClick={copy} disabled={!trip} style={btn()}>{copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}</button>
        {vendor.email && <EmailButton mail={mail} disabled={!trip || !text.trim()} />}
        <a href={trip ? whatsappLink(vendor.phone, text) : undefined} aria-disabled={!trip} target="_blank" rel="noreferrer" style={linkStyle("primary", { background: "#17803f" })}>
          <MessageCircle size={14} /> Open in WhatsApp
        </a>
      </div>
      <style>{`
        @media (max-width: 560px) {
          .vendor-send-options { grid-template-columns: 1fr !important }
          .vendor-send-footer > a { padding: 12px !important }
          .vendor-send-footer > a:last-child { grid-column: 1 / -1 }
        }
      `}</style>
    </Dialog>
  );
}

function Option({ checked, onChange, title, hint, disabled }) {
  return (
    <label style={{ display: "flex", gap: 9, alignItems: "start", fontSize: 13, opacity: disabled ? 0.5 : 1, cursor: disabled ? "default" : "pointer" }}>
      <input type="checkbox" checked={checked} onChange={onChange} disabled={disabled} style={{ marginTop: 2, width: 16, height: 16, flexShrink: 0 }} />
      <span>{title}{hint && <span style={{ display: "block", fontSize: 11, color: C.muted, marginTop: 1 }}>{hint}</span>}</span>
    </label>
  );
}
