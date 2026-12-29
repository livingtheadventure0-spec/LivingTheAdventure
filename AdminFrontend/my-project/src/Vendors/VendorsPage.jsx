import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CalendarCheck, LogIn, MessageCircle, Pencil, Phone, Plus, Send } from "lucide-react";
import API from "../api";
import { plural } from "../Dashboard/numbers";
import { Dialog } from "../components/AdminDialog";
import { errorText } from "../components/adminUi";
import { Button, Loading, Nothing, Page, Problem, SearchBox, Tabs } from "../components/page";
import useLoad from "../hooks/useLoad";
import { fmtDay, whatsappLink } from "../Trips/tripText";
import B2BBookingsDialog from "./B2BBookingsDialog";
import EventDealsTab from "./EventDealsTab";
import PartnerMessages from "./PartnerMessages";
import SendDealDialog from "./SendDealDialog";
import SendTripDialog from "./SendTripDialog";
import VendorForm from "./VendorForm";
import VendorTripsTab from "./VendorTripsTab";
import { commissionText, signInMessage } from "./vendorText";

/**
 * Vendors and drivers, and the events they work on (an event can have many), and
 * travel partners who sell the events for a commission per person. "Send trip details"
 * and "Send event deal" write a ready message for WhatsApp or email. A travel partner
 * gets one coupon for each event shared with them, and "Bookings" lists what they booked.
 * Opens for one event with ?event=<event id>. "Event deals" (?view=deals) sets the partners' price on
 * each event, "Vendor trips" (?view=trips) is what we pay vendors who run a trip for us,
 * and "Partner messages" (?view=messages) is the chat with them.
 */

const TABS = [["all", "All"], ["vendor", "Vendors"], ["driver", "Drivers"], ["b2b", "Travel partners"], ["off", "Turned off"]];
const VIEWS = [["", "People"], ["trips", "Vendor trips"], ["deals", "Event deals"], ["messages", "Partner messages"]];
const KINDS = [
  ["vendor", "Vendor", "Hotels, equipment, food, or a company that runs a trip for you."],
  ["driver", "Driver", "Bus and car drivers, with their vehicle and seats."],
  ["b2b", "Travel partner", "Sells your events for a commission on each person."],
];
const loadVendors = () => API.get("/vendors").then(({ data }) => data);
const EMPTY = { vendors: [], events: [], departures: [] };
const inTab = (v, tab) => (tab === "off" ? !v.is_active : v.is_active && (tab === "all" || v.kind === tab));

