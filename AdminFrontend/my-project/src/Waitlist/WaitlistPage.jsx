import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, Mail, MessageCircle, Phone, Send } from "lucide-react";
import API from "../api";
import { plural } from "../Dashboard/numbers";
import { errorText } from "../components/adminUi";
import { whatsappLink } from "../components/contact";
import { Button, Figures, Loading, Nothing, Page, Problem, Tag } from "../components/page";
import useLoad from "../hooks/useLoad";

/**
 * Seat waitlist: customers who tapped "Notify me" on a full trip date.
 * When the team opens seats on that date (Events → edit the date), everyone
 * waiting is emailed automatically. "Email them now" is here as a backup.
 * Backend: Backend/seat_alerts/api.py
 */

const loadDates = () => API.get("/seat-alerts/admin").then(({ data }) => data.dates || []);
const people = (n) => plural(n, "person", "people");

function day(value, options = { day: "numeric", month: "short" }) {
  const d = new Date(value);
  return !value || Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", options);
}

function dateRange(start, end) {
  const withYear = { weekday: "short", day: "numeric", month: "short", year: "numeric" };
  return !end || day(start) === day(end) ? day(start, withYear) : `${day(start, { weekday: "short", day: "numeric", month: "short" })} to ${day(end, withYear)}`;
}

export default function WaitlistPage() {
  const { data, loading, error, reload } = useLoad(loadDates, "Couldn't load the waitlist.");
  const dates = data || [];
  const sum = (key) => dates.reduce((n, d) => n + (d[key] || 0), 0);

  return (
    <Page narrow title="Seat waitlist" text="Customers who tapped “Notify me” on a full date. Open more seats on that date and everyone waiting is emailed straight away." onRefresh={reload} loading={loading}>
      <Problem>{error}</Problem>
      {dates.length > 0 && <Figures items={[{ label: "Trip dates", value: dates.length }, { label: "Customers waiting", value: sum("waiting") }, { label: "Seats they want", value: sum("people_waiting") }]} />}
      {!data ? loading && <Loading rows={3} /> : dates.length === 0
        ? <Nothing title="Nobody is waiting">When a date is full, the website shows a “Notify me” button. Customers who tap it show here.</Nothing>
        : <div className="space-y-4">{dates.map((d) => <DateCard key={d.schedule_id} d={d} onSent={reload} />)}</div>}
    </Page>
  );
}

function DateCard({ d, onSent }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null); // { ok, text }
  const full = d.seats != null && d.seats <= 0;

  const emailNow = async () => {
    setBusy(true);
    setNote(null);
    try {
      const { data } = await API.post(`/seat-alerts/admin/${d.schedule_id}/notify`);
      const failed = data.failed?.length ? ` Couldn't reach: ${data.failed.join(", ")}.` : "";
      setNote({ ok: !failed, text: `${data.sent ? `Emailed ${people(data.sent)}.` : "Nobody new to email."}${failed}` });
      if (data.sent) onSent();
    } catch (err) {
      setNote({ ok: false, text: errorText(err, "Couldn't send the emails.") });
    }
    setBusy(false);
  };

  return (
    <article className="overflow-hidden rounded-2xl border border-[#E3E8F0] bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5">
        <div className="min-w-0 flex-1 basis-64">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <h2 className="min-w-0 break-words text-base font-semibold text-[#0F172A]"><Link to={`/admin/events/${d.event_id}`} className="hover:underline">{d.event_title}</Link></h2>
            <Tag tone={full ? "red" : "green"}>{full ? "Full" : d.seats == null ? "Open" : `${plural(d.seats, "seat")} open`}</Tag>
          </div>
          <p className="mt-0.5 text-sm text-[#5B6475]">{dateRange(d.start_datetime, d.end_datetime)}</p>
          <p className="mt-0.5 text-sm text-[#5B6475]">{[`${d.waiting} waiting`, d.notified > 0 && `${d.notified} emailed`, d.booked > 0 && `${d.booked} booked`].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to={`/admin/events/${d.event_id}`} className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#E3E8F0] bg-white px-3.5 text-sm font-medium text-[#334155] hover:bg-[#F8FAFD]"><CalendarDays size={16} aria-hidden="true" />{full ? "Open seats" : "Edit date"}</Link>
          {!full && d.waiting > 0 && <Button kind="primary" icon={Send} disabled={busy} onClick={emailNow}>{busy ? "Sending…" : `Email ${d.waiting} now`}</Button>}
        </div>
        {full && d.waiting > 0 && <p className="basis-full text-sm text-[#5B6475]">{people(d.people_waiting)} {d.people_waiting === 1 ? "wants" : "want"} a seat. Raise “Seats available” on this date and they are emailed by themselves.</p>}
        {note && <p role="status" className={`basis-full text-sm font-medium ${note.ok ? "text-[#15803D]" : "text-[#B42318]"}`}>{note.text}</p>}
      </div>

      <ul className="divide-y divide-[#EBEFF5] border-t border-[#EBEFF5]">
        {d.alerts.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
            <div className="min-w-0 flex-1 basis-56">
              <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <Link to={`/admin/users/${a.user_id}`} className="min-w-0 break-words text-sm font-semibold text-[#0F172A] hover:underline">{a.name || "Customer"}</Link>
                {a.booked ? <Tag tone="green">Booked</Tag> : a.notified_at ? <Tag tone="blue">Emailed {day(a.notified_at)}</Tag> : <Tag tone="amber">Waiting</Tag>}
              </p>
              <p className="mt-0.5 break-words text-sm text-[#5B6475]">Wants {plural(a.people || 1, "seat")} · asked {day(a.created_at)} · {a.email}</p>
            </div>
            <div className="flex gap-2">
              {a.phone && <Button icon={Phone} href={`tel:${a.phone}`} aria-label={`Call ${a.name || a.phone}`} />}
              {a.phone && <Button kind="whatsapp" icon={MessageCircle} href={whatsappLink(a.phone, `Hi${a.name ? ` ${a.name.split(" ")[0]}` : ""}, this is Living The Adventure about ${d.event_title} on ${day(d.start_datetime)}.`)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${a.name || a.phone}`} />}
              <Button icon={Mail} href={`mailto:${a.email}`} aria-label={`Email ${a.email}`} />
            </div>
          </li>
        ))}
      </ul>
    </article>
  );
}
