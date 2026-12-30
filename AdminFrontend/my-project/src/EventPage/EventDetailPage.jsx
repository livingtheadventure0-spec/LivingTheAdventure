import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ChevronDown, ExternalLink, FileDown, Image as ImageIcon, Pencil, QrCode, Store, Trash2 } from "lucide-react";
import API from "../api";
import { useAccess } from "../access";
import { Dialog } from "../components/AdminDialog";
import { btn, errorText } from "../components/adminUi";
import { Button, Figures, Loading, Nothing, Page, Problem, Tag } from "../components/page";
import EventScheduleSection from "../CreateEvent/Eventschedulesection";
import { dayLabel, dayTitle, startsNightBefore } from "../utils/dayPlan";
import { STATUS, difficultyOf, durationText, stateTone, typeLabel } from "../Home/eventWords";
import useLoad from "../hooks/useLoad";
import { eventLink } from "../Share/eventQr";
import ShareEventDialog from "../Share/ShareEventDialog";
import { useAddedTabs } from "../Tabs/tabOptions";
import { downloadEventPdf } from "../utils/eventPdf.js";
import { forgetEvents } from "../utils/sharedData";
import EventPartPayment from "./EventPartPayment";

const when = (iso) => (iso ? new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "");

/** One folded part of the page's text. `count` says what is inside before it is opened. */
function Part({ title, note, children }) {
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4 hover:bg-[#F8FAFD] [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-[#0F172A]">{title}</span>
          <span className="block truncate text-sm text-[#5B6475]">{note}</span>
        </span>
        <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-[#5B6475] transition-transform group-open:rotate-180" />
      </summary>
      <dl className="grid gap-x-6 gap-y-5 border-t border-[#EBEFF5] px-5 py-5 sm:grid-cols-2">{children}</dl>
    </details>
  );
}

const isEmpty = (value) => value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0);

/** A name and what is saved for it: text, a list, or anything given as children. */
function Fact({ label, value, wide, children }) {
  return (
    <div className={`min-w-0 ${wide ? "sm:col-span-2" : ""}`}>
      <dt className="mb-1 text-sm text-[#5B6475]">{label}</dt>
      <dd className="whitespace-pre-wrap break-words text-sm leading-relaxed text-[#0F172A]">
        {children || (isEmpty(value) ? <span className="text-[#5B6475]">Not filled in</span>
          : Array.isArray(value) ? <ul className="list-disc space-y-1 pl-5">{value.map((item, i) => <li key={i}>{item}</li>)}</ul> : value)}
      </dd>
    </div>
  );
}

/** The itinerary is saved as a list of days (JSON text). Show it as day cards, like the website. */
function parseItinerary(value) {
    let days = value;
    if (typeof value === "string") {
        try {
            days = JSON.parse(value);
        } catch {
            return null; // Older events: plain text.
        }
    }
    if (!Array.isArray(days)) return null;
    return days
        .map((day) => (typeof day === "string" ? { title: day, description: "" } : day || {}))
        .filter((day) => [day.title, day.description, day.note].some((text) => String(text || "").trim()));
}

function Days({ event }) {
  const days = parseItinerary(event.itinerary);
  if (!days) return event.itinerary;
  const nightBefore = startsNightBefore(days, event);
  return (
    <ol className="space-y-3">
      {days.map((day, i) => (
        <li key={i} className="rounded-xl bg-[#F8FAFD] p-4">
          <p className="font-medium text-[#0F172A]"><span className="text-[#1E4FB4]">{dayLabel(i, nightBefore, event)}</span>{dayTitle(day.title) && ` · ${dayTitle(day.title)}`}</p>
          {day.description && <p className="mt-1 text-[#334155]">{day.description}</p>}
          {day.note && <p className="mt-2 rounded-lg bg-[#FEF4E6] px-3 py-2 text-[#B45309]"><b className="font-medium">Note:</b> {day.note}</p>}
        </li>
      ))}
    </ol>
  );
}

function Picture({ label, url, video }) {
  return (
    <div>
      <dt className="mb-1.5 text-sm text-[#5B6475]">{label}</dt>
      <dd className="flex h-40 items-center justify-center overflow-hidden rounded-xl bg-[#EEF2F6] text-sm text-[#5B6475]">
        {!url ? "Not uploaded" : video ? <video src={url} className="h-full w-full object-contain" muted controls preload="metadata" />
          : <a href={url} target="_blank" rel="noreferrer" className="block h-full w-full"><img src={url} alt={label} loading="lazy" className="h-full w-full object-contain" /></a>}
      </dd>
    </div>
  );
}

const ACTIVITY = { water: "Water sports", land: "Land activities", air: "Air sports" };
const filled = (count, one, many = `${one}s`) => (count ? `${count} ${count === 1 ? one : many}` : `No ${many} yet`);

