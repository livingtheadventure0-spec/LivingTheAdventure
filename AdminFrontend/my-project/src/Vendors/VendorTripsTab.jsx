import { useEffect, useMemo, useState } from "react";
import { IndianRupee, MessageCircle, Pencil, Phone, Plus, UserRound } from "lucide-react";
import API from "../api";
import { btn, C, errorText, inputStyle } from "../components/adminUi";
import { parseDate, tripDates } from "../Trips/tripText";
import SendTripDialog from "./SendTripDialog";
import { CoordinatorDialog, PaymentsDialog, VendorTripDialog } from "./VendorTripDialogs";
import { money } from "./vendorText";
import VendorPayDialog from "./VendorPayDialog";

/**
 * Trip dates another company runs for us: our rate per person, how many are booked,
 * what we have to pay the vendor and have paid, and the coordinator they send.
 */

const today = () => new Date(new Date().setHours(0, 0, 0, 0));
const isOver = (t) => { const end = parseDate(t.end_datetime || t.start_datetime); return !end || end < today(); };
const FILTERS = [
  ["coming", "Coming", (t) => !isOver(t)],
  ["owe", "Left to pay", (t) => t.left > 0],
  ["over", "Finished", isOver],
  ["all", "All", () => true],
];
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default function VendorTripsTab({ data, onChanged, onAddVendor, onEditVendor }) {
  const [trips, setTrips] = useState(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("coming");
  const [vendorId, setVendorId] = useState("");
  const [open, setOpen] = useState(null); // { what: "set" | "pay" | "coordinator" | "send" | "together", id, event, vendor }

  useEffect(() => {
    let cancelled = false;
    API.get("/vendors/trips")
      .then((res) => { if (!cancelled) setTrips(res.data.trips); })
      .catch((err) => { if (!cancelled) setError(errorText(err, "Couldn't load the vendor trips.")); });
    return () => { cancelled = true; };
  }, []);

  const people = useMemo(() => Object.fromEntries(data.vendors.map((v) => [v.id, v])), [data.vendors]);
  const vendors = data.vendors.filter((v) => v.kind === "vendor" && v.is_active);

  if (error) return <Box>{error}</Box>;
  if (!trips) return <Box>Loading vendor trips…</Box>;

  const mine = trips.filter((t) => !vendorId || t.vendor_id === Number(vendorId));
  const shown = mine.filter(FILTERS.find(([id]) => id === filter)[2]);
  if (filter !== "coming") shown.reverse(); // newest first
  const used = [...new Set(trips.map((t) => t.vendor_id))].map((id) => people[id]).filter(Boolean);
  const sum = (list, key) => list.reduce((n, t) => n + t[key], 0);
  const coming = mine.filter((t) => !isOver(t));
  // New dates of an event a vendor already runs, where nobody has set a rate yet.
  const withoutRate = data.events
    .filter((e) => trips.some((t) => t.event_id === e.event_id))
    .map((e) => ({ ...e, dates: data.departures.filter((d) => d.event_id === e.event_id && !trips.some((t) => t.schedule_id === d.schedule_id)) }))
    .filter((e) => e.dates.length > 0);
  const current = open?.id && trips.find((t) => t.schedule_id === open.id);
  const close = () => setOpen(null);
  const saved = (next) => { setTrips(next); onChanged(); };
  const accounts = used.filter((v) => !vendorId || v.id === Number(vendorId)).map((v) => {
    const owed = trips.filter((t) => t.vendor_id === v.id && t.left > 0);
    return { vendor: v, owed, left: sum(owed, "left") };
  });

  if (vendors.length === 0 && trips.length === 0) {
    return (
      <Box>
        <p style={{ margin: "0 0 14px" }}>First add the company that runs the trip as a vendor. Then set your rate here.</p>
        <button type="button" onClick={onAddVendor} style={{ ...btn("primary"), padding: "10px 14px" }}><Plus size={15} /> Add vendor</button>
      </Box>
    );
  }

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <p style={{ margin: 0, fontSize: 14, color: C.muted, lineHeight: 1.5, maxWidth: 560 }}>Trips another company runs and you sell. The amount to pay changes by itself with each booking and cancellation.</p>
        <button type="button" onClick={() => setOpen({ what: "set" })} style={{ ...btn("primary"), padding: "10px 14px" }}><Plus size={15} /> Add vendor trip</button>
      </div>

      {trips.length > 0 && (
        <dl className="vt-totals" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10, margin: "0 0 16px" }}>
          {[
            ["Left to pay vendors", money(mine.reduce((n, t) => n + Math.max(0, t.left), 0))],
            ["People on coming trips", sum(coming, "people")],
            ["Paid to vendors so far", money(sum(mine, "paid"))],
          ].map(([label, value]) => (
            <div key={label} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: "12px 14px" }}>
              <dt style={{ fontSize: 12, color: C.muted }}>{label}</dt>
              <dd style={{ margin: "3px 0 0", fontSize: 20, fontWeight: 700, color: C.navy }}>{value}</dd>
            </div>
          ))}
        </dl>
      )}

      {accounts.length > 0 && (
        <section aria-label="Pay vendors" style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: "4px 14px", marginBottom: 16 }}>
          {accounts.map(({ vendor: v, owed, left }, i) => (
            <div key={v.id} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "12px 0", borderTop: i ? `1px solid ${C.border}` : 0 }}>
              <div style={{ flex: "1 1 240px", minWidth: 0, fontSize: 13, lineHeight: 1.5 }}>
                <strong style={{ fontSize: 15, color: C.navy, overflowWrap: "anywhere" }}>{v.name}</strong>
                <div style={{ color: C.muted }}>{owed.length ? <>{plural(sum(owed, "bookings"), "booking")} on {plural(owed.length, "trip")}, <strong style={{ color: "var(--bk-amber)" }}>{money(left)} left to pay</strong></> : "Nothing left to pay"}</div>
              </div>
              <button type="button" onClick={() => setOpen({ what: "together", vendor: v.id })} style={{ ...btn(owed.length ? "primary" : ""), padding: "10px 14px" }}><IndianRupee size={14} /> {owed.length ? "Pay all together" : "Past payments"}</button>
            </div>
          ))}
        </section>
      )}

      {withoutRate.map((e) => (
        <div key={e.event_id} role="status" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "10px 14px", marginBottom: 10, background: "var(--bk-blue-bg)", borderRadius: 10, fontSize: 14 }}>
          <span style={{ flex: "1 1 240px", overflowWrap: "anywhere" }}><strong>{e.title}</strong>: {plural(e.dates.length, "more date")} without a vendor rate.</span>
          <button type="button" onClick={() => setOpen({ what: "set", event: e.event_id })} style={{ ...btn(), padding: "9px 12px" }}>Set rate</button>
        </div>
      ))}

      {trips.length > 0 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", margin: "6px 0 16px" }}>
          {FILTERS.map(([id, label, test]) => {
            const on = filter === id;
            return (
              <button key={id} type="button" aria-pressed={on} onClick={() => setFilter(id)}
                style={{ border: `1px solid ${on ? C.navy : C.border}`, background: on ? "var(--bk-primary)" : C.card, color: on ? "var(--bk-cream)" : C.ink, borderRadius: 999, padding: "8px 14px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                {label} ({mine.filter(test).length})
              </button>
            );
          })}
          {used.length > 1 && (
            <select value={vendorId} onChange={(e) => setVendorId(e.target.value)} aria-label="Vendor" style={{ ...inputStyle, width: "auto", maxWidth: "100%" }}>
              <option value="">All vendors</option>
              {used.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          )}
        </div>
      )}

      {trips.length === 0 ? <Box>No vendor trips yet. Click Add vendor trip, choose the event and dates, and enter your rate per person.</Box>
        : shown.length === 0 ? <Box>{filter === "owe" ? "Nothing left to pay." : "No trips here."}</Box> : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 12 }}>
            {shown.map((t) => <TripCard key={t.schedule_id} trip={t} vendor={people[t.vendor_id]} onOpen={(what) => setOpen({ what, id: t.schedule_id })} />)}
          </ul>
        )}

      {open?.what === "set" && <VendorTripDialog trip={current} trips={trips} data={data} vendors={vendors} firstEvent={open.event} onClose={close} onSaved={saved} />}
      {open?.what === "pay" && current && <PaymentsDialog trip={current} vendor={people[current.vendor_id]} onClose={close} onSaved={saved} />}
      {open?.what === "together" && people[open.vendor] && <VendorPayDialog key={open.vendor} vendor={people[open.vendor]} trips={trips.filter((t) => t.vendor_id === open.vendor)} onClose={close} onSaved={saved} onEditVendor={() => onEditVendor(people[open.vendor])} />}
      {open?.what === "coordinator" && current && <CoordinatorDialog trip={current} onClose={close} onSaved={saved} />}
      {open?.what === "send" && current && (
        <SendTripDialog vendor={people[current.vendor_id]} scheduleId={current.schedule_id} vendorTrips={trips.filter((t) => t.vendor_id === current.vendor_id)}
          departures={data.departures.some((d) => d.schedule_id === current.schedule_id) ? data.departures : [current, ...data.departures]} onClose={close} />
      )}
      <style>{"@media(max-width:560px){.vt-totals{grid-template-columns:1fr 1fr!important}.vt-totals>:first-child{grid-column:1/-1}.vt-numbers{grid-template-columns:1fr 1fr!important}}"}</style>
    </>
  );
}

