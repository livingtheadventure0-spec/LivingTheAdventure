import { useCallback, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, Ban, CalendarDays, Check, ChevronRight, HandCoins, MessageCircle, Phone } from "lucide-react";
import API from "../api";
import { Dialog } from "../components/AdminDialog";
import { btn, errorText, inputStyle, labelStyle } from "../components/adminUi";
import { whatsappLink } from "../components/contact";
import { Button, Loading, Nothing, Page, Problem, SearchBox, Tabs, Tag } from "../components/page";
import useLoad from "../hooks/useLoad";

/**
 * Cancel a trip date (weather, too few people...). Step 1 asks why and stops new bookings.
 * Step 2 settles each customer: refund through Razorpay, "already paid back",
 * or move to another date. Each one gets an email.
 * A trip nobody cancelled is marked as happened by itself when its end time passes.
 * Deleted dates have lost their day, so the page asks once: happened or cancelled?
 * Backend: Backend/trip_cancel/api.py
 */

const C = { red: "var(--bk-red)" };

const money = (value) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(Number(value || 0));
const peopleText = (n) => `${n} ${n === 1 ? "person" : "people"}`;

function when(value, time = false) {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", ...(time ? { hour: "numeric", minute: "2-digit" } : {}) });
}

// Booking times are saved in UTC without saying so.
const bookedDay = (value) => (value ? new Date(`${value}Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "");
const nice = (title) => (title && title === title.toUpperCase() ? title.toLowerCase().replace(/(^|[\s(/-])(\w)/g, (m, a, b) => a + b.toUpperCase()) : title || "Trip");
const dateLabel = (d) => when(d.start_datetime) || (d.deleted ? "Deleted date" : "No date set");
const REASONS = ["Bad weather", "Too few people", "Guide not available", "No permission from the authorities"];
const todayIST = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

const TONES = { red: "bg-[#FDECEA] text-[#B42318]", green: "bg-[#E9F6EF] text-[#15803D]", amber: "bg-[#FEF4E6] text-[#B45309]" };
function Notice({ tone = "red", children }) {
  return <div role="status" className={`mb-5 rounded-xl px-4 py-3 text-sm leading-relaxed ${TONES[tone]}`}>{children}</div>;
}

const CARD = "rounded-2xl border border-[#E3E8F0] bg-white";
const DANGER = "inline-flex items-center justify-center gap-1.5";
const LIST_STEP = 20;

const loadDates = () => API.get("/trip-cancel").then((r) => r.data);

export default function CancelTripPage() {
  const [params, setParams] = useSearchParams();
  const scheduleId = params.get("date");
  const [list, setList] = useState({ tab: "", query: "" }); // kept while one date is open
  return scheduleId
    ? <OneDate key={scheduleId} id={scheduleId} onBack={() => setParams({})} />
    : <DateList list={list} onList={setList} onOpen={(id) => setParams({ date: id })} />;
}

const STATES = { unknown: ["amber", "Did it happen?"], cancelled: ["red", "Customers to settle"] };

function DateRow({ d, past, onOpen }) {
  const [tone, label] = past ? (d.state === "happened" ? ["green", "Happened"] : ["red", "Cancelled"]) : STATES[d.state] || [];
  const count = d.bookings || d.settled;
  return (
    <li>
      <button type="button" onClick={() => onOpen(d.schedule_id)} className="flex w-full items-center gap-4 px-4 py-3.5 text-left hover:bg-[#F8FAFD] sm:px-5">
        <span className="min-w-0 flex-1">
          <span className="block break-words text-sm font-semibold text-[#0F172A]">{nice(d.event_title)}</span>
          <span className="mt-0.5 block break-words text-sm text-[#5B6475]">
            {dateLabel(d)} · {count} {count === 1 ? "booking" : "bookings"}{d.bookings ? ` · ${peopleText(d.people)}` : ""}
            {!d.start_datetime && d.last_booked_at ? ` · last booked ${bookedDay(d.last_booked_at)}` : ""}
            {d.reason ? ` · ${d.reason}` : ""}
          </span>
          {label && <span className="mt-1.5 block sm:hidden"><Tag tone={tone}>{label}</Tag></span>}
        </span>
        {label && <span className="hidden sm:block"><Tag tone={tone}>{label}</Tag></span>}
        <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-[#5B6475]" />
      </button>
    </li>
  );
}

const EMPTY = {
  soon: ["No upcoming date has a booking", "To stop an empty date, edit it on the event page."],
  todo: ["Nothing to finish", "Cancelled dates show here until every customer is refunded or moved."],
  past: ["No past trips yet", ""],
};

function DateList({ list, onList, onOpen }) {
  const { data, error, loading, reload } = useLoad(loadDates, "Couldn't load the trip dates.");
  const [limit, setLimit] = useState(LIST_STEP);
  const dates = data?.dates || [];
  const q = list.query.trim().toLowerCase();
  const found = (d) => !q || `${d.event_title} ${dateLabel(d)} ${d.reason || ""}`.toLowerCase().includes(q);
  const groups = {
    soon: dates.filter((d) => !STATES[d.state] && found(d)),
    todo: dates.filter((d) => STATES[d.state] && found(d)),
    past: (data?.past || []).filter(found),
  };
  const tab = list.tab || "soon";
  const shown = groups[tab];
  const [title, text] = EMPTY[tab];
  return (
    <Page narrow title="Cancel a trip" text="Choose the date you are cancelling and say why. Then refund each customer or move them to a new date. A trip you don't cancel is marked “Happened” by itself when it ends." onRefresh={reload} loading={loading}>
      <Problem>{error}</Problem>
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <Tabs value={tab} onChange={(id) => { onList({ ...list, tab: id }); setLimit(LIST_STEP); }}
          items={[["soon", "Coming up"], ["todo", "To finish"], ["past", "Past"]].map(([id, label]) => ({ id, label, count: data ? groups[id].length : null }))} />
        <SearchBox className="md:w-72" value={list.query} onChange={(query) => { onList({ ...list, query }); setLimit(LIST_STEP); }} placeholder="Search trip or date" label="Search trip dates" />
      </div>
      {!data ? loading && <Loading /> : shown.length === 0 ? <Nothing title={q ? "No trip matches your search" : title}>{q ? "" : text}</Nothing> : (
        <>
          <ul className={`divide-y divide-[#E3E8F0] overflow-hidden ${CARD}`}>{shown.slice(0, limit).map((d) => <DateRow key={d.schedule_id} d={d} past={tab === "past"} onOpen={onOpen} />)}</ul>
          {shown.length > limit && <div className="mt-4 flex justify-center"><Button onClick={() => setLimit(limit + LIST_STEP)}>Show more ({shown.length - limit} left)</Button></div>}
        </>
      )}
    </Page>
  );
}