export default function VendorsPage() {
  const [params, setParams] = useSearchParams();
  const eventId = params.get("event") || "";
  const { data: loaded, loading, error: loadError, reload, setData } = useLoad(loadVendors, "Couldn't load vendors.");
  const data = loaded || EMPTY;
  const [stopError, setStopError] = useState("");
  const error = loadError || stopError;
  const [adding, setAdding] = useState(false); // choosing what to add
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState("all");
  const [editing, setEditing] = useState(null); // null = closed, no id = new
  const [sending, setSending] = useState(null);
  const [bookingsOf, setBookingsOf] = useState(null);
  const [dealFor, setDealFor] = useState(null); // { id } of the first client to message, { event } to start with
  const [added, setAdded] = useState(null); // the travel partner just added: send them the sign-in link
  const view = VIEWS.some(([id]) => id === params.get("view")) ? params.get("view") || "" : "";
  const partnerId = Number(params.get("partner")) || null;

  const refresh = async () => setData((await API.get("/vendors")).data); // waits, so a window that stays open shows the change

  const stop = async (vendor, share) => {
    setStopError("");
    try {
      await API.delete(`/vendors/${vendor.id}/shares/${share.id}`);
      reload();
    } catch (err) {
      setStopError(errorText(err, "Couldn't stop the code."));
    }
  };

  const titles = useMemo(() => Object.fromEntries(data.events.map((e) => [e.event_id, e.title])), [data.events]);
  const ofEvent = data.vendors.filter((v) => !eventId || v.kind === "b2b" || v.event_ids.includes(eventId)); // Travel partners sell every event
  const clients = data.vendors.filter((v) => v.kind === "b2b" && v.is_active);
  const q = search.trim().toLowerCase();
  const shown = ofEvent.filter((v) => inTab(v, tab)).filter((v) => !q
    || [v.name, v.contact_name, v.phone, v.service, v.area, v.vehicle_details, ...(v.shares || []).flatMap((x) => [x.code, titles[x.event_id]])].some((x) => String(x || "").toLowerCase().includes(q)));

  const add = (kind) => { setAdding(false); setEditing({ kind, event_ids: titles[eventId] ? [eventId] : [] }); };
  const addButton = <Button kind="primary" icon={Plus} onClick={() => setAdding(true)}>Add someone</Button>;

  return (
    <Page title="Vendors & partners" text="The people you work with on each event, and travel partners who sell your events." onRefresh={reload} loading={loading} actions={loaded && !view && addButton}>
      <Tabs className="mb-5" value={view} onChange={(id) => setParams(id ? { view: id } : {}, { replace: true })} items={VIEWS.map(([id, label]) => ({ id, label }))} />

      {added && (
        <div role="status" className="mb-5 flex flex-wrap items-center gap-3 rounded-xl bg-[#EAF0FB] px-4 py-3 text-sm text-[#0F172A]">
          <span className="flex-1 basis-60"><strong className="font-semibold">{added.name}</strong> is added. Send them the link to their dashboard.</span>
          <Button kind="whatsapp" icon={MessageCircle} href={whatsappLink(added.phone, signInMessage(added))} target="_blank" rel="noreferrer" onClick={() => setAdded(null)}>Send sign-in link</Button>
          <Button onClick={() => setAdded(null)}>Later</Button>
        </div>
      )}
      <Problem>{error}</Problem>

      {view === "messages" ? <PartnerMessages partnerId={partnerId} onOpen={(id) => setParams(id ? { view, partner: String(id) } : { view }, { replace: true })} />
        : !loaded ? loading && <Loading />
        : view === "deals" ? <EventDealsTab data={data} clients={clients} onChanged={refresh} onTell={(event) => setDealFor({ event })} />
        : view === "trips" ? <VendorTripsTab data={data} onChanged={reload} onAddVendor={() => setEditing({ kind: "vendor", service: "Runs the trip", event_ids: [] })} onEditVendor={setEditing} />
        : data.vendors.length === 0 ? <Nothing title="Nobody here yet">Add a vendor or driver and tick their events, or add a travel partner with their commission.</Nothing>
        : (
          <>
            <div className="mb-3 flex flex-col gap-2 sm:flex-row">
              <SearchBox className="flex-1" label="Search vendors" value={search} onChange={setSearch} placeholder="Search name, phone, vehicle or coupon" />
              <select value={eventId} onChange={(e) => setParams(e.target.value ? { event: e.target.value } : {}, { replace: true })} aria-label="Event" className="h-11 min-w-0 rounded-xl border border-[#E3E8F0] bg-white px-3 text-base text-[#0F172A] sm:w-72 sm:text-sm">
                <option value="">Every event</option>
                {data.events.map((e) => <option key={e.event_id} value={e.event_id}>{e.title}</option>)}
              </select>
            </div>
            <Tabs className="mb-5" label="Kind" value={tab} onChange={setTab} items={TABS.map(([id, label]) => ({ id, label, count: ofEvent.filter((v) => inTab(v, id)).length }))} />
            {tab === "b2b" && clients.length > 1 && <Button className="mb-5" icon={Send} onClick={() => setDealFor({})}>Send a deal to all travel partners</Button>}
            {shown.length === 0
              ? <Nothing title={q ? "Nobody matches your search" : eventId ? `Nobody yet for ${titles[eventId] || "this event"}` : "Nobody here yet"} />
              : (
                <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {shown.map((v) => <VendorCard key={v.id} vendor={v} titles={titles} onEdit={() => setEditing(v)} onBookings={() => setBookingsOf(v)} onMessages={() => setParams({ view: "messages", partner: String(v.id) })} onStop={(share) => stop(v, share)} onSend={() => (v.kind === "b2b" ? setDealFor({ id: v.id }) : setSending(v))} />)}
                </div>
              )}
          </>
        )}

      {adding && (
        <Dialog title="Who are you adding?" onClose={() => setAdding(false)}>
          <div className="space-y-2">
            {KINDS.map(([kind, label, text]) => (
              <button key={kind} type="button" onClick={() => add(kind)} className="block w-full rounded-xl border border-[#E3E8F0] bg-white px-4 py-3 text-left hover:bg-[#F8FAFD]">
                <span className="block text-sm font-semibold text-[#0F172A]">{label}</span>
                <span className="mt-0.5 block text-sm text-[#5B6475]">{text}</span>
              </button>
            ))}
          </div>
        </Dialog>
      )}
      {editing && <VendorForm vendor={editing} events={data.events} onClose={() => setEditing(null)} onSaved={(saved) => { setEditing(null); if (saved?.kind === "b2b") setAdded(saved); reload(); }} />}
      {dealFor && <SendDealDialog clients={dealFor.id ? clients.filter((c) => c.id === dealFor.id) : clients} firstId={dealFor.id} events={data.events} departures={data.departures} eventId={dealFor.event || eventId} onClose={() => setDealFor(null)} onShared={reload} />}
      {bookingsOf && <B2BBookingsDialog client={bookingsOf} onClose={() => setBookingsOf(null)} />}
      {sending && <SendTripDialog vendor={sending} departures={data.departures} eventId={eventId} onClose={() => setSending(null)} onDriverSaved={reload} />}
    </Page>
  );
}