/** One event: its dates and payment settings first, then everything its website page says. */
export default function EventDetailPage() {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const addedTabs = useAddedTabs();
  const { can } = useAccess();
  const [sharing, setSharing] = useState(false);
  const [deleting, setDeleting] = useState(false); // the "Delete this event?" window
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const byNumber = /^\d+$/.test(String(eventId)); // older links use the short event number
  const load = useCallback(() => API.get(byNumber ? `/events/${eventId}` : `/events/admin/by-uuid/${eventId}`).then(({ data }) => data)
    .catch((err) => { if ([404, 422].includes(err.response?.status)) return { missing: true }; throw err; }), [eventId, byNumber]);
  const { data: event, loading, error, reload } = useLoad(load, "Couldn't load this event. Please try again.");

  // Switch an older link to the event's long address.
  const longId = byNumber && event?.event_id;
  useEffect(() => { if (longId) navigate(`/admin/events/${longId}${location.hash}`, { replace: true }); }, [longId, navigate, location.hash]);

  // "Add new date" links end with #dates: jump to the dates.
  const ready = Boolean(event?.event_id);
  useEffect(() => {
    if (!ready || location.hash !== "#dates") return undefined;
    const timer = setTimeout(() => document.getElementById("dates")?.scrollIntoView({ behavior: "smooth", block: "start" }), 300);
    return () => clearTimeout(timer);
  }, [ready, location.hash]);

  const remove = async () => {
    setBusy(true);
    setProblem("");
    try {
      const token = localStorage.getItem("admin_token");
      await API.delete(`/events/${event.id}`, { headers: token ? { token } : {} });
      forgetEvents(); // the event list must not show it any more
      navigate("/admin/home", { replace: true });
    } catch (err) {
      setProblem(err.readableMessage || errorText(err, "Couldn't delete this event."));
      setBusy(false);
    }
  };

  const back = <Link to="/admin/home" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-[#1E4FB4] hover:underline"><ArrowLeft size={16} aria-hidden="true" /> All events</Link>;
  if (!ready || byNumber) {
    return (
      <Page title="Event" back={back} narrow onRefresh={error ? reload : undefined} loading={loading}>
        <Problem>{error}</Problem>
        {event?.missing ? <Nothing title="This event doesn't exist" action={<Button href="/admin/home">See all events</Button>}>It may have been deleted.</Nothing> : !error && <Loading />}
      </Page>
    );
  }

  const live = event.status === "published";
  const days = parseItinerary(event.itinerary);
  const photos = [event.cover_image_url, event.poster_horizontal_1_url, event.poster_horizontal_2_url, event.poster_vertical_3_url, ...(event.gallery_image_urls || [])].filter(Boolean).length;
  const cover = event.poster_horizontal_1_url || event.cover_image_url;

  return (
    <Page title={event.title} text={event.location} back={back} narrow
      actions={<>
        {live && <Button icon={ExternalLink} href={eventLink(event)} target="_blank" rel="noreferrer">See on website</Button>}
        <Button kind="primary" icon={Pencil} onClick={() => navigate(`/admin/events/${event.event_id}/edit`)}>Edit event</Button>
      </>}>
      <Problem>{error}</Problem>

      <section className="mb-5 overflow-hidden rounded-2xl border border-[#E3E8F0] bg-white sm:flex">
        <div className="flex h-44 shrink-0 items-center justify-center bg-[#EEF2F6] text-[#5B6475] sm:h-auto sm:w-72">
          {cover ? <img src={cover} alt="" className="h-full w-full object-cover sm:max-h-72" /> : <ImageIcon size={24} aria-label="No photo yet" />}
        </div>
        <div className="min-w-0 flex-1 p-5">
          <div className="flex flex-wrap gap-1.5">
            <Tag tone={STATUS[event.status]?.tone}>{STATUS[event.status]?.label || event.status}</Tag>
            <Tag>{typeLabel(event.event_type, addedTabs)}</Tag>
            {event.state && <Tag tone={stateTone(event.state)}>{event.state}</Tag>}
            {event.label && <Tag tone="blue">Home row: {event.label}</Tag>}
          </div>
          {!live && <p className="mt-3 text-sm text-[#B45309]">Visitors can&apos;t see this event. To show it, edit it and choose Published.</p>}
          <p className="mt-3 text-sm leading-relaxed text-[#334155]">{event.short_description || "No short description yet."}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button icon={QrCode} onClick={() => setSharing(true)}>QR &amp; link</Button>
            <Button icon={FileDown} onClick={() => downloadEventPdf(event)}>Download PDF</Button>
            {can.path("/admin/vendors") && <Button icon={Store} onClick={() => navigate(`/admin/vendors?event=${event.event_id}`)}>Vendors</Button>}
          </div>
        </div>
      </section>

      <Figures items={[
        { label: "Duration", value: durationText(event) || "–" },
        { label: "Difficulty", value: difficultyOf(event) || "–" },
        { label: "Minimum age", value: event.age_requirement || "–" },
        { label: "Maximum people", value: event.max_participants_allowed || "–" },
      ]} />

      <div id="dates" className="scroll-mt-24"><EventScheduleSection eventId={event.event_id} event={event} /></div>
      <EventPartPayment eventId={event.event_id} />

      <h2 className="mb-1 mt-8 text-lg font-semibold tracking-tight text-[#0F172A]">What the event page says</h2>
      <p className="mb-3 text-sm text-[#5B6475]">Open a part to read it. To change it, use Edit event.</p>
      <div className="divide-y divide-[#E3E8F0] overflow-hidden rounded-2xl border border-[#E3E8F0] bg-white">
        <Part title="Day-by-day plan" note={[days ? filled(days.length, "day") : "Written as one text", filled(event.highlights?.length, "highlight"), event.general_note ? "general note" : ""].filter(Boolean).join(" · ")}>
          <Fact label="Plan" wide>{(days ? days.length > 0 : event.itinerary) ? <Days event={event} /> : null}</Fact>
          <Fact label="General note" value={event.general_note} wide />
          <Fact label="Highlights" value={event.highlights} wide />
        </Part>
        <Part title="Photos and video" note={`${filled(photos, "photo")} · ${event.promo_video_url ? "1 video" : "no video"}`}>
          <Picture label="Card photo" url={event.cover_image_url} />
          <Picture label="Event page banner" url={event.poster_horizontal_1_url} />
          <Picture label="Promo video" url={event.promo_video_url} video />
          <Picture label="Tall poster (backup)" url={event.poster_vertical_3_url} />
          <Picture label="Extra wide poster" url={event.poster_horizontal_2_url} />
          <Fact label="Gallery" wide>
            {event.gallery_image_urls?.length ? <span className="flex flex-wrap gap-2">{event.gallery_image_urls.map((url, i) => <a key={i} href={url} target="_blank" rel="noreferrer" className="h-24 w-24 overflow-hidden rounded-xl bg-[#EEF2F6]"><img src={url} alt={`Gallery photo ${i + 1}`} loading="lazy" className="h-full w-full object-cover" /></a>)}</span> : null}
          </Fact>
        </Part>
        <Part title="Included and what to carry" note={`${filled(event.included_services?.length, "included item")} · ${filled(event.excluded_services?.length, "excluded item")}`}>
          <Fact label="Included" value={event.included_services} />
          <Fact label="Not included" value={event.excluded_services} />
          <Fact label="Things to carry" value={event.things_to_carry_text} wide />
        </Part>
        <Part title="Fitness, safety and cancellation" note="Who can join, and the rules customers see">
          <Fact label="Fitness needed" value={event.fitness_requirement} wide />
          {event.adventure_activity_category && <Fact label="Activity category" value={event.adventure_activity_category} />}
          {event.activity_types?.length > 0 && <Fact label="Activity type" value={event.activity_types.map((t) => ACTIVITY[t] || t).join(", ")} />}
          {event.peak_group_type && <Fact label="Peak group type" value={event.peak_group_type} />}
          <Fact label="Safety guidelines" value={event.safety_guidelines_text} wide />
          <Fact label="Cancellation policy" value={event.cancellation_policy_text} wide />
        </Part>
        <Part title="Google and search" note={event.seo_title || "Google uses the event name"}>
          <Fact label="Google title" value={event.seo_title} wide />
          <Fact label="Google description" value={event.seo_description} wide />
          <Fact label="Search tags" value={(event.seo_tags || []).join(", ")} wide />
        </Part>
        <Part title="Record" note={`Event ${event.id} · last changed ${when(event.updated_at) || when(event.created_at)}`}>
          <Fact label="Event number" value={event.id} />
          <Fact label="Event ID" value={event.event_id} />
          <Fact label="Added" value={when(event.created_at)} />
          <Fact label="Last changed" value={when(event.updated_at)} />
        </Part>
      </div>

      <div className="mt-6 flex justify-end">
        <button type="button" onClick={() => { setProblem(""); setDeleting(true); }} className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-[#B42318] hover:bg-[#FDECEA]"><Trash2 size={16} aria-hidden="true" /> Delete event</button>
      </div>

      {sharing && <ShareEventDialog event={event} onClose={() => setSharing(false)} />}
      {deleting && (
        <Dialog title="Delete this event?" onClose={() => setDeleting(false)}>
          <p className="text-sm leading-relaxed">“{event.title}” and all its dates will be removed for good. This can&apos;t be undone. To only hide it from the website, edit it and choose Archived.</p>
          <div className="mt-3"><Problem>{problem}</Problem></div>
          <div className="bk-dialog-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" style={btn()} onClick={() => setDeleting(false)}>Keep it</button>
            <button type="button" style={btn("dangerSolid")} disabled={busy} onClick={remove}>{busy ? "Deleting…" : "Delete event"}</button>
          </div>
        </Dialog>
      )}
    </Page>
  );
}
