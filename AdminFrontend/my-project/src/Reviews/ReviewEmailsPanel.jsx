import { useEffect, useState } from "react";
import { ChevronDown, Eye, Mail, Send, Star } from "lucide-react";
import API from "../api";
import { Dialog } from "../components/AdminDialog";
import { btn, errorText } from "../components/adminUi";

/**
 * Top of the Reviews page: the "Rate your trip" email.
 * On = sent automatically at about 10 AM, N days after each trip ends.
 * Below: trips that ended lately, who got the email, who reviewed,
 * and a button to email the rest now.
 * Backend: Backend/review_requests/api.py
 */

const C = {
  card: "var(--bk-card)", navy: "var(--bk-navy)", ink: "var(--bk-ink)", border: "var(--bk-border)",
  muted: "var(--bk-muted)", track: "var(--bk-track)", green: "var(--bk-green)", greenBg: "var(--bk-green-bg)",
  amber: "var(--bk-amber)", amberBg: "var(--bk-amber-bg)", red: "var(--bk-red)", blue: "var(--bk-blue)", blueBg: "var(--bk-blue-bg)",
};

const SHOW = 4;

function day(value) {
  if (!value) return "";
  const d = new Date(String(value).length === 10 ? `${value}T00:00:00` : value);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

export default function ReviewEmailsPanel({ onReviewsMayChange }) {
  const [data, setData] = useState(null);
  const [hidden, setHidden] = useState(false); // no access, or an older backend
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    let cancelled = false;
    API.get("/review-requests/admin")
      .then(({ data: d }) => { if (!cancelled) { setData(d); setError(""); } })
      .catch((err) => {
        if (cancelled) return;
        const status = err?.response?.status;
        if (status === 403 || status === 404) setHidden(true);
        else setError(errorText(err, "Couldn't load the review emails."));
      });
    return () => { cancelled = true; };
  }, [reloadKey]);

  if (hidden) return null;
  if (error) return <p style={{ margin: "0 0 16px", fontSize: 12, color: C.red }}>{error}</p>;
  if (!data?.settings) return null;

  const trips = data.trips || [];
  const visible = showAll ? trips : trips.slice(0, SHOW);
  const replaceTrip = (trip) => setData((d) => ({ ...d, trips: d.trips.map((t) => (t.schedule_id === trip.schedule_id ? trip : t)) }));

  return (
    <section aria-labelledby="re-title" style={{ background: C.card, border: `1px solid ${data.settings.enabled ? C.blue : C.border}`, borderRadius: 14, marginBottom: 18, overflow: "hidden" }}>
      <style>{`
        .re-switch { position: relative; width: 52px; height: 30px; border-radius: 999px; border: 0; cursor: pointer; padding: 0; flex-shrink: 0; transition: background .2s }
        .re-switch span { position: absolute; top: 3px; left: 3px; width: 24px; height: 24px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.25); transition: transform .2s }
        .re-switch[aria-checked="true"] span { transform: translateX(22px) }
        .re-switch:focus-visible { outline: 3px solid #1E4FB4; outline-offset: 2px }
        .re-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 12px; align-items: center }
        .re-btn:active { transform: scale(.97) }
        @media (max-width: 640px) {
          .re-row { grid-template-columns: 1fr }
          .re-row-actions { display: grid !important; grid-template-columns: 1fr }
          .re-row-actions > * { justify-content: center; padding: 11px 10px !important }
        }
      `}</style>

      <Settings
        settings={data.settings}
        onSaved={(settings) => { setData((d) => ({ ...d, settings })); setReloadKey((k) => k + 1); }}
        onPreview={trips[0] ? () => setPreview(trips[0]) : null}
      />

      <div style={{ borderTop: `1px solid ${C.border}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "12px 16px 4px", flexWrap: "wrap" }}>
          <h3 style={{ margin: 0, fontSize: 13, fontWeight: 700 }}>Trips that ended lately</h3>
          <span style={{ fontSize: 12, color: C.muted }}>
            {data.totals?.emailed || 0} emailed · {data.totals?.reviewed || 0} reviewed
          </span>
        </div>
        {trips.length === 0 ? (
          <p style={{ margin: 0, padding: "8px 16px 16px", fontSize: 12, color: C.muted }}>No trips ended in the last 60 days.</p>
        ) : (
          <>
            {visible.map((t) => (
              <TripRow key={t.schedule_id} trip={t} settings={data.settings} today={data.today}
                onSent={(trip) => { replaceTrip(trip); onReviewsMayChange?.(); }} onPreview={() => setPreview(t)} />
            ))}
            {trips.length > SHOW && (
              <button className="re-btn" onClick={() => setShowAll((v) => !v)}
                style={{ width: "100%", border: 0, borderTop: `1px solid ${C.border}`, background: "transparent", color: C.blue, fontSize: 12, fontWeight: 700, padding: 12, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
                {showAll ? "Show fewer" : `Show all ${trips.length} trips`}
                <ChevronDown size={14} style={{ transform: showAll ? "rotate(180deg)" : undefined }} />
              </button>
            )}
          </>
        )}
      </div>

      {preview && <PreviewDialog trip={preview} onClose={() => setPreview(null)} />}
    </section>
  );
}

function Settings({ settings, onSaved, onPreview }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const on = settings.enabled;

  const save = async (body, okText) => {
    setBusy(true);
    setNote(null);
    try {
      const { data } = await API.put("/review-requests/admin/settings", body);
      onSaved(data);
      setNote({ ok: true, text: okText(data) });
    } catch (err) {
      setNote({ ok: false, text: errorText(err, "Couldn't save. Please try again.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ padding: 16 }}>
      <div style={{ display: "flex", gap: 14, alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center", minWidth: 0 }}>
          <span style={{ width: 40, height: 40, borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", background: on ? C.blueBg : C.track, color: on ? C.blue : C.muted, flexShrink: 0 }}>
            <Mail size={20} />
          </span>
          <div style={{ minWidth: 0 }}>
            <h2 id="re-title" style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>"Rate your trip" email</h2>
            <div style={{ fontSize: 12, color: on ? C.green : C.muted, fontWeight: 600, marginTop: 2, lineHeight: 1.45 }}>
              {on
                ? `On: sent at about 10 AM, ${settings.days_after} ${settings.days_after === 1 ? "day" : "days"} after each trip ends`
                : "Off: nothing is sent automatically. You can still email a trip below."}
            </div>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby="re-title"
          disabled={busy}
          onClick={() => save({ enabled: !on }, (d) => (d.enabled ? "Turned on. Travellers get the email after each trip." : "Turned off."))}
          className="re-switch"
          style={{ background: on ? "#0F3D91" : "#B8C2D3", opacity: busy ? 0.6 : 1 }}
        >
          <span />
        </button>
      </div>

      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 14 }}>
        <label htmlFor="re-days" style={{ fontSize: 12, color: C.muted }}>Send it</label>
        <select
          id="re-days"
          value={settings.days_after}
          disabled={busy}
          onChange={(e) => save({ days_after: Number(e.target.value) }, () => "Saved.")}
          style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 10px", background: C.card, color: C.ink, fontSize: 16 }}
        >
          {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n} {n === 1 ? "day" : "days"} after the trip</option>)}
        </select>
        {onPreview && (
          <button className="re-btn" onClick={onPreview} style={btn()}>
            <Eye size={14} /> See the email
          </button>
        )}
      </div>
      <p style={{ margin: "10px 0 0", fontSize: 12, color: C.muted, lineHeight: 1.6 }}>
        Each traveller gets it once. It has a private link to the review form, so they don't need to sign in. People who already wrote a review, or were marked as not joining, don't get it.
      </p>
      {note?.text && <p role="status" style={{ margin: "8px 0 0", fontSize: 12, fontWeight: 600, color: note.ok ? C.green : C.red }}>{note.text}</p>}
    </div>
  );
}

function TripRow({ trip: t, settings, today, onSent, onPreview }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);

  const send = async () => {
    setBusy(true);
    setNote(null);
    try {
      const { data } = await API.post(`/review-requests/admin/${t.schedule_id}/send`);
      onSent(data.trip);
      const failed = data.failed?.length ? ` Couldn't email: ${data.failed.join(", ")}.` : "";
      setNote({ ok: !data.failed?.length, text: `Emailed ${data.sent} ${data.sent === 1 ? "traveller" : "travellers"}.${failed}` });
    } catch (err) {
      setNote({ ok: false, text: errorText(err, "Couldn't send. Please try again.") });
    } finally {
      setBusy(false);
    }
  };

  let status;
  if (t.travellers === 0) status = { text: "No travellers on this trip", color: C.muted };
  else if (t.waiting === 0) status = { text: t.emailed ? "Everyone with an email has it" : "Everyone has reviewed", color: C.green };
  else if (settings.enabled && !t.auto_window_over && t.auto_on > today) status = { text: `Sends automatically ${day(t.auto_on)}`, color: C.blue };
  else if (settings.enabled && !t.auto_window_over) status = { text: "Sends with the next daily run", color: C.blue };
  else status = { text: `${t.waiting} not emailed yet`, color: C.amber };

  return (
    <div className="re-row" style={{ padding: "12px 16px", borderTop: `1px solid ${C.border}` }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.event_title}</div>
        <div style={{ fontSize: 12, color: C.muted, marginTop: 3, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <span>Ended {day(t.ended_on)}</span>
          <span aria-hidden="true">·</span>
          <span>{t.travellers} {t.travellers === 1 ? "booking" : "bookings"}</span>
          <span aria-hidden="true">·</span>
          <span>{t.emailed} emailed</span>
          <span aria-hidden="true">·</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 3, color: t.reviewed ? C.ink : C.muted, fontWeight: t.reviewed ? 600 : 400 }}>
            {t.reviewed} reviewed{t.average ? <> · {t.average}<Star size={11} fill="#F5B301" color="#F5B301" /></> : null}
          </span>
          {t.no_email > 0 && <><span aria-hidden="true">·</span><span>{t.no_email} without email</span></>}
        </div>
        <div style={{ fontSize: 12, fontWeight: 600, color: status.color, marginTop: 4 }}>{status.text}</div>
        {note?.text && <div role="status" style={{ fontSize: 12, fontWeight: 600, color: note.ok ? C.green : C.red, marginTop: 4 }}>{note.text}</div>}
      </div>
      <div className="re-row-actions" style={{ display: "flex", gap: 8 }}>
        {t.waiting > 0 && (
          <button className="re-btn" onClick={send} disabled={busy} style={{ ...btn("primary"), opacity: busy ? 0.6 : 1 }}>
            <Send size={13} /> {busy ? "Sending…" : `Email ${t.waiting} now`}
          </button>
        )}
        {t.waiting === 0 && t.travellers > 0 && (
          <button className="re-btn" onClick={onPreview} style={btn()}>
            <Eye size={13} /> See email
          </button>
        )}
      </div>
    </div>
  );
}

function PreviewDialog({ trip, onClose }) {
  const [mail, setMail] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    API.get(`/review-requests/admin/${trip.schedule_id}/preview`)
      .then(({ data }) => { if (!cancelled) setMail(data); })
      .catch((err) => { if (!cancelled) setError(errorText(err, "Couldn't load the email.")); });
    return () => { cancelled = true; };
  }, [trip.schedule_id]);

  return (
    <Dialog title="The email travellers get" onClose={onClose} wide>
      {error && <p style={{ color: C.red, fontSize: 13 }}>{error}</p>}
      {!mail && !error && <p style={{ color: C.muted, fontSize: 13 }}>Loading…</p>}
      {mail && (
        <>
          <p style={{ margin: "0 0 10px", fontSize: 12, color: C.muted }}>
            Subject: <strong style={{ color: C.ink }}>{mail.subject}</strong> · Example for {mail.to_name}
          </p>
          <iframe title="Email preview" srcDoc={mail.html} sandbox="" style={{ width: "100%", height: "60vh", border: `1px solid ${C.border}`, borderRadius: 10, background: "#f4f4f5" }} />
        </>
      )}
    </Dialog>
  );
}
