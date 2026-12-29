import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { BusFront, CalendarCheck, Handshake, LogIn, MessageCircle, Pencil, Phone, Plus, Search, Send, Store } from "lucide-react";
import API from "../api";
import Navbar from "../components/Navbar/NavBar";
import { btn, C, errorText, inputStyle } from "../components/adminUi";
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
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const inTab = (v, tab) => (tab === "off" ? !v.is_active : v.is_active && (tab === "all" || v.kind === tab));

export default function VendorsPage() {
  const [params, setParams] = useSearchParams();
  const eventId = params.get("event") || "";
  const [data, setData] = useState({ vendors: [], events: [], departures: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState("all");
  const [editing, setEditing] = useState(null); // null = closed, no id = new
  const [sending, setSending] = useState(null);
  const [bookingsOf, setBookingsOf] = useState(null);
  const [dealFor, setDealFor] = useState(null); // { id } of the first client to message, { event } to start with
  const [added, setAdded] = useState(null); // the travel partner just added: send them the sign-in link
  const view = VIEWS.some(([id]) => id === params.get("view")) ? params.get("view") || "" : "";
  const partnerId = Number(params.get("partner")) || null;

  useEffect(() => {
    let cancelled = false;
    API.get("/vendors")
      .then((res) => { if (!cancelled) { setData(res.data); setError(""); } })
      .catch((err) => { if (!cancelled) setError(errorText(err, "Couldn't load vendors.")); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [reloadKey]);
  const reload = () => setReloadKey((k) => k + 1);
  const refresh = async () => setData((await API.get("/vendors")).data); // waits, so a window that stays open shows the change

  const stop = async (vendor, share) => {
    try {
      await API.delete(`/vendors/${vendor.id}/shares/${share.id}`);
      reload();
    } catch (err) {
      setError(errorText(err, "Couldn't stop the code."));
    }
  };

  const titles = useMemo(() => Object.fromEntries(data.events.map((e) => [e.event_id, e.title])), [data.events]);
  const ofEvent = data.vendors.filter((v) => !eventId || v.kind === "b2b" || v.event_ids.includes(eventId)); // Travel partners sell every event
  const clients = data.vendors.filter((v) => v.kind === "b2b" && v.is_active);
  const q = search.trim().toLowerCase();
  const shown = ofEvent.filter((v) => inTab(v, tab)).filter((v) => !q
    || [v.name, v.contact_name, v.phone, v.service, v.area, v.vehicle_details, ...(v.shares || []).flatMap((x) => [x.code, titles[x.event_id]])].some((x) => String(x || "").toLowerCase().includes(q)));

  const add = (kind) => setEditing({ kind, event_ids: titles[eventId] ? [eventId] : [] });
  const addButtons = (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <button onClick={() => add("b2b")} disabled={Boolean(error) || loading} style={{ ...btn(), padding: "10px 14px" }}><Plus size={15} /> Add travel partner</button>
      <button onClick={() => add("driver")} disabled={Boolean(error) || loading} style={{ ...btn(), padding: "10px 14px" }}><Plus size={15} /> Add driver</button>
      <button onClick={() => add("vendor")} disabled={Boolean(error) || loading} style={{ ...btn("primary"), padding: "10px 14px" }}><Plus size={15} /> Add vendor</button>
    </div>
  );

  return (
    <div style={{ background: "var(--bk-cream)", minHeight: "100vh", color: C.ink }}>
      <Navbar />
      <main style={{ padding: "clamp(16px, 3vw, 42px)", maxWidth: 1200, margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 14, marginBottom: 20, flexWrap: "wrap" }}>
          <div>
            <h1 style={{ fontSize: "clamp(26px,4vw,38px)", margin: 0, fontWeight: 600 }}>Vendors, drivers & travel partners</h1>
            {!view && <p style={{ color: C.muted, margin: "8px 0 0", fontSize: 14, lineHeight: 1.5, maxWidth: 560 }}>
              The people you work with on each event, and travel partners who sell your events. Message them from here.
            </p>}
          </div>
          {data.vendors.length > 0 && !view && addButtons}
        </div>

        <div role="group" aria-label="Show" style={{ display: "flex", gap: 4, borderBottom: `1px solid ${C.border}`, marginBottom: 18, overflowX: "auto" }}>
          {VIEWS.map(([id, label]) => {
            const on = view === id;
            return (
              <button key={id} type="button" aria-pressed={on} onClick={() => setParams(id ? { view: id } : {}, { replace: true })}
                style={{ border: 0, borderBottom: `2px solid ${on ? C.navy : "transparent"}`, background: "none", color: on ? C.navy : C.muted, padding: "11px 12px", fontSize: 14, fontWeight: 600, whiteSpace: "nowrap", cursor: "pointer" }}>
                {label}
              </button>
            );
          })}
        </div>

        {added && (
          <div role="status" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: 14, marginBottom: 16, background: "var(--bk-blue-bg)", borderRadius: 10, fontSize: 14 }}>
            <span style={{ flex: "1 1 240px" }}><strong>{added.name}</strong> is added. Send them the link to their dashboard.</span>
            <a href={whatsappLink(added.phone, signInMessage(added))} target="_blank" rel="noreferrer" onClick={() => setAdded(null)} style={{ ...btn("primary"), textDecoration: "none", padding: "10px 12px" }}><MessageCircle size={14} /> Send sign-in link</a>
            <button type="button" onClick={() => setAdded(null)} style={{ ...btn(), padding: "10px 12px" }}>Later</button>
          </div>
        )}

        {error && <div role="alert" style={{ padding: 14, marginBottom: 16, background: C.redBg, border: `1px solid ${C.redBorder}`, borderRadius: 10, color: C.red, fontSize: 13 }}>{error}</div>}

        {view === "deals" && (loading ? <Empty>Loading deals…</Empty> : <EventDealsTab data={data} clients={clients} onChanged={refresh} onTell={(event) => setDealFor({ event })} />)}
        {view === "trips" && (loading ? <Empty>Loading vendor trips…</Empty> : <VendorTripsTab data={data} onChanged={reload} onAddVendor={() => setEditing({ kind: "vendor", service: "Runs the trip", event_ids: [] })} onEditVendor={setEditing} />)}
        {view === "messages" && <PartnerMessages partnerId={partnerId} onOpen={(id) => setParams(id ? { view, partner: String(id) } : { view }, { replace: true })} />}

        {!view && data.vendors.length > 0 && (
          <>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
              <select value={eventId} onChange={(e) => setParams(e.target.value ? { event: e.target.value } : {}, { replace: true })} aria-label="Event" style={{ ...inputStyle, flex: "1 1 240px", width: "auto", minWidth: 0, fontSize: 14 }}>
                <option value="">All events</option>
                {data.events.map((e) => <option key={e.event_id} value={e.event_id}>{e.title}</option>)}
              </select>
              <div style={{ position: "relative", flex: "1 1 240px" }}>
                <Search size={15} aria-hidden="true" style={{ position: "absolute", left: 12, top: 12, color: C.muted }} />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, phone, vehicle, coupon" aria-label="Search vendors" style={{ ...inputStyle, paddingLeft: 36, fontSize: 14 }} />
              </div>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 18 }}>
              {TABS.map(([id, label]) => {
                const on = tab === id;
                return (
                  <button key={id} type="button" aria-pressed={on} onClick={() => setTab(id)}
                    style={{ border: `1px solid ${on ? C.navy : C.border}`, background: on ? "var(--bk-primary)" : C.card, color: on ? "var(--bk-cream)" : C.ink, borderRadius: 999, padding: "8px 14px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                    {label} ({ofEvent.filter((v) => inTab(v, id)).length})
                  </button>
                );
              })}
            </div>
          </>
        )}

        {!view && tab === "b2b" && clients.length > 1 && (
          <button onClick={() => setDealFor({})} style={{ ...btn("primary"), padding: "10px 14px", marginBottom: 14 }}><Send size={14} /> Send a deal to all travel partners</button>
        )}

        {view ? null : loading ? (
          <Empty>Loading vendors…</Empty>
        ) : error && data.vendors.length === 0 ? null : data.vendors.length === 0 ? (
          <Empty>
            <p style={{ fontWeight: 700, color: C.ink, margin: "0 0 4px", fontSize: 15 }}>No vendors yet</p>
            <p style={{ margin: "0 0 16px" }}>Add a vendor or driver and tick their events, or add a travel partner with their commission.</p>
            <div style={{ display: "flex", justifyContent: "center" }}>{addButtons}</div>
          </Empty>
        ) : shown.length === 0 ? (
          <Empty>{q ? "No one matches your search." : eventId ? `No one here yet for ${titles[eventId] || "this event"}.` : "No one here yet."}</Empty>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(330px, 100%), 1fr))", gap: 14 }}>
            {shown.map((v) => <VendorCard key={v.id} vendor={v} titles={titles} onEdit={() => setEditing(v)} onBookings={() => setBookingsOf(v)} onMessages={() => setParams({ view: "messages", partner: String(v.id) })} onStop={(share) => stop(v, share)} onSend={() => (v.kind === "b2b" ? setDealFor({ id: v.id }) : setSending(v))} />)}
          </div>
        )}
      </main>

      {editing && <VendorForm vendor={editing} events={data.events} onClose={() => setEditing(null)} onSaved={(saved) => { setEditing(null); if (saved?.kind === "b2b") setAdded(saved); reload(); }} />}
      {dealFor && <SendDealDialog clients={dealFor.id ? clients.filter((c) => c.id === dealFor.id) : clients} firstId={dealFor.id} events={data.events} departures={data.departures} eventId={dealFor.event || eventId} onClose={() => setDealFor(null)} onShared={reload} />}
      {bookingsOf && <B2BBookingsDialog client={bookingsOf} onClose={() => setBookingsOf(null)} />}
      {sending && <SendTripDialog vendor={sending} departures={data.departures} eventId={eventId} onClose={() => setSending(null)} onDriverSaved={reload} />}
    </div>
  );
}

function VendorCard({ vendor: v, titles, onEdit, onSend, onBookings, onMessages, onStop }) {
  const isDriver = v.kind === "driver";
  const isB2B = v.kind === "b2b";
  const Icon = isDriver ? BusFront : isB2B ? Handshake : Store;
  const about = isDriver
    ? [v.vehicle_details, v.seats ? `${v.seats} seats` : "", v.area]
    : [v.contact_name, v.area];
  return (
    <article style={{ minWidth: 0, background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "start" }}>
        <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: 10, background: "var(--bk-blue-bg)", color: "var(--bk-blue)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Icon size={19} /></span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: C.navy, overflowWrap: "anywhere" }}>{v.name}</h2>
          <p style={{ margin: "2px 0 0", fontSize: 13, color: C.muted }}>{isDriver ? "Driver" : isB2B ? "Travel partner" : v.service || "Vendor"} · {v.phone}</p>
          {about.some(Boolean) && <p style={{ margin: "2px 0 0", fontSize: 13, color: C.muted, overflowWrap: "anywhere" }}>{about.filter(Boolean).join(", ")}</p>}
        </div>
        <button onClick={onEdit} aria-label={`Edit ${v.name}`} style={{ ...btn(), padding: 10 }}><Pencil size={14} /></button>
      </div>

      <div style={{ fontSize: 13 }}>
        <p style={{ margin: "0 0 4px", fontSize: 12, color: C.muted }}>{isB2B ? "Usual commission" : "Events"}</p>
        {isB2B ? <strong style={{ fontSize: 15 }}>{commissionText(v.commission_type, v.commission_value)}</strong> : v.event_ids.length === 0 ? <span style={{ color: C.muted }}>Not linked to an event yet</span> : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 3 }}>
            {v.event_ids.slice(0, 4).map((id) => <li key={id} style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{titles[id]}</li>)}
            {v.event_ids.length > 4 && <li style={{ color: C.muted }}>and {v.event_ids.length - 4} more</li>}
          </ul>
        )}
      </div>
      {isB2B && (
        <div style={{ fontSize: 13 }}>
          <p style={{ margin: "0 0 4px", fontSize: 12, color: C.muted }}>Shared events{v.has_account ? "" : " · hasn't signed in on the website yet"}</p>
          {v.shares.length === 0 ? <span style={{ color: C.muted }}>None yet. Click Send event deal.</span> : (
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
              {v.shares.map((x) => (
                <li key={x.id}>
                  <div style={{ fontWeight: 700, overflowWrap: "anywhere" }}>{x.event_id ? titles[x.event_id] || "Deleted event" : "Every event"}</div>
                  <div style={{ color: C.muted, marginTop: 2, overflowWrap: "anywhere" }}>
                    <strong style={{ color: C.ink }}>{x.code}</strong> · {x.status === "active" ? (x.ends_on ? `till ${fmtDay(x.ends_on, { weekday: undefined })}` : "on") : x.status === "expired" ? "ended" : "stopped"}{x.from_all && x.status === "active" ? " · deal for all partners" : ""}
                  </div>
                  {x.part_advance && x.status === "active" && <div style={{ color: C.muted, marginTop: 2 }}>Part payment: ₹{x.part_advance.toLocaleString("en-IN")} per person first</div>}
                  <div style={{ color: C.muted, marginTop: 2 }}>{x.bookings ? `${plural(x.bookings, "booking")}, ${plural(x.people, "person", "people")}` : "No bookings yet"}</div>
                  {!x.event_id && x.status === "active" && <button type="button" onClick={() => onStop(x)} style={{ ...btn(), color: C.red, marginTop: 6 }}>Stop this code</button>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {v.notes && <p style={{ margin: 0, fontSize: 13, color: C.muted, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{v.notes}</p>}

      <div style={{ display: "flex", gap: 8, marginTop: "auto", flexWrap: "wrap" }}>
        {v.is_active && <button onClick={onSend} style={{ ...btn("primary"), flex: 1, justifyContent: "center", padding: "10px 12px", whiteSpace: "nowrap" }}><Send size={14} /> {isB2B ? "Send event deal" : "Send trip details"}</button>}
        {isB2B && <button onClick={onBookings} style={{ ...btn(), padding: "10px 12px" }}><CalendarCheck size={14} /> Bookings</button>}
        {isB2B && <button onClick={onMessages} style={{ ...btn(), padding: "10px 12px" }}><MessageCircle size={14} /> Messages</button>}
        {isB2B && v.is_active && <a href={whatsappLink(v.phone, signInMessage(v))} target="_blank" rel="noreferrer" style={{ ...btn(), textDecoration: "none", padding: "10px 12px" }}><LogIn size={14} /> Send sign-in link</a>}
        <a href={`tel:${v.phone}`} aria-label={`Call ${v.name}`} style={{ ...btn(), textDecoration: "none", padding: "10px 12px" }}><Phone size={14} /> Call</a>
      </div>
    </article>
  );
}

function Empty({ children }) {
  return <div style={{ padding: "44px 20px", textAlign: "center", background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, color: C.muted, fontSize: 14 }}>{children}</div>;
}
