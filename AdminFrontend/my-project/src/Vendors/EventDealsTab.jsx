import { useMemo, useState } from "react";
import { Pencil, Plus, Send } from "lucide-react";
import { btn, C } from "../components/adminUi";
import { Nothing, SearchBox, Tabs } from "../components/page";
import { fmtDay } from "../Trips/tripText";
import EventDealDialog from "./EventDealDialog";
import { afterDeal, eventOffer, priceRange } from "./vendorText";

/**
 * Every event with its deals for travel partners: one for all of them, and own deals for
 * one partner (an own deal always wins). Partners see the trip as an offer only with a deal.
 */

const FILTERS = [
  ["open", "Can be booked", (e) => Boolean(e.offer.prices)],
  ["with", "Has a deal", (e) => e.running || e.own.length > 0],
  ["without", "No deal", (e) => !e.running && e.own.length === 0],
  ["all", "All", () => true],
];

export default function EventDealsTab({ data, clients, onChanged, onTell }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("open");
  const [open, setOpen] = useState(null); // { id, who }

  const events = useMemo(() => data.events.filter((e) => e.published).map((e) => {
    const deal = (data.deals || []).find((x) => x.event_id === e.event_id);
    const own = clients
      .map((client) => ({ client, share: client.shares.find((x) => x.event_id === e.event_id && x.status === "active" && !x.from_all) }))
      .filter((x) => x.share);
    return { ...e, offer: eventOffer(e, data.departures), deal, running: deal?.status === "active", own };
  }).sort((a, b) => Boolean(b.offer.prices) - Boolean(a.offer.prices) || b.page_id - a.page_id), [data, clients]);

  const q = search.trim().toLowerCase();
  const found = events.filter((e) => !q || [e.title, e.location].some((x) => String(x || "").toLowerCase().includes(q)));
  const shown = found.filter(FILTERS.find(([id]) => id === filter)[2]);
  const current = open && events.find((e) => e.event_id === open.id);

  if (clients.length === 0) {
    return <Nothing title="No travel partners yet">Add a travel partner first. Then set their price on each event here.</Nothing>;
  }
  return (
    <>
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center">
        <Tabs label="Events" value={filter} onChange={setFilter} items={FILTERS.map(([id, label, test]) => ({ id, label, count: found.filter(test).length }))} />
        <SearchBox className="flex-1" label="Search events" value={search} onChange={setSearch} placeholder="Search event or place" />
      </div>

      {shown.length === 0 ? <Nothing title={q ? "No event matches your search" : "No events here"} /> : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 12 }}>
          {shown.map((e) => (
            <li key={e.event_id} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 16, padding: 20, minWidth: 0 }}>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: C.ink, overflowWrap: "anywhere" }}>{e.title}</h2>
              <p style={{ margin: "3px 0 12px", fontSize: 14, color: C.muted, lineHeight: 1.5 }}>
                {e.offer.prices
                  ? <>Web price {priceRange(e.offer.prices)} · {fmtDay(e.offer.dates[0].start_datetime, { weekday: undefined })}{e.offer.dates.length > 1 ? ` and ${e.offer.dates.length - 1} more ${e.offer.dates.length === 2 ? "date" : "dates"}` : ""}</>
                  : "No coming dates"}
              </p>
              <Row name="All partners" text={e.deal && e.deal.status !== "paused"
                ? <DealText offer={e.offer} deal={e.deal} ended={e.deal.status === "expired"} extra={e.deal.left_out.length ? ` · ${e.deal.left_out.length} left out` : ""} />
                : <span style={{ color: C.muted }}>No deal</span>}>
                {e.running && <button type="button" onClick={() => onTell(e.event_id)} style={{ ...btn(), padding: "9px 12px" }}><Send size={14} /> Tell partners</button>}
                <button type="button" onClick={() => setOpen({ id: e.event_id, who: "all" })} style={{ ...btn(e.running ? "" : "primary"), padding: "9px 12px" }}>{e.running ? <><Pencil size={14} /> Change</> : <><Plus size={14} /> Set a deal</>}</button>
              </Row>
              {e.own.map(({ client, share }) => (
                <Row key={client.id} name={client.name} text={<DealText offer={e.offer} deal={share} />}>
                  <button type="button" onClick={() => setOpen({ id: e.event_id, who: client.id })} aria-label={`Change the deal of ${client.name} on ${e.title}`} style={{ ...btn(), padding: "9px 12px" }}><Pencil size={14} /> Change</button>
                </Row>
              ))}
              <button type="button" onClick={() => setOpen({ id: e.event_id, who: clients.find((c) => !e.own.some((x) => x.client.id === c.id))?.id ?? clients[0].id })}
                style={{ border: 0, background: "none", color: "var(--bk-blue)", fontSize: 14, fontWeight: 600, padding: "10px 0 0", cursor: "pointer" }}>Deal for one partner</button>
            </li>
          ))}
        </ul>
      )}
      {current && <EventDealDialog key={open.id} event={current} clients={clients} firstWho={open.who} onClose={() => setOpen(null)} onChanged={onChanged} />}
    </>
  );
}

function DealText({ offer, deal, ended, extra = "" }) {
  return (
    <>
      <strong>{offer.prices ? priceRange(afterDeal(offer.prices, deal)) : deal.commission_type === "percent" ? `${deal.commission_value}% off` : `₹${deal.commission_value.toLocaleString("en-IN")} off`}</strong>
      <span style={{ color: ended ? C.red : C.muted }}> · {ended ? "ended on" : "till"} {fmtDay(deal.ends_on, { weekday: undefined })}{deal.part_advance ? " · part payment" : ""}{extra}</span>
    </>
  );
}

function Row({ name, text, children }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", borderTop: `1px solid ${C.border}`, padding: "10px 0" }}>
      <div style={{ flex: "1 1 220px", minWidth: 0, fontSize: 14, lineHeight: 1.5 }}>
        <div style={{ fontSize: 12, color: C.muted, overflowWrap: "anywhere" }}>{name}</div>
        <div>{text}</div>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{children}</div>
    </div>
  );
}
