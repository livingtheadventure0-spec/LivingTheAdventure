import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import API from "../api";
import { Dialog } from "../components/AdminDialog";
import { C, errorText } from "../components/adminUi";
import { fmtDay } from "../Trips/tripText";

const INDIA = "Asia/Kolkata";
const rupees = (n) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const bookedAt = (b) => new Date(/Z|[+-]\d\d:\d\d$/.test(b.booked_at) ? b.booked_at : `${b.booked_at}Z`); // saved as UTC
const dayKey = (d) => d.toLocaleDateString("en-CA", { timeZone: INDIA }); // 2026-12-27

function dayName(key) {
  const today = new Date();
  if (key === dayKey(today)) return "Today";
  if (key === dayKey(new Date(today.getTime() - 86400000))) return "Yesterday";
  return fmtDay(key);
}

/** Cancelled bookings are listed but not counted. */
function totals(list) {
  const kept = list.filter((b) => !b.cancelled);
  const sum = (key) => kept.reduce((t, b) => t + (b[key] || 0), 0);
  return { bookings: kept.length, people: sum("people"), amount: sum("amount"), commission: sum("commission"), due: sum("balance_due") };
}

function groupBy(list, keyOf) {
  const groups = new Map();
  list.forEach((b) => { const k = keyOf(b); groups.set(k, [...(groups.get(k) || []), b]); });
  return [...groups];
}

/** Everything one travel partner booked, event by event and day by day (newest first). */
export default function B2BBookingsDialog({ client, onClose }) {
  const [bookings, setBookings] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    API.get(`/vendors/${client.id}/bookings`)
      .then(({ data }) => { if (!cancelled) setBookings(data.bookings); })
      .catch((err) => { if (!cancelled) setError(errorText(err, "Couldn't load the bookings.")); });
    return () => { cancelled = true; };
  }, [client.id]);

  const events = useMemo(() => groupBy(bookings || [], (b) => b.event_id), [bookings]);
  const all = totals(bookings || []);

  return (
    <Dialog title={`Bookings by ${client.name}`} onClose={onClose} wide>
      {error ? <p role="alert" style={{ fontSize: 13, color: C.red }}>{error}</p>
        : !bookings ? <p style={{ fontSize: 13, color: C.muted }}>Loading bookings…</p>
          : bookings.length === 0 ? (
            <p style={{ fontSize: 13, color: C.muted, lineHeight: 1.6 }}>
              No bookings yet. They show here when {client.name} books on the website signed in with {client.phone}.
            </p>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 16 }}>
              <dl className="b2b-totals" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8, margin: 0 }}>
                {[["Bookings", all.bookings], ["People", all.people], ["Booking value", rupees(all.amount)], ["Commission taken off", rupees(all.commission)]].map(([label, value]) => (
                  <div key={label} style={{ background: "var(--bk-soft)", borderRadius: 10, padding: "10px 12px" }}>
                    <dt style={{ fontSize: 12, color: C.muted }}>{label}</dt>
                    <dd style={{ margin: "2px 0 0", fontSize: 18, fontWeight: 700, color: C.navy }}>{value}</dd>
                  </div>
                ))}
              </dl>
              {all.due > 0 && <p style={{ margin: 0, fontSize: 13, color: "var(--bk-amber)" }}>{rupees(all.due)} of this is still to be paid.</p>}

              {events.map(([eventId, list]) => {
                const t = totals(list);
                const code = list.find((b) => b.code)?.code;
                return (
                  <section key={eventId} style={{ border: `1px solid ${C.border}`, borderRadius: 12, overflow: "hidden" }}>
                    <header style={{ padding: "12px 14px", background: "var(--bk-blue-bg)" }}>
                      <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, overflowWrap: "anywhere" }}>{list[0].event_title}</h3>
                      <p style={{ margin: "3px 0 0", fontSize: 13 }}>
                        {plural(t.bookings, "booking")}, {plural(t.people, "person", "people")}, {rupees(t.amount)}{code ? ` · ${code}` : ""}
                      </p>
                    </header>
                    {groupBy(list, (b) => dayKey(bookedAt(b))).map(([day, ofDay]) => {
                      const d = totals(ofDay);
                      return (
                        <div key={day} style={{ padding: "12px 14px", borderTop: `1px solid ${C.border}` }}>
                          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13, flexWrap: "wrap" }}>
                            <strong>Booked {/^\w+day$/.test(dayName(day)) ? dayName(day).toLowerCase() : `on ${dayName(day)}`}</strong>
                            <span style={{ color: C.muted }}>{plural(d.bookings, "booking")}, {plural(d.people, "person", "people")}</span>
                          </div>
                          <ul style={{ listStyle: "none", margin: "8px 0 0", padding: 0, display: "grid", gap: 10 }}>
                            {ofDay.map((b) => (
                              <li key={b.booking_id} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13 }}>
                                <div style={{ minWidth: 0 }}>
                                  <Link to={`/admin/bookings?q=${b.booking_id.split("-")[0]}`} style={{ color: C.navy, fontWeight: 700 }}>#{b.booking_id.split("-")[0].toUpperCase()}</Link>
                                  {" "}at {bookedAt(b).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: INDIA })}
                                  <div style={{ color: C.muted, marginTop: 2 }}>{plural(b.people, "person", "people")}, trip on {fmtDay(b.start_datetime, { weekday: undefined })}</div>
                                  {b.traveller_name && <div style={{ color: C.muted, marginTop: 2, overflowWrap: "anywhere" }}>For {b.traveller_name}, {b.traveller_phone}</div>}
                                </div>
                                <div style={{ textAlign: "right", flexShrink: 0 }}>
                                  {b.cancelled ? <strong style={{ color: C.red }}>Cancelled</strong> : (
                                    <>
                                      <strong>{rupees(b.amount)}</strong>
                                      {b.commission > 0 && <div style={{ color: C.muted, marginTop: 2 }}>{rupees(b.commission)} commission off</div>}
                                      {!b.code && <div style={{ color: C.muted, marginTop: 2 }}>No coupon used</div>}
                                      {b.balance_due > 0 && <div style={{ color: "var(--bk-amber)", marginTop: 2 }}>{rupees(b.balance_due)} to pay</div>}
                                    </>
                                  )}
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      );
                    })}
                  </section>
                );
              })}
            </div>
          )}
      <style>{"@media(max-width:560px){.b2b-totals{grid-template-columns:1fr 1fr!important}}"}</style>
    </Dialog>
  );
}
