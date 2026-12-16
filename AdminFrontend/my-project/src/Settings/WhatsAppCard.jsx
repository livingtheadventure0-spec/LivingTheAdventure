import { useEffect, useState } from "react";
import { CircleAlert, CircleCheck, MessageCircle, Send } from "lucide-react";
import API from "../api";
import { errorText } from "../components/adminUi";

/**
 * Settings → WhatsApp confirmations. Sends the booking confirmation on
 * WhatsApp too (through AiSensy, or Meta's Cloud API). Stays off until the server has the
 * WhatsApp settings and the switch is on. Backend: Backend/whatsapp/api.py
 * Setup steps for the owner: docs/whatsapp-setup.md
 */

function ago(value) {
  if (!value) return "";
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value}Z`); // server times are UTC
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/** How each message went, saved when it was sent (so changing provider doesn't relabel old ones). */
const RESULTS = {
  sent: { label: "Sent", color: "text-[#15803D]" },
  accepted: { label: "Accepted", color: "text-[#15803D]" },
  unclear: { label: "Not sure", color: "text-[#B45309]", note: "No clear answer. Check before sending again, it may have gone." },
  failed: { label: "Not sent", color: "text-[#B42318]" },
};

export default function WhatsAppCard() {
  const [data, setData] = useState(null);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const [phone, setPhone] = useState("");
  const [testNote, setTestNote] = useState(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    API.get("/whatsapp/admin")
      .then(({ data: d }) => { if (!cancelled && d?.settings) setData(d); })
      .catch(() => { if (!cancelled) setHidden(true); }); // no access, or older server
    return () => { cancelled = true; };
  }, []);

  if (hidden || !data) return null;
  const on = data.settings.enabled;

  const toggle = async () => {
    setBusy(true);
    setNote(null);
    try {
      const { data: s } = await API.put("/whatsapp/admin/settings", { enabled: !on });
      setData((d) => ({ ...d, settings: s }));
      setNote({ ok: true, text: s.enabled ? "Turned on. New bookings get a WhatsApp confirmation." : "Turned off." });
    } catch (err) {
      setNote({ ok: false, text: errorText(err, "Couldn't save.") });
    } finally {
      setBusy(false);
    }
  };

  const test = async (e) => {
    e.preventDefault();
    setTesting(true);
    setTestNote(null);
    try {
      const { data: r } = await API.post("/whatsapp/admin/test", { phone });
      setTestNote({ ok: true, text: `${r.result === "accepted" ? "AiSensy accepted it for" : "Sent to"} ${r.to}. Check WhatsApp on that phone.` });
    } catch (err) {
      setTestNote({ ok: false, text: errorText(err, "Couldn't send the test.") });
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className="rounded-3xl border border-[#E3E8F0] bg-white p-6 shadow-sm md:p-7" aria-labelledby="wa-title">
      <style>{`
        .wa-switch { position: relative; width: 52px; height: 30px; border-radius: 999px; border: 0; cursor: pointer; padding: 0; flex-shrink: 0; transition: background .2s }
        .wa-switch span { position: absolute; top: 3px; left: 3px; width: 24px; height: 24px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.25); transition: transform .2s }
        .wa-switch[aria-checked="true"] span { transform: translateX(22px) }
        .wa-switch:focus-visible { outline: 3px solid #1E4FB4; outline-offset: 2px }
        .wa-switch:disabled { cursor: not-allowed; opacity: .5 }
      `}</style>
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF0FB] text-[#0F3D91]">
            <MessageCircle size={19} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 id="wa-title" className="text-lg font-serif text-[#0F172A]">WhatsApp confirmations</h2>
            <p className="mt-0.5 text-sm text-[#5B6475]">
              {on ? "On: every new booking also gets its confirmation on WhatsApp." : "Off: confirmations go by email only."}
            </p>
          </div>
        </div>
        <button type="button" role="switch" aria-checked={on} aria-labelledby="wa-title" className="wa-switch"
          disabled={busy || (!data.ready && !on)} onClick={toggle}
          style={{ background: on ? "#0F3D91" : "#B8C2D3" }}>
          <span />
        </button>
      </div>

      {!data.ready ? (
        <div className="mt-5 flex gap-2.5 rounded-2xl p-4 text-sm" style={{ background: "var(--bk-amber-bg)", color: "var(--bk-amber)", border: "1px solid var(--bk-border)" }}>
          <CircleAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">Not set up yet</p>
            <p className="mt-1 leading-relaxed">
              {data.provider === "meta"
                ? "Connect your WhatsApp Business number with Meta, then add "
                : "Connect your WhatsApp number in AiSensy, make a live API campaign for the booking template, then add "}
              {data.missing.join(" and ")} to the backend's settings on Vercel.
              The step-by-step guide is in <code className="rounded px-1" style={{ background: "var(--bk-card)" }}>docs/whatsapp-setup.md</code>.
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="mt-5 flex items-center gap-2 text-sm text-[#15803D]">
            <CircleCheck size={16} aria-hidden="true" /> Connected{data.provider === "aisensy" ? " through AiSensy" : ""} · {data.provider === "aisensy" ? "API campaign" : "message template"} "{data.template}"
          </div>
          <form onSubmit={test} className="mt-4 flex flex-col gap-2 sm:flex-row">
            <label htmlFor="wa-test" className="sr-only">Phone number for a test message</label>
            <input id="wa-test" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)}
              placeholder="Your mobile number, for a test"
              className="w-full rounded-xl border border-[#E3E8F0] bg-white px-3.5 py-2.5 text-base text-[#0F172A] outline-none focus:border-[#1E4FB4] sm:text-sm" />
            <button type="submit" disabled={testing || phone.replace(/\D/g, "").length < 10}
              className="flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0F3D91] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
              <Send size={15} /> {testing ? "Sending…" : "Send test"}
            </button>
          </form>
          {testNote && <p role="status" className={`mt-2 text-sm font-medium ${testNote.ok ? "text-[#15803D]" : "text-[#B42318]"}`}>{testNote.text}</p>}
        </>
      )}
      {note && <p role="status" className={`mt-3 text-sm font-medium ${note.ok ? "text-[#15803D]" : "text-[#B42318]"}`}>{note.text}</p>}

      {data.recent?.length > 0 && (
        <div className="mt-5 border-t border-[#E3E8F0] pt-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">Recent</p>
          {data.recent.some((r) => r.result === "accepted") && <p className="mb-3 text-xs text-[#5B6475]">"Accepted" means AiSensy took the message. To see if it was delivered, open the campaign in AiSensy.</p>}
          <ul className="space-y-2">
            {data.recent.map((r) => {
              const result = RESULTS[r.result] || RESULTS.failed;
              return (
              <li key={r.booking_id} className="flex items-start justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <span className="font-medium text-[#0F172A]">{r.name || "Customer"}</span>
                  <span className="text-[#5B6475]"> · {r.event_title}</span>
                  {(r.result === "unclear" || r.result === "failed") && <div className={`text-xs ${result.color}`}>{result.note || r.status}</div>}
                </div>
                <span className={`shrink-0 text-xs ${result.color}`}>{result.label} {ago(r.sent_at)}</span>
              </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