function OneDate({ id, onBack }) {
  const loadDate = useCallback(() => API.get(`/trip-cancel/${id}`).then((r) => r.data), [id]);
  const { data, error, loading, reload } = useLoad(loadDate, "Couldn't load this date.");
  const [asking, setAsking] = useState(""); // "cancel" or "happened"
  const [picked, setPicked] = useState(null); // { booking, action }
  const [result, setResult] = useState(null);

  const back = <button type="button" onClick={onBack} className="mb-3 inline-flex items-center gap-1.5 text-sm text-[#5B6475] hover:text-[#0F172A]"><ArrowLeft size={15} aria-hidden="true" />All dates</button>;
  if (!data) return <Page narrow back={back} title="Cancel a trip" onRefresh={reload} loading={loading}><Problem>{error}</Problem>{loading && <Loading rows={3} />}</Page>;

  const { date, bookings, move_to: moveTo } = data;
  const cancelled = date.state === "cancelled";
  const waiting = bookings.filter((b) => b.status === "CONFIRMED");
  const settled = bookings.filter((b) => b.status !== "CONFIRMED");
  const dayText = when(date.start_datetime);
  const cancelButton = (label) => <button type="button" onClick={() => setAsking("cancel")} className={DANGER} style={btn("dangerSolid")}><Ban size={15} /> {label}</button>;

  return (
    <Page narrow back={back} title={nice(date.event_title)} onRefresh={reload} loading={loading}
      text={`${dateLabel(date)} · ${waiting.length} ${waiting.length === 1 ? "booking" : "bookings"}${cancelled ? " to settle" : ""} · ${peopleText(waiting.reduce((n, b) => n + b.people, 0))}`}>
      <Problem>{error}</Problem>
      {result && <Notice tone={result.tone}>{result.text}</Notice>}

      {date.state === "happened" && (
        <Notice tone="green">
          This trip happened{date.deleted ? "" : ": its end time passed and nobody cancelled it"}. There is nothing to settle.
          {date.deleted && <span className="mt-3 block">{cancelButton("No, we cancelled it")}</span>}
        </Notice>
      )}
      {date.state === "upcoming" && (
        <section className={`mb-5 p-5 ${CARD}`}>
          <h2 className="text-base font-semibold text-[#0F172A]">Step 1: cancel the date</h2>
          <p className="mb-4 mt-1 text-sm leading-relaxed text-[#5B6475]">This takes the date off the website. It doesn't refund or message anyone yet. You do that in step 2.</p>
          {cancelButton("Cancel this trip date")}
        </section>
      )}
      {date.state === "unknown" && (
        <section className={`mb-5 p-5 ${CARD}`}>
          <h2 className="text-base font-semibold text-[#0F172A]">Did this trip happen?</h2>
          <p className="mb-4 mt-1 text-sm leading-relaxed text-[#5B6475]">This date was deleted, so the website can't tell. If you choose “We cancelled it”, you can then refund or move each customer.</p>
          <div className="flex flex-wrap gap-2">
            <Button icon={Check} onClick={() => setAsking("happened")}>It happened</Button>
            {cancelButton("We cancelled it")}
          </div>
        </section>
      )}
      {cancelled && date.reason && <p className="mb-4 break-words text-sm text-[#5B6475]">Cancelled because: <span className="font-medium text-[#0F172A]">{date.reason}</span></p>}
      {cancelled && waiting.length > 0 && <h2 className="mb-3 text-base font-semibold text-[#0F172A]">Step 2: settle each customer</h2>}

      <div className="space-y-3">
        {waiting.map((b) => <Customer key={b.booking_id} b={b} title={nice(date.event_title)} dayText={dayText} locked={!cancelled} canMove={moveTo.length > 0} onPick={(action) => { setResult(null); setPicked({ booking: b, action }); }} />)}
      </div>
      {cancelled && bookings.length > 0 && waiting.length === 0 && <Notice tone="green">Everyone on this date is settled.</Notice>}

      {settled.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-3 text-base font-semibold text-[#0F172A]">Already cancelled</h2>
          <ul className={`divide-y divide-[#E3E8F0] ${CARD}`}>
            {settled.map((b) => (
              <li key={b.booking_id} className="break-words px-4 py-3 text-sm text-[#5B6475] sm:px-5">
                <span className="font-semibold text-[#0F172A]">#{b.number} {b.customer_name || "Customer"}</span> · {b.money.refunded > 0 ? `${money(b.money.refunded)} returned` : "no refund"}{b.cancel_reason ? ` · ${b.cancel_reason}` : ""}
              </li>
            ))}
          </ul>
        </section>
      )}

      {asking && <DecideDialog id={id} date={date} happened={asking === "happened"} onClose={() => setAsking("")} onDone={() => { setAsking(""); setResult(null); reload(); }} />}
      {picked && (
        <SettleDialog {...picked} reason={date.reason || ""} moveTo={moveTo} onClose={() => setPicked(null)}
          onDone={(r) => { setPicked(null); setResult(r); reload(); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
      )}
    </Page>
  );
}

function Customer({ b, title, dayText, locked, canMove, onPick }) {
  const first = (b.customer_name || "").split(" ")[0];
  const text = `Hi${first ? ` ${first}` : ""}, this is Living The Adventure. We are sorry, the ${title} trip${dayText ? ` on ${dayText}` : ""} is cancelled. Please don't come to the pickup point. You can choose a full refund${canMove ? " or a new date at no extra charge" : ""}. Which would you like?`;
  const m = b.money;
  return (
    <article className={`p-4 sm:p-5 ${CARD}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h3 className="break-words text-base font-semibold text-[#0F172A]">#{b.number} {b.customer_name || "Customer"}</h3>
          <p className="mt-0.5 text-sm text-[#5B6475]">
            {peopleText(b.people)} · paid {money(m.paid)}{m.refunded > 0 ? ` · ${money(m.refunded)} already returned` : ""} · booked {bookedDay(b.booked_at)}{b.pickup ? ` · from ${b.pickup}` : ""}
          </p>
          {!b.email && <p className="mt-1 text-sm text-[#B45309]">No email address. Tell them by phone or WhatsApp.</p>}
        </div>
        {b.phone && (
          <div className="flex gap-2">
            <Button icon={Phone} href={`tel:${b.phone}`}>Call</Button>
            {!locked && <Button kind="whatsapp" icon={MessageCircle} href={whatsappLink(b.phone, text)} target="_blank" rel="noreferrer">WhatsApp</Button>}
          </div>
        )}
      </div>
      {!locked && (
        <div className="mt-4 flex flex-wrap gap-2 border-t border-[#E3E8F0] pt-4">
          {m.online > 0 && <button type="button" onClick={() => onPick("REFUND")} className={DANGER} style={btn("danger")}><Ban size={15} /> Refund {money(m.online)}</button>}
          {canMove && <Button icon={CalendarDays} onClick={() => onPick("MOVE")}>Move to a new date</Button>}
          <Button icon={HandCoins} onClick={() => onPick("DIRECT")}>{m.left > 0 ? "Already paid back" : "Cancel, nothing to pay back"}</Button>
        </div>
      )}
    </article>
  );
}

function DecideDialog({ id, date, happened, onClose, onDone }) {
  const [reason, setReason] = useState("");
  const [day, setDay] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const go = async () => {
    setBusy(true);
    try {
      await API.post(`/trip-cancel/${id}/${happened ? "happened" : "close"}`, { trip_day: day || null, ...(happened ? {} : { reason }) });
      onDone();
    } catch (err) { setError(errorText(err, "That didn't work.")); setBusy(false); }
  };
  return (
    <Dialog title={happened ? "This trip happened" : "Cancel this trip date?"} onClose={busy ? () => {} : onClose}>
      <p style={{ fontSize: 14, lineHeight: 1.5, margin: "0 0 14px" }}>
        {happened
          ? <>The bookings stay as they are. No money moves and no message is sent.</>
          : <><strong>{nice(date.event_title)}, {dateLabel(date)}</strong>{date.deleted ? " will be marked as cancelled" : " will come off the website and nobody can book it"}. No money moves and no message is sent in this step.</>}
      </p>
      {!happened && (
        <div style={{ marginBottom: 14 }}>
          <label><span style={labelStyle}>Why is it cancelled?</span>
            <textarea value={reason} maxLength={500} rows={2} onChange={(e) => setReason(e.target.value)} style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }} />
          </label>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
            {REASONS.map((r) => <button key={r} type="button" onClick={() => setReason(r)} style={btn()}>{r}</button>)}
          </div>
        </div>
      )}
      {date.deleted && (
        <label><span style={labelStyle}>{happened ? "Trip day (optional)" : "Trip day (customers see it in their message)"}</span>
          <input type="date" value={day} max={happened ? todayIST() : undefined} onChange={(e) => setDay(e.target.value)} style={{ ...inputStyle, maxWidth: 200 }} />
        </label>
      )}
      {error && <p style={{ fontSize: 13, color: C.red, margin: "12px 0 0" }}>{error}</p>}
      <div className="bk-dialog-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
        <button onClick={onClose} disabled={busy} style={btn()}>Go back</button>
        <button onClick={go} disabled={busy || (!happened && reason.trim().length < 3)} style={btn(happened ? "primary" : "dangerSolid")}>{busy ? "Working…" : happened ? "Mark as happened" : "Cancel this date"}</button>
      </div>
    </Dialog>
  );
}

function SettleDialog({ booking: b, action, reason, moveTo, onClose, onDone }) {
  const m = b.money;
  const [target, setTarget] = useState(moveTo[0]?.schedule_id || "");
  const chosen = moveTo.find((d) => d.schedule_id === target);
  const [pickup, setPickup] = useState("");
  const [note, setNote] = useState(reason);
  const [email, setEmail] = useState(!!b.email);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = b.customer_name || "this customer";
  const byHand = Math.round((m.left - m.online) * 100) / 100;
  const spot = chosen?.pickups?.find((p) => p.pickup_uuid === pickup);
  // Each pickup has its own vehicle; "room" is what its biggest vehicle can still take (null = no limit).
  const full = spot?.counted ? spot.room != null && spot.room < b.people : chosen && !chosen.pickups?.some((p) => p.counted) && chosen.seats != null && chosen.seats < b.people;
  const amount = action === "REFUND" ? m.online : m.left;
  const button = { REFUND: `Refund ${money(amount)}`, DIRECT: "Cancel booking, no refund", MOVE: "Move booking" }[action];

  const go = async () => {
    setBusy(true);
    setError("");
    try {
      const { data } = await API.post(`/trip-cancel/bookings/${b.booking_id}`, {
        action, note, send_email: email,
        ...(action === "MOVE" ? { new_schedule_id: target, new_pickup_uuid: pickup } : { amount }),
      });
      const done = { REFUND: `${money(data.refunded)} is on its way back to ${name}.`, DIRECT: `${name}'s booking is cancelled. No money was sent.`, MOVE: `${name} is now on ${when(chosen?.start_datetime)}.` }[action];
      const more = data.by_hand > 0 ? ` You still need to return ${money(data.by_hand)} yourself.` : "";
      const told = data.emailed ? " They got an email." : email ? " The email could not be sent, so please tell them yourself." : " No email was sent, so please tell them yourself.";
      onDone({ tone: data.emailed && !more ? "green" : "amber", text: done + more + told });
    } catch (err) {
      setError(err?.response ? errorText(err, "That didn't work.") : "The connection dropped, so we don't know if it worked. Close this and refresh the page before trying again.");
      setBusy(false);
    }
  };

  return (
    <Dialog title={{ REFUND: "Refund this customer", DIRECT: m.left > 0 ? "Already paid back" : "Cancel booking", MOVE: "Move to a new date" }[action]} onClose={busy ? () => {} : onClose}>
      <p style={{ margin: "0 0 14px", fontSize: 14, lineHeight: 1.5 }}>
        <strong>#{b.number} {name}</strong>, {peopleText(b.people)}.{" "}
        {action === "REFUND" && <>The booking is cancelled and <strong>{money(amount)}</strong> goes back the way they paid, through Razorpay. This can't be undone. If you already paid them yourself, go back and choose “Already paid back”.</>}
        {action === "DIRECT" && (m.left > 0
          ? <>Use this only if you have <strong>already returned {money(amount)}</strong> to them outside Razorpay. The booking is cancelled and no money is sent.</>
          : <>The booking is cancelled. There is nothing to pay back.</>)}
        {action === "MOVE" && <>They keep their booking and price.</>}
      </p>
      {action === "REFUND" && byHand > 0 && <Notice tone="amber">{money(byHand)} was paid by cash, UPI or bank transfer. Return that part yourself.</Notice>}

      {action === "MOVE" && (
        <div style={{ display: "grid", gap: 12, marginBottom: 14 }}>
          <label><span style={labelStyle}>New date</span>
            <select value={target} onChange={(e) => { setTarget(e.target.value); setPickup(""); }} style={inputStyle}>
              {moveTo.map((d) => <option key={d.schedule_id} value={d.schedule_id}>{when(d.start_datetime)}{d.seats != null ? ` (${d.seats} ${d.seats === 1 ? "seat" : "seats"} left)` : ""}</option>)}
            </select>
          </label>
          <label><span style={labelStyle}>Pickup</span>
            <select value={pickup} onChange={(e) => setPickup(e.target.value)} style={inputStyle}>
              <option value="">Choose a pickup{b.pickup ? ` (was ${b.pickup})` : ""}</option>
              {(chosen?.pickups || []).map((p) => <option key={p.pickup_uuid} value={p.pickup_uuid}>{[p.city, p.point, when(p.time, true)].filter(Boolean).join(", ")}</option>)}
            </select>
          </label>
          {full && <span style={{ fontSize: 13, color: C.red }}>Not enough seats {spot?.counted ? "from this pickup" : "on this date"} for {peopleText(b.people)}.</span>}
        </div>
      )}

      <label><span style={labelStyle}>Reason or note the customer will see (optional)</span>
        <textarea value={note} maxLength={1000} rows={2} onChange={(e) => setNote(e.target.value)} placeholder="For example: heavy rain is expected" style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }} />
      </label>
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, marginTop: 12 }}>
        <input type="checkbox" checked={email} disabled={!b.email} onChange={(e) => setEmail(e.target.checked)} />
        {b.email ? <span style={{ overflowWrap: "anywhere" }}>Email them at {b.email}</span> : "No email address saved"}
      </label>
      {error && <p style={{ fontSize: 13, color: C.red, margin: "12px 0 0" }}>{error}</p>}
      <div className="bk-dialog-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
        <button onClick={onClose} disabled={busy} style={btn()}>Go back</button>
        <button onClick={go} disabled={busy || (action === "MOVE" && (!pickup || full))} style={btn(action === "MOVE" ? "primary" : "dangerSolid")}>
          {busy ? "Working…" : <>{action === "MOVE" && <Check size={13} />}{button}</>}
        </button>
      </div>
    </Dialog>
  );
}