function VendorCard({ vendor: v, titles, onEdit, onSend, onBookings, onMessages, onStop }) {
  const isDriver = v.kind === "driver";
  const isB2B = v.kind === "b2b";
  const about = (isDriver ? [v.vehicle_details, v.seats ? `${v.seats} seats` : "", v.area] : [v.contact_name, v.area]).filter(Boolean).join(", ");
  return (
    <article className="flex min-w-0 flex-col gap-4 rounded-2xl border border-[#E3E8F0] bg-white p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-words text-base font-semibold text-[#0F172A]">{v.name}</h2>
          <p className="mt-0.5 text-sm text-[#5B6475]">{isDriver ? "Driver" : isB2B ? "Travel partner" : v.service || "Vendor"} · {v.phone}</p>
          {about && <p className="mt-0.5 break-words text-sm text-[#5B6475]">{about}</p>}
        </div>
        <Button icon={Pencil} onClick={onEdit} aria-label={`Edit ${v.name}`} />
      </div>

      <div className="text-sm">
        {isB2B ? <p><span className="text-[#5B6475]">Usual commission: </span><strong className="font-semibold text-[#0F172A]">{commissionText(v.commission_type, v.commission_value)}</strong></p>
          : v.event_ids.length === 0 ? <p className="text-[#5B6475]">Not linked to an event yet</p> : (
            <>
              <p className="text-[#5B6475]">Works on</p>
              <ul className="mt-0.5 space-y-0.5 text-[#0F172A]">
                {v.event_ids.slice(0, 4).map((id) => <li key={id} className="truncate">{titles[id]}</li>)}
                {v.event_ids.length > 4 && <li className="text-[#5B6475]">and {v.event_ids.length - 4} more</li>}
              </ul>
            </>
          )}
      </div>

      {isB2B && (
        <div className="text-sm text-[#5B6475]">
          <p>{v.shares.length === 0 ? "No events shared yet. Use Send event deal." : "Shared events"}{v.has_account ? "" : " They haven't signed in on the website yet."}</p>
          <ul className="mt-2 space-y-3 empty:hidden">
            {v.shares.map((x) => (
              <li key={x.id}>
                <p className="break-words font-medium text-[#0F172A]">{x.event_id ? titles[x.event_id] || "Deleted event" : "Every event"}</p>
                <p className="break-words"><span className="font-medium text-[#0F172A]">{x.code}</span> · {x.status === "active" ? (x.ends_on ? `till ${fmtDay(x.ends_on, { weekday: undefined })}` : "on") : x.status === "expired" ? "ended" : "stopped"}{x.from_all && x.status === "active" ? " · deal for all partners" : ""}</p>
                {x.part_advance && x.status === "active" && <p>Part payment: ₹{x.part_advance.toLocaleString("en-IN")} per person first</p>}
                <p>{x.bookings ? `${plural(x.bookings, "booking")}, ${plural(x.people, "person", "people")}` : "No bookings yet"}</p>
                {!x.event_id && x.status === "active" && <button type="button" onClick={() => onStop(x)} className="mt-1 font-medium text-[#B42318] hover:underline">Stop this code</button>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {v.notes && <p className="whitespace-pre-wrap break-words text-sm text-[#5B6475]">{v.notes}</p>}

      <div className="flex flex-wrap gap-2">
        {v.is_active && <Button kind="primary" icon={Send} onClick={onSend}>{isB2B ? "Send event deal" : "Send trip details"}</Button>}
        {isB2B && <Button icon={CalendarCheck} onClick={onBookings}>Bookings</Button>}
        {isB2B && <Button icon={MessageCircle} onClick={onMessages}>Messages</Button>}
        {isB2B && v.is_active && <Button icon={LogIn} href={whatsappLink(v.phone, signInMessage(v))} target="_blank" rel="noreferrer">Sign-in link</Button>}
        <Button icon={Phone} href={`tel:${v.phone}`} aria-label={`Call ${v.name}`}>Call</Button>
      </div>
    </article>
  );
}
