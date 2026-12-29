import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Check, EyeOff, MessageCircle, Phone, RotateCcw } from "lucide-react";
import API from "../api";
import { errorText } from "../components/adminUi";
import { whatsappLink } from "../components/contact";
import { Button, Figures, Loading, Nothing, Page, Problem, Tabs, Tag } from "../components/page";
import useLoad from "../hooks/useLoad";
import { plural, rupees } from "../Dashboard/numbers";
import { momentText, tripDateText } from "./bookingFilters";
import { fetchAllBookings } from "./fetchBookings";
import FinishEmailPanel from "./FinishEmailPanel";

/**
 * People who started booking a coming trip but didn't pay: one card per person
 * and trip date (several tries count as one). They leave the list by themselves
 * once they pay or the trip starts. An unpaid booking doesn't hold a seat.
 */

const WEBSITE = "https://www.livingtheadventure.in";
const TABS = [["TODO", "To contact"], ["CONTACTED", "Contacted"], ["HIDDEN", "Hidden"]];

// Marks used to be saved in the browser; keep the ones made before they moved to the server.
const oldMarks = (() => {
  try { return JSON.parse(localStorage.getItem("lta_unpaid_followup_marks")) || {}; } catch { return {}; }
})();

function forgetOldMark(key) {
  if (!oldMarks[key]) return;
  delete oldMarks[key];
  localStorage.setItem("lta_unpaid_followup_marks", JSON.stringify(oldMarks));
}

const loadBookings = async () => ({ bookings: await fetchAllBookings(), at: Date.now() });
const upper = (value) => String(value || "").toUpperCase();
// Server times are UTC without saying so.
const ms = (value) => (value ? Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value}Z`) : 0);

function ago(value, now) {
  const minutes = Math.max(0, Math.round((now - ms(value)) / 60000));
  if (minutes < 60) return `${Math.max(1, minutes)} min ago`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)} h ago`;
  return `${plural(Math.round(minutes / 1440), "day")} ago`;
}

function message(p) {
  const name = (p.user_name || "").split(" ")[0];
  return [
    `Hi${name ? ` ${name}` : ""}, this is Living The Adventure.`,
    `We saw you started booking ${(p.event_title || "a trip").trim()} (${tripDateText(p)}) but the payment didn't go through.`,
    `If you still want to come, you can finish your booking here: ${WEBSITE}/eventDetails/${p.event_internal_id}`,
    "Any questions? Just reply to this message.",
  ].join("\n\n");
}

/** One entry per person and trip date, newest try first. */
function peopleToContact(bookings, now) {
  const keyOf = (b) => `${b.user_id}|${b.schedule_id}`;
  const booked = new Set(bookings.filter((b) => upper(b.payment_status) === "SUCCESS" || upper(b.booking_status) === "CONFIRMED").map(keyOf));
  const people = new Map();
  for (const b of [...bookings].sort((x, y) => ms(y.created_at) - ms(x.created_at))) {
    const key = keyOf(b);
    // Only real unfinished tries: not cancelled or refunded, and the trip still exists and is ahead.
    if (upper(b.booking_status) !== "PENDING" || booked.has(key) || !b.event_internal_id) continue;
    if (!b.event_start_datetime || Date.parse(`${b.event_start_datetime.slice(0, 16)}+05:30`) < now) continue;
    const person = people.get(key);
    if (person) {
      person.tries += 1;
      if (ms(b.finish_reminded_at) > ms(person.emailed)) person.emailed = b.finish_reminded_at;
      continue;
    }
    // A mark belongs to the newest try, so somebody who tries again comes back on the list.
    const old = oldMarks[key];
    const mark = b.followup_status
      ? { status: b.followup_status, at: b.followup_at, by: b.followup_by }
      : old && ms(old.at) > ms(b.created_at) ? { status: upper(old.status), at: old.at } : null;
    people.set(key, { ...b, key, tries: 1, emailed: b.finish_reminded_at, mark });
  }
  return [...people.values()];
}

