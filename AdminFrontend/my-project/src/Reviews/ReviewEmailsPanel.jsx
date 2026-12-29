import { useState } from "react";
import { Eye, Send } from "lucide-react";
import API from "../api";
import { plural } from "../Dashboard/numbers";
import EmailPreview from "../components/EmailPreview";
import { errorText } from "../components/adminUi";
import { Button, Loading, Problem, Switch } from "../components/page";
import useLoad from "../hooks/useLoad";

/**
 * Reviews → "Ask for reviews": the "Rate your trip" email.
 * On = sent by itself at about 10 AM, N days after each trip ends.
 * Below: trips that ended lately, who got the email, who reviewed,
 * and a button to email the rest now. Backend: Backend/review_requests/api.py
 */

const SHOW = 8;
const loadEmails = () => API.get("/review-requests/admin").then(({ data }) => data);

function day(value) {
  const d = new Date(String(value).length === 10 ? `${value}T00:00:00` : value);
  return !value || Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

export default function ReviewEmails() {
  const { data, error, reload, setData } = useLoad(loadEmails, "Couldn't load the review emails.");
  const [showAll, setShowAll] = useState(false);
  const [preview, setPreview] = useState(null);

  if (!data?.settings) return error ? <Problem>{error}</Problem> : <Loading rows={3} />;
  const trips = data.trips || [];
  const replaceTrip = (trip) => setData((d) => ({ ...d, trips: d.trips.map((t) => (t.schedule_id === trip.schedule_id ? trip : t)) }));

  return (
    <>
      <Settings settings={data.settings} onPreview={trips[0] && (() => setPreview(trips[0]))}
        onSaved={(settings) => { setData((d) => ({ ...d, settings })); reload(); }} />
      <section aria-labelledby="ended-title" className="overflow-hidden rounded-2xl border border-[#E3E8F0] bg-white">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-4">
          <h2 id="ended-title" className="text-base font-semibold text-[#0F172A]">Trips that ended lately</h2>
          <p className="text-sm text-[#5B6475]">{data.totals?.emailed || 0} emailed, {data.totals?.reviewed || 0} reviewed</p>
        </div>
        {trips.length === 0
          ? <p className="border-t border-[#EBEFF5] px-5 py-8 text-center text-sm text-[#5B6475]">No trips ended in the last 60 days.</p>
          : (
            <ul className="divide-y divide-[#EBEFF5] border-t border-[#EBEFF5]">
              {(showAll ? trips : trips.slice(0, SHOW)).map((t) => <TripRow key={t.schedule_id} trip={t} settings={data.settings} today={data.today} onSent={replaceTrip} />)}
            </ul>
          )}
        {trips.length > SHOW && (
          <button type="button" onClick={() => setShowAll((v) => !v)} className="w-full border-t border-[#EBEFF5] py-3.5 text-sm font-medium text-[#1E4FB4] hover:bg-[#F8FAFD]">{showAll ? "Show fewer" : `Show all ${trips.length} trips`}</button>
        )}
      </section>
      {preview && <EmailPreview title="The email travellers get" url={`/review-requests/admin/${preview.schedule_id}/preview`} onClose={() => setPreview(null)} />}
    </>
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
    }
    setBusy(false);
  };

  return (
    <section aria-labelledby="re-title" className="mb-5 rounded-2xl border border-[#E3E8F0] bg-white p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id="re-title" className="text-base font-semibold text-[#0F172A]">"Rate your trip" email</h2>
          <p className="mt-0.5 text-sm leading-relaxed text-[#5B6475]">
            {on ? `On: sent at about 10 AM, ${plural(settings.days_after, "day")} after each trip ends.` : "Off: nothing is sent by itself. You can still email a trip below."}{" "}
            Each traveller gets it once, with a private link to write the review. People who already reviewed or didn't join are left out.
          </p>
        </div>
        <Switch on={on} aria-labelledby="re-title" disabled={busy} onClick={() => save({ enabled: !on }, (d) => (d.enabled ? "Turned on." : "Turned off."))} />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-[#5B6475]">
        <label htmlFor="re-days">Send it</label>
        <select id="re-days" value={settings.days_after} disabled={busy} onChange={(e) => save({ days_after: Number(e.target.value) }, () => "Saved.")}
          className="h-10 rounded-xl border border-[#E3E8F0] bg-white px-3 text-base text-[#0F172A] sm:text-sm">
          {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{plural(n, "day")} after the trip</option>)}
        </select>
        {onPreview && <Button icon={Eye} onClick={onPreview}>See the email</Button>}
        {note && <span role="status" className={`font-medium ${note.ok ? "text-[#15803D]" : "text-[#B42318]"}`}>{note.text}</span>}
      </div>
    </section>
  );
}

function TripRow({ trip: t, settings, today, onSent }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);

  const send = async () => {
    setBusy(true);
    setNote(null);
    try {
      const { data } = await API.post(`/review-requests/admin/${t.schedule_id}/send`);
      onSent(data.trip);
      setNote({ ok: !data.failed?.length, text: `Emailed ${plural(data.sent, "traveller")}.${data.failed?.length ? ` Couldn't email: ${data.failed.join(", ")}.` : ""}` });
    } catch (err) {
      setNote({ ok: false, text: errorText(err, "Couldn't send. Please try again.") });
    }
    setBusy(false);
  };

  const bySelf = settings.enabled && !t.auto_window_over;
  const [text, tone] = t.travellers === 0 ? ["No travellers on this trip", "text-[#5B6475]"]
    : t.waiting === 0 ? [t.emailed ? "Everyone with an email has it" : "Nobody left to email", "text-[#15803D]"]
    : bySelf ? [t.auto_on > today ? `Goes out by itself on ${day(t.auto_on)}` : "Goes out with the next daily run", "text-[#1E4FB4]"]
    : [`${t.waiting} not emailed yet`, "text-[#B45309]"];

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
      <div className="min-w-0 flex-1 basis-60">
        <p className="break-words text-sm font-semibold text-[#0F172A]">{t.event_title}</p>
        <p className="mt-0.5 text-sm text-[#5B6475]">
          {[`Ended ${day(t.ended_on)}`, plural(t.travellers, "booking"), `${t.emailed} emailed`, `${t.reviewed} reviewed${t.average ? ` (${t.average} out of 5)` : ""}`, t.no_email > 0 && `${t.no_email} without email`].filter(Boolean).join(" · ")}
        </p>
        <p role={note ? "status" : undefined} className={`mt-0.5 text-sm ${note ? (note.ok ? "text-[#15803D]" : "text-[#B42318]") : tone}`}>{note ? note.text : text}</p>
      </div>
      {t.waiting > 0 && <Button icon={Send} disabled={busy} onClick={send}>{busy ? "Sending…" : `Email ${t.waiting} now`}</Button>}
    </li>
  );
}
