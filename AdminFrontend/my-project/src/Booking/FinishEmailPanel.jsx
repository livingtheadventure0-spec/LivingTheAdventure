import { useEffect, useState } from "react";
import { Eye } from "lucide-react";
import API from "../api";
import { Dialog } from "../components/AdminDialog";
import { errorText } from "../components/adminUi";
import { Button, Switch } from "../components/page";

/**
 * Top of Unpaid follow-up: the "Finish your booking" email switch.
 * On = people who start paying but stop get one friendly email after the wait
 * (checked every 15 minutes). Backend: Backend/finish_booking/api.py
 */

const C = { ink: "var(--bk-ink)", border: "var(--bk-border)", muted: "var(--bk-muted)", red: "var(--bk-red)" };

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
    <section aria-labelledby="fb-title" className="mb-5 rounded-2xl border border-[#E3E8F0] bg-white p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id="fb-title" className="text-base font-semibold text-[#0F172A]">"Finish your booking" email</h2>
          <p className="mt-0.5 text-sm text-[#5B6475]">{on
            ? `On: people get one email about ${waitText(settings.wait_minutes)} after they stop paying, with a link back to their trip.`
            : "Off. Turn on to email people by itself, once each, with a link back to their trip."}</p>
        </div>
        <Switch on={on} aria-labelledby="fb-title" disabled={busy} onClick={() => save({ enabled: !on }, (s) => (s.enabled ? "Turned on." : "Turned off."))} />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-[#5B6475]">
        <label htmlFor="fb-wait">Send after</label>
        <select id="fb-wait" value={settings.wait_minutes} disabled={busy} onChange={(e) => save({ wait_minutes: Number(e.target.value) }, () => "Saved.")}
          className="h-10 rounded-xl border border-[#E3E8F0] bg-white px-3 text-base text-[#0F172A] sm:text-sm">
          {WAITS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
        {sample && <Button icon={Eye} onClick={() => setPreview(sample)}>See the email</Button>}
        <span>This week: {data.totals?.emailed || 0} emailed, {data.totals?.paid_after_email || 0} booked after it</span>
        {note?.text && <span role="status" className={`font-medium ${note.ok ? "text-[#15803D]" : "text-[#B42318]"}`}>{note.text}</span>}
      </div>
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