export default function UnpaidBookingsPage() {
  const { data, loading, error, reload, setData } = useLoad(loadBookings, "Couldn't load the bookings. Please try again.");
  const [tab, setTab] = useState("TODO");
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [reloads, setReloads] = useState(0);
  const now = data?.at || 0;

  const people = useMemo(() => (data ? peopleToContact(data.bookings, data.at) : []), [data]);
  const groups = Object.fromEntries(TABS.map(([id]) => [id, people.filter((p) => (p.mark?.status || "TODO") === id)]));

  const mark = async (person, status) => {
    setBusy(person.key);
    try {
      const { data: saved } = await API.put(`/finish-booking/admin/${person.booking_id}/mark`, { status });
      forgetOldMark(person.key);
      setData((d) => ({ ...d, bookings: d.bookings.map((b) => (b.booking_id === person.booking_id ? { ...b, ...saved } : b)) }));
      setProblem("");
    } catch (err) {
      setProblem(errorText(err, "Couldn't save that. Please try again."));
    } finally {
      setBusy("");
    }
  };

  const shown = groups[tab];
  return (
    <Page narrow title="Unpaid follow-up" text="People who started booking a coming trip but didn't pay. They leave this list once they pay or the trip starts."
      onRefresh={() => { reload(); setReloads(reloads + 1); }} loading={loading}
      back={<Link to="/admin/bookings" className="mb-3 inline-flex items-center gap-1.5 text-sm text-[#5B6475] hover:text-[#0F172A]"><ArrowLeft size={15} aria-hidden="true" />Bookings</Link>}>
      <Problem>{error || problem}</Problem>
      <Figures loading={!data} items={[
        { label: "To contact", value: groups.TODO.length },
        { label: "Money waiting", value: rupees(groups.TODO.reduce((sum, p) => sum + Number(p.final_amount || 0), 0)) },
        { label: "Contacted", value: groups.CONTACTED.length },
      ]} />
      <FinishEmailPanel reloadKey={reloads} />
      <Tabs className="mb-4" value={tab} onChange={setTab} items={TABS.map(([id, label]) => ({ id, label, count: groups[id].length }))} />
      {!data ? loading && <Loading /> : !shown.length ? (
        <Nothing title={tab === "TODO" ? "Nobody to follow up" : "Nobody here"}>{tab === "TODO" ? "Everyone who started a booking has paid or been contacted." : ""}</Nothing>
      ) : <ul className="space-y-3">{shown.map((p) => <Person key={p.key} p={p} now={now} busy={busy === p.key} onMark={(status) => mark(p, status)} />)}</ul>}
    </Page>
  );
}

function Person({ p, now, busy, onMark }) {
  return (
    <li className="flex flex-col gap-4 rounded-2xl border border-[#E3E8F0] bg-white p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Link to={`/admin/users/${p.user_id}`} className="min-w-0 break-words font-semibold text-[#0F172A] hover:underline">{p.user_name || "Name not given"}</Link>
          <span className="font-semibold tabular-nums text-[#0F172A]">{rupees(p.final_amount)}</span>
          {upper(p.payment_status) === "FAILED" && <Tag tone="red">Payment failed</Tag>}
          {p.emailed && <Tag tone="blue">Emailed {ago(p.emailed, now)}</Tag>}
        </div>
        <p className="mt-1 break-words text-sm text-[#0F172A]">{p.event_title}</p>
        <p className="mt-0.5 text-sm text-[#5B6475]">{tripDateText(p)} · {plural(p.number_of_people || 1, "person", "people")} · <span title={momentText(p.created_at)}>tried {ago(p.created_at, now)}</span>{p.tries > 1 ? `, ${p.tries} times` : ""}</p>
        {!p.user_phone && <p className="mt-0.5 text-sm text-[#B45309]">No phone number</p>}
        {p.mark && <p className="mt-0.5 text-sm text-[#5B6475]">{p.mark.status === "HIDDEN" ? "Hidden" : "Contacted"} {ago(p.mark.at, now)}{p.mark.by ? ` by ${p.mark.by}` : ""}</p>}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {p.user_phone && <Button kind="whatsapp" icon={MessageCircle} href={whatsappLink(p.user_phone, message(p))} target="_blank" rel="noreferrer">WhatsApp</Button>}
        {p.user_phone && <Button icon={Phone} href={`tel:${p.user_phone}`}>Call</Button>}
        {p.mark?.status !== "CONTACTED" && <Button icon={Check} disabled={busy} onClick={() => onMark("CONTACTED")}>Contacted</Button>}
        {p.mark?.status !== "HIDDEN" && <Button icon={EyeOff} disabled={busy} title="Not interested, or a test booking" onClick={() => onMark("HIDDEN")}>Hide</Button>}
        {p.mark && <Button icon={RotateCcw} disabled={busy} onClick={() => onMark(null)}>Move back</Button>}
      </div>
    </li>
  );
}
