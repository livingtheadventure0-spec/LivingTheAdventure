import { useCallback, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ExternalLink, Mail, MessageCircle, Phone } from "lucide-react";
import API from "../api";
import { rupees } from "../Dashboard/numbers";
import { errorText } from "../components/adminUi";
import { whatsappLink } from "../components/contact";
import { Button, Figures, Loading, Page, Problem, Tag } from "../components/page";
import useLoad from "../hooks/useLoad";

/**
 * One customer: their details, every trip they booked or tried to pay for,
 * what they paid and got back, their website enquiries, and a private note
 * the team keeps about them (never shown to the customer).
 */

const WEBSITE = "https://www.livingtheadventure.in";
const PAID = new Set(["CONFIRMED", "REFUNDED", "PARTIALLY_REFUNDED"]);
const STATUS = {
  CONFIRMED: ["green", "Paid"],
  REFUNDED: ["red", "Cancelled, refunded"],
  PARTIALLY_REFUNDED: ["blue", "Cancelled, part refund"],
  CANCELLED: ["grey", "Cancelled"],
};
const KINDS = { INTEREST: "Interested", SERVICE: "Development", CONTACT: "Contact form" };

function fmtDate(value, withTime = false) {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}) });
}

export default function CustomerDetailPage() {
  const { userId } = useParams();
  const load = useCallback(() => API.get(`/customers/${userId}`).then(({ data }) => ({ ...data, now: Date.now() })), [userId]);
  const { data, loading, error, reload, setData } = useLoad(load, "Couldn't load this customer.");
  const [showUnfinished, setShowUnfinished] = useState(false);

  const c = data?.customer?.user_id === userId ? data.customer : null; // not the one opened before
  const s = data?.summary || {};
  const bookings = data?.bookings || [];
  const isTrip = (b) => PAID.has(b.booking_status) || b.booking_status === "CANCELLED";
  const trips = bookings.filter(isTrip);
  const unfinished = bookings.filter((b) => !isTrip(b));
  const enquiries = data?.enquiries || [];
  const name = c ? [c.first_name, c.last_name].filter(Boolean).join(" ").trim() || "No name yet" : "Customer";
  const first = (c?.first_name || "").split(" ")[0];

  return (
    <Page narrow title={name} onRefresh={reload} loading={loading}
      back={<Link to="/admin/users" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-[#5B6475] hover:text-[#0F172A]"><ArrowLeft size={16} aria-hidden="true" /> All customers</Link>}
      text={c && <>{[c.phone, c.email || "no email"].filter(Boolean).join(" · ")}<br />{[`Joined ${fmtDate(c.created_at)}`, c.last_login && `last signed in ${fmtDate(c.last_login)}`, c.gender && c.gender !== "Prefer not to say" && c.gender].filter(Boolean).join(" · ")}</>}
      actions={c && (
        <>
          <Button icon={Phone} href={`tel:${c.phone}`}>Call</Button>
          <Button kind="whatsapp" icon={MessageCircle} href={whatsappLink(c.phone, `Hi${first ? ` ${first}` : ""}, this is Living The Adventure.`)} target="_blank" rel="noreferrer">WhatsApp</Button>
          {c.email && <Button icon={Mail} href={`mailto:${c.email}`}>Email</Button>}
        </>
      )}>
      <Problem>{error}</Problem>
      {!c ? loading && <Loading rows={3} /> : (
        <>
          {!c.is_active && <p className="mb-5 rounded-xl border border-[#F5C2BD] bg-[#FDECEA] px-4 py-3 text-sm text-[#B42318]">This account is blocked.</p>}
          <Figures items={[
            { label: "Trips done", value: s.trips_done ?? 0, note: s.no_shows ? `${s.no_shows} didn't come` : "" },
            { label: "Coming up", value: s.upcoming ?? 0 },
            { label: "Total paid", value: rupees(s.net_spent), note: s.refunded ? `after ${rupees(s.refunded)} refunded` : "" },
            { label: "Payment not finished", value: s.unfinished_payments ?? 0, tone: s.unfinished_payments ? "text-[#B45309]" : undefined },
          ]} />

          <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Card title="Trips" className="order-2 md:order-1 md:row-span-2">
              {trips.length === 0 ? <p className="text-sm text-[#5B6475]">No paid trips yet.</p> : (
                <ul className="-my-4 divide-y divide-[#EBEFF5]">{trips.map((b) => <BookingRow key={b.booking_id} b={b} now={data.now} />)}</ul>
              )}
              {unfinished.length > 0 && (
                <div className="mt-5 border-t border-[#EBEFF5] pt-4">
                  <button type="button" aria-expanded={showUnfinished} onClick={() => setShowUnfinished((v) => !v)} className="flex w-full items-center justify-between gap-3 text-left text-sm font-medium text-[#B45309]">
                    <span>Started paying but didn't finish ({unfinished.length})</span><span>{showUnfinished ? "Hide" : "Show"}</span>
                  </button>
                  {showUnfinished && <ul className="-mb-4 divide-y divide-[#EBEFF5]">{unfinished.map((b) => <BookingRow key={b.booking_id} b={b} now={data.now} />)}</ul>}
                </div>
              )}
            </Card>

            <NoteCard key={c.user_id} note={data.note} userId={c.user_id} onSaved={(note) => setData((d) => ({ ...d, note }))} />

            <Card title="Enquiries" className="order-3" right={enquiries.length > 0 && <Link to={`/admin/enquiries?q=${encodeURIComponent((c.phone || "").slice(-10))}`} className="text-sm font-medium text-[#1E4FB4] hover:underline">Open</Link>}>
              {enquiries.length === 0 ? <p className="text-sm text-[#5B6475]">No enquiries from this customer.</p> : (
                <ul className="space-y-3">
                  {enquiries.map((e) => (
                    <li key={e.id} className="text-sm">
                      <p className="break-words text-[#0F172A]">{e.kind === "INTEREST" ? e.event_title || "A trip" : e.subject || e.message}</p>
                      <p className="mt-0.5 text-[#5B6475]">{KINDS[e.kind] || KINDS.CONTACT} · {fmtDate(e.created_at)} · {e.status.toLowerCase()}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </Page>
  );
}

function Card({ title, right, className = "", children }) {
  return (
    <section className={`min-w-0 rounded-2xl border border-[#E3E8F0] bg-white p-5 ${className}`}>
      <div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-base font-semibold text-[#0F172A]">{title}</h2>{right}</div>
      {children}
    </section>
  );
}

function NoteCard({ userId, note, onSaved }) {
  const [text, setText] = useState(null); // null = not editing
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const { data } = await API.put(`/customers/${userId}/note`, { note: text });
      onSaved(data);
      setText(null);
    } catch (err) {
      setError(errorText(err, "Couldn't save the note."));
    }
    setSaving(false);
  };

  return (
    <Card title="Team note" className="order-1 md:order-2" right={text === null && <button type="button" onClick={() => setText(note.text || "")} className="text-sm font-medium text-[#1E4FB4] hover:underline">{note.text ? "Edit note" : "Add note"}</button>}>
      {text !== null ? (
        <>
          <textarea autoFocus aria-label="Team note" value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={3000} placeholder="e.g. vegetarian, has asthma, prefers the Pune pickup, asked for a GST invoice"
            className="w-full resize-y rounded-xl border border-[#E3E8F0] bg-white px-3.5 py-2.5 text-base leading-relaxed text-[#0F172A] outline-none placeholder:text-[#5B6475] focus:border-[#1E4FB4] sm:text-sm" />
          {error && <p role="alert" className="mt-2 text-sm text-[#B42318]">{error}</p>}
          <div className="mt-3 flex gap-2">
            <Button kind="primary" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save note"}</Button>
            <Button onClick={() => setText(null)} disabled={saving}>Cancel</Button>
          </div>
        </>
      ) : note.text ? (
        <>
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-[#0F172A]">{note.text}</p>
          <p className="mt-2 text-sm text-[#5B6475]">{[note.by, fmtDate(note.at, true)].filter(Boolean).join(" · ")}</p>
        </>
      ) : <p className="text-sm leading-relaxed text-[#5B6475]">Only the team sees this. Write anything useful for the next trip.</p>}
    </Card>
  );
}

function BookingRow({ b, now }) {
  const start = b.start_datetime ? new Date(b.start_datetime).getTime() : null;
  const upcoming = b.booking_status === "CONFIRMED" && start && start >= now;
  const [tone, label] = STATUS[b.booking_status] || ["amber", "Payment not finished"];
  const price = PAID.has(b.booking_status) ? b.amount_paid ?? b.final_amount : b.final_amount;
  const place = [b.pickup_point, b.pickup_city].filter(Boolean).join(", ");
  return (
    <li className="py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words text-sm font-semibold text-[#0F172A]">
            {b.event_page_id
              ? <a href={`${WEBSITE}/eventDetails/${b.event_page_id}`} target="_blank" rel="noreferrer" className="hover:underline">{b.event_title} <ExternalLink size={12} aria-hidden="true" className="inline text-[#5B6475]" /></a>
              : b.event_title}
          </p>
          <p className="mt-0.5 text-sm text-[#5B6475]">{[fmtDate(b.start_datetime), `${b.number_of_people} ${b.number_of_people === 1 ? "person" : "people"}`, place && `from ${place}`].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-sm font-semibold tabular-nums text-[#0F172A]">{rupees(price)}</p>
          {b.refunded_amount > 0 && <p className="text-sm text-[#B42318]">{rupees(b.refunded_amount)} back</p>}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Tag tone={tone}>{label}</Tag>
        {upcoming && <Tag tone="blue">Coming up</Tag>}
        {b.attended === true && <Tag tone="green">Came</Tag>}
        {b.attended === false && <Tag tone="red">Didn't come</Tag>}
      </div>
      <p className="mt-1.5 break-words text-sm text-[#5B6475]">
        {[`Booked ${fmtDate(b.created_at)}`, b.coupon_code && `code ${b.coupon_code}`, b.source === "OFFLINE" && `added by the team${b.payment_method ? ` (${b.payment_method.replace("_", " ").toLowerCase()})` : ""}`].filter(Boolean).join(" · ")}
        {b.cancel_reason ? <><br />Cancelled because: {b.cancel_reason}</> : b.admin_note ? <><br />{b.admin_note}</> : null}
      </p>
    </li>
  );
}
