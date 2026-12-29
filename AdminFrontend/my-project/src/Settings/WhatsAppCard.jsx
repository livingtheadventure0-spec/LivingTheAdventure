import { useState } from "react";
import { Send } from "lucide-react";
import API from "../api";
import { errorText } from "../components/adminUi";
import { Button, Loading, Problem, Switch, Tag } from "../components/page";
import useLoad from "../hooks/useLoad";
import Card from "./Card";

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
  sent: { label: "Sent", tone: "green" },
  accepted: { label: "Accepted", tone: "green" },
  unclear: { label: "Not sure", tone: "amber", note: "No clear answer. Check before sending again, it may have gone." },
  failed: { label: "Not sent", tone: "red" },
};

const fetchWhatsApp = () => API.get("/whatsapp/admin").then(({ data }) => data);

export default function WhatsAppCard() {
  const { data, loading, error, setData } = useLoad(fetchWhatsApp, "Couldn't load the WhatsApp settings.");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const [phone, setPhone] = useState("");
  const [testNote, setTestNote] = useState(null);
  const [testing, setTesting] = useState(false);

  if (!data) return loading ? <Loading rows={2} /> : <Problem>{error}</Problem>;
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

  const said = (n) => n && <p role="status" className={`mt-3 text-sm font-medium ${n.ok ? "text-[#15803D]" : "text-[#B42318]"}`}>{n.text}</p>;

  return (
    <div className="space-y-4">
      <Card title="WhatsApp confirmations" text={on ? "On. Every new booking also gets its confirmation on WhatsApp." : "Off. Confirmations go by email only."}
        action={(data.ready || on) && <Switch on={on} disabled={busy} onClick={toggle} aria-label="WhatsApp confirmations" />}>
        {data.ready ? (
          <>
            <p className="text-sm text-[#15803D]">Connected{data.provider === "aisensy" ? " through AiSensy" : ""}, {data.provider === "aisensy" ? "API campaign" : "message template"} “{data.template}”.</p>
            <form onSubmit={test} className="mt-4 flex flex-col gap-2 sm:max-w-md sm:flex-row">
              <input aria-label="Phone number for a test message" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Your mobile number"
                className="h-10 w-full rounded-xl border border-[#E3E8F0] bg-white px-3.5 text-base text-[#0F172A] outline-none placeholder:text-[#5B6475] focus:border-[#1E4FB4] sm:text-sm" />
              <Button type="submit" icon={Send} disabled={testing || phone.replace(/\D/g, "").length < 10}>{testing ? "Sending…" : "Send a test"}</Button>
            </form>
            {said(testNote)}
          </>
        ) : (
          <div className="rounded-xl bg-[#FEF4E6] p-4 text-sm leading-relaxed text-[#B45309]">
            <p className="font-semibold">Not connected yet</p>
            <p className="mt-1">
              {data.provider === "meta"
                ? "First connect your WhatsApp Business number with Meta. "
                : "First connect your WhatsApp number in AiSensy and make a live API campaign for the booking message. "}
              Then the website&apos;s server needs {data.missing.join(" and ")}. The steps are in docs/whatsapp-setup.md in the project. Bookings are not affected, customers get their confirmation by email.
            </p>
          </div>
        )}
        {said(note)}
      </Card>
      {data.recent?.length > 0 && (
        <Card title="Last messages" text={data.recent.some((r) => r.result === "accepted") ? "“Accepted” means AiSensy took the message. To see if it was delivered, open the campaign in AiSensy." : ""}>
          <ul className="divide-y divide-[#EBEFF5]">
            {data.recent.map((r) => {
              const result = RESULTS[r.result] || RESULTS.failed;
              return (
                <li key={r.booking_id} className="flex items-start justify-between gap-3 py-3 text-sm first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="font-medium text-[#0F172A]">{r.name || "Customer"}</p>
                    <p className="text-[#5B6475]">{[r.event_title, ago(r.sent_at)].filter(Boolean).join(" · ")}</p>
                    {["unclear", "failed"].includes(r.result) && <p className="mt-0.5 break-words text-xs text-[#5B6475]">{result.note || r.status}</p>}
                  </div>
                  <Tag tone={result.tone}>{result.label}</Tag>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