function TripCard({ trip: t, vendor, onOpen }) {
  const keep = t.sales - t.to_pay;
  const numbers = [
    ["Booked", plural(t.people, "person", "people"), plural(t.bookings, "booking")],
    ["Our rate", money(t.rate), "per person"],
    ["To pay vendor", money(t.to_pay), `${t.people} × ${money(t.rate)}`],
    ["Paid", money(t.paid), t.payments.length ? plural(t.payments.length, "payment") : "nothing yet"],
    t.left < 0 ? ["Paid ahead", money(-t.left), "more than booked so far"] : ["Left to pay", money(t.left), t.left === 0 && t.to_pay > 0 ? "all paid" : ""],
  ];
  return (
    <li style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: 16, minWidth: 0 }}>
      <div style={{ display: "flex", gap: 10, justifyContent: "space-between", alignItems: "start" }}>
        <div style={{ minWidth: 0 }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: C.navy, overflowWrap: "anywhere" }}>{t.event_title}</h2>
          <p style={{ margin: "3px 0 0", fontSize: 13, color: C.muted, overflowWrap: "anywhere" }}>
            {t.start_datetime ? tripDates(t) : "Date deleted"} · run by <strong style={{ color: C.ink }}>{vendor?.name || "a removed vendor"}</strong>
          </p>
          {t.date_removed && <p style={{ margin: "3px 0 0", fontSize: 13, color: C.red }}>This date is cancelled or deleted.</p>}
        </div>
        {!t.date_removed && <button type="button" onClick={() => onOpen("set")} style={{ ...btn(), flexShrink: 0, padding: "9px 12px" }}><Pencil size={14} /> Change rate</button>}
      </div>

      <dl className="vt-numbers" style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: "14px 12px", margin: "14px 0", padding: "14px 0", borderTop: `1px solid ${C.border}`, borderBottom: `1px solid ${C.border}` }}>
        {numbers.map(([label, value, hint]) => (
          <div key={label}>
            <dt style={{ fontSize: 12, color: C.muted }}>{label}</dt>
            <dd style={{ margin: "2px 0 0", fontSize: 17, fontWeight: 700, color: label === "Left to pay" && t.left > 0 ? "var(--bk-amber)" : C.ink }}>{value}</dd>
            <dd style={{ margin: 0, fontSize: 12, color: C.muted }}>{hint}</dd>
          </div>
        ))}
      </dl>

      <div style={{ display: "grid", gap: 6, fontSize: 13, lineHeight: 1.5 }}>
        {t.people > 0 && (
          <p style={{ margin: 0 }}>
            Customers pay {money(t.sales)}. {keep >= 0 ? <>You keep <strong>{money(keep)}</strong> before other costs.</> : <strong style={{ color: C.red }}>You lose {money(-keep)} on this trip.</strong>}
            {t.customers_owe > 0 && <span style={{ color: C.muted }}> {money(t.customers_owe)} is still to come from customers.</span>}
          </p>
        )}
        <p style={{ margin: 0, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <UserRound size={14} aria-hidden="true" />
          {t.coordinator_name ? <>Coordinator: <strong>{t.coordinator_name}</strong>{t.coordinator_phone && <a href={`tel:${t.coordinator_phone}`} style={{ color: "var(--bk-blue)", display: "inline-flex", gap: 4, alignItems: "center" }}><Phone size={12} aria-hidden="true" />{t.coordinator_phone}</a>}</>
            : <span style={{ color: "var(--bk-amber)" }}>No coordinator saved yet. Ask the vendor for one.</span>}
        </p>
        {t.note && <p style={{ margin: 0, color: C.muted, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{t.note}</p>}
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
        {vendor && !t.date_removed && <button type="button" onClick={() => onOpen("send")} style={{ ...btn("primary"), padding: "10px 12px" }}><MessageCircle size={14} /> Message vendor</button>}
        <button type="button" onClick={() => onOpen("pay")} style={{ ...btn(), padding: "10px 12px" }}><IndianRupee size={14} /> Payments</button>
        {!t.date_removed && <button type="button" onClick={() => onOpen("coordinator")} style={{ ...btn(), padding: "10px 12px" }}><UserRound size={14} /> {t.coordinator_name ? "Change coordinator" : "Add coordinator"}</button>}
      </div>
    </li>
  );
}

function Box({ children }) {
  return <div style={{ padding: "44px 20px", textAlign: "center", background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, color: C.muted, fontSize: 14 }}>{children}</div>;
}
