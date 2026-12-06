import { useEffect, useState } from "react";
import { Eye, MailCheck } from "lucide-react";
import API from "../api";
import { Dialog } from "../components/AdminDialog";
import { btn, errorText } from "../components/adminUi";

/**
 * Top of Unpaid follow-up: the "Finish your booking" email switch.
 * On = people who start paying but stop get one friendly email after the wait
 * (checked every 15 minutes). Backend: Backend/finish_booking/api.py
 */

const C = {
  card: "var(--bk-card)", ink: "var(--bk-ink)", border: "var(--bk-border)", muted: "var(--bk-muted)",
  track: "var(--bk-track)", green: "var(--bk-green)", red: "var(--bk-red)", blue: "var(--bk-blue)", blueBg: "var(--bk-blue-bg)",
};

const WAITS = [[30, "30 minutes"], [60, "1 hour"], [120, "2 hours"], [180, "3 hours"], [360, "6 hours"]];
const waitText = (m) => (WAITS.find(([v]) => v === m)?.[1] || `${m} minutes`);

export default function FinishEmailPanel({ reloadKey }) {
  const [data, setData] = useState(null);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    let cancelled = false;
    API.get("/finish-booking/admin")
      .then(({ data: d }) => { if (!cancelled && d?.settings) setData(d); })
      .catch((err) => { if (!cancelled && [403, 404].includes(err?.response?.status)) setHidden(true); });
    return () => { cancelled = true; };
  }, [reloadKey]);

  if (hidden || !data) return null;
  const { settings } = data;
  const on = settings.enabled;
  const sample = (data.tries || [])[0];

  const save = async (body, okText) => {
    setBusy(true);
    setNote(null);
    try {
      const { data: s } = await API.put("/finish-booking/admin/settings", body);
      setData((d) => ({ ...d, settings: s }));
      setNote({ ok: true, text: okText(s) });
    } catch (err) {
      setNote({ ok: false, text: errorText(err, "Couldn't save. Please try again.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="fb-title" style={{ background: C.card, border: `1px solid ${on ? C.blue : C.border}`, borderRadius: 14, padding: 16, marginBottom: 18 }}>
      <style>{`
        .fb-switch { position: relative; width: 52px; height: 30px; border-radius: 999px; border: 0; cursor: pointer; padding: 0; flex-shrink: 0; transition: background .2s }
        .fb-switch span { position: absolute; top: 3px; left: 3px; width: 24px; height: 24px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.25); transition: transform .2s }
        .fb-switch[aria-checked="true"] span { transform: translateX(22px) }
        .fb-switch:focus-visible { outline: 3px solid #1E4FB4; outline-offset: 2px }
      `}</style>
      <div style={{ display: "flex", gap: 14, alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center", minWidth: 0 }}>
          <span style={{ width: 40, height: 40, borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", background: on ? C.blueBg : C.track, color: on ? C.blue : C.muted, flexShrink: 0 }}>
            <MailCheck size={20} />
          </span>
          <div style={{ minWidth: 0 }}>
            <h2 id="fb-title" style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>"Finish your booking" email</h2>
            <div style={{ fontSize: 12, color: on ? C.green : C.muted, fontWeight: 600, marginTop: 2, lineHeight: 1.45 }}>
              {on ? `On: sent about ${waitText(settings.wait_minutes)} after someone stops paying` : "Off: follow up by hand below"}
            </div>
          </div>
        </div>
        <button type="button" role="switch" aria-checked={on} aria-labelledby="fb-title" disabled={busy} className="fb-switch"
          onClick={() => save({ enabled: !on }, (s) => (s.enabled ? "Turned on." : "Turned off."))}
          style={{ background: on ? "#0F3D91" : "#B8C2D3", opacity: busy ? 0.6 : 1 }}>
          <span />
        </button>
      </div>

      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 14 }}>
        <label htmlFor="fb-wait" style={{ fontSize: 12, color: C.muted }}>Wait</label>
        <select id="fb-wait" value={settings.wait_minutes} disabled={busy}
          onChange={(e) => save({ wait_minutes: Number(e.target.value) }, () => "Saved.")}
          style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 10px", background: C.card, color: C.ink, fontSize: 16 }}>
          {WAITS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
        {sample && (
          <button onClick={() => setPreview(sample)} style={btn()}>
            <Eye size={14} /> See the email
          </button>
        )}
      </div>

      <p style={{ margin: "12px 0 0", fontSize: 12, color: C.muted, lineHeight: 1.6 }}>
        This week: <strong style={{ color: C.ink }}>{data.totals?.emailed || 0}</strong> emailed ·{" "}
        <strong style={{ color: C.green }}>{data.totals?.paid_after_email || 0}</strong> booked after the email.
        {" "}Each person gets it once per trip date, with a link back to that date. Nobody is emailed if they paid since, the trip is full or has started.
      </p>
      {note?.text && <p role="status" style={{ margin: "8px 0 0", fontSize: 12, fontWeight: 600, color: note.ok ? C.green : C.red }}>{note.text}</p>}

      {preview && <PreviewDialog bookingId={preview.booking_id} onClose={() => setPreview(null)} />}
    </section>
  );
}

function PreviewDialog({ bookingId, onClose }) {
  const [mail, setMail] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    API.get(`/finish-booking/admin/${bookingId}/preview`)
      .then(({ data }) => { if (!cancelled) setMail(data); })
      .catch((err) => { if (!cancelled) setError(errorText(err, "Couldn't load the email.")); });
    return () => { cancelled = true; };
  }, [bookingId]);
  return (
    <Dialog title="The email customers get" onClose={onClose} wide>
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
