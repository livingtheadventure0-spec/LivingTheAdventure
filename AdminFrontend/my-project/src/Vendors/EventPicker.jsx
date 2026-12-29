import { useState } from "react";
import { Search } from "lucide-react";
import { btn, C, inputStyle } from "../components/adminUi";
import { fmtDay } from "../Trips/tripText";
import { priceRange } from "./vendorText";

/**
 * Choose the event to share: search by name, place or coupon code, and filter by
 * dates or by whether this client already has a coupon for it.
 * Closed, it shows the chosen event with "Change event".
 */

const FILTERS = [
  ["dates", "Can be booked", (e) => Boolean(e.offer.prices)],
  ["without", "No coupon yet", (e) => !isOn(e)],
  ["with", "Has coupon", (e) => isOn(e)],
  ["all", "All", () => true],
];
const isOn = (e) => e.share?.status === "active";

function details(e) {
  if (!e.offer.prices) return [e.location, "No coming dates"].filter(Boolean).join(" · ");
  const first = fmtDay(e.offer.dates[0].start_datetime, { weekday: undefined });
  const more = e.offer.dates.length - 1;
  return [e.location, more ? `${first} and ${more} more ${more === 1 ? "date" : "dates"}` : first, priceRange(e.offer.prices)].filter(Boolean).join(" · ");
}

/** `events` carry `offer` and this client's `share` (their coupon for it, if any). */
export default function EventPicker({ events, chosen, clientName, open, onOpen, onChoose }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("dates");
  const event = events.find((e) => e.event_id === chosen);

  if (event && !open) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 12, border: `1px solid ${C.border}`, borderRadius: 10, padding: "12px 14px" }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 14, fontWeight: 700, overflowWrap: "anywhere" }}>{event.title}</div>
          <div style={{ fontSize: 12, color: C.muted, marginTop: 3, lineHeight: 1.5 }}>{details(event)}</div>
        </div>
        <button type="button" onClick={onOpen} style={{ ...btn(), flexShrink: 0, padding: "10px 12px" }}>Change event</button>
      </div>
    );
  }

  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = events.filter((e) => {
    const text = `${e.title} ${e.location || ""} ${e.share?.code || ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  const shown = found.filter(FILTERS.find(([id]) => id === filter)[2]);

  return (
    <section aria-label="Choose an event">
      <div style={{ position: "relative" }}>
        <Search size={15} aria-hidden="true" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: C.muted }} />
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} autoFocus autoComplete="off"
          placeholder="Search event, place or code" aria-label="Search events" style={{ ...inputStyle, paddingLeft: 36 }} />
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "10px 0" }}>
        {FILTERS.map(([id, label, test]) => {
          const on = filter === id;
          return (
            <button key={id} type="button" aria-pressed={on} onClick={() => setFilter(id)}
              style={{ border: `1px solid ${on ? C.navy : C.border}`, background: on ? "var(--bk-primary)" : C.card, color: on ? "var(--bk-cream)" : C.ink, borderRadius: 999, padding: "8px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
              {label} ({found.filter(test).length})
            </button>
          );
        })}
      </div>
      {shown.length === 0 ? (
        <div style={{ padding: "22px 14px", textAlign: "center", fontSize: 13, color: C.muted, border: `1px solid ${C.border}`, borderRadius: 10 }}>
          <p style={{ margin: 0 }}>{words.length ? "No event matches your search here." : "No events here."}</p>
          {filter !== "all" && found.length > 0 && <button type="button" onClick={() => setFilter("all")} style={{ ...btn(), marginTop: 10 }}>Show all {found.length}</button>}
        </div>
      ) : (
        <ul className="event-picker" style={{ listStyle: "none", margin: 0, padding: 0, border: `1px solid ${C.border}`, borderRadius: 10, maxHeight: "min(380px, 46vh)", overflowY: "auto" }}>
          {shown.map((e) => (
            <li key={e.event_id}>
              <button type="button" onClick={() => onChoose(e.event_id)} aria-current={e.event_id === chosen || undefined}
                style={{ display: "block", width: "100%", textAlign: "left", border: 0, color: C.ink, padding: "12px 14px", cursor: "pointer" }}>
                <span style={{ display: "block", fontSize: 14, fontWeight: 700, overflowWrap: "anywhere" }}>{e.title}</span>
                <span style={{ display: "block", fontSize: 12, color: C.muted, marginTop: 3, lineHeight: 1.5 }}>{details(e)}</span>
                {isOn(e) && <span style={{ display: "block", fontSize: 12, color: "var(--bk-green)", marginTop: 3, overflowWrap: "anywhere" }}>{clientName} has <strong>{e.share.code}</strong></span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <style>{`
        .event-picker li + li { border-top: 1px solid var(--bk-border) }
        .event-picker button { background: transparent }
        .event-picker button:hover, .event-picker button[aria-current] { background: var(--bk-blue-bg) }
        .event-picker button:focus-visible { outline: 2px solid var(--bk-blue); outline-offset: -2px }
      `}</style>
    </section>
  );
}
