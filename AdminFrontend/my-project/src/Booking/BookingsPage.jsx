import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, Download, CalendarDays, ExternalLink, MapPin, Users, CreditCard, ChevronDown } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import API from "../api";
import Navbar from "../components/Navbar/NavBar";
import BookingFilterBar from "./BookingFilterBar";
import { applyFilters, groupAndSort, isFiltering, isPaid, momentForSheet, momentText, NO_FILTERS, tripTimeForSheet } from "./bookingFilters";
import { Dialog } from "../components/AdminDialog";
import { AddOfflineBookingButton, BookingActionBar } from "./BookingActions";

// Colours come from CSS variables so the page follows light / dark mode (see index.css).
const C = {
  cream: "var(--bk-cream)", card: "var(--bk-card)", navy: "var(--bk-navy)", ink: "var(--bk-ink)",
  gold: "var(--bk-blue)", border: "var(--bk-border)", muted: "var(--bk-muted)", green: "var(--bk-green)",
  greenBg: "var(--bk-green-bg)", amber: "var(--bk-amber)", amberBg: "var(--bk-amber-bg)",
  red: "var(--bk-red)", redBg: "var(--bk-red-bg)", blue: "var(--bk-blue)", blueBg: "var(--bk-blue-bg)",
  soft: "var(--bk-soft)", track: "var(--bk-track)", redBorder: "var(--bk-red-border)",
};

function money(value, currency = "INR") {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: currency || "INR", maximumFractionDigits: 2 }).format(Number(value || 0));
}
function dateTime(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
function dateOnly(value) {
  if (!value) return "Date not set";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" });
}
function statusTone(status, payment = false) {
  const value = String(status || "").toUpperCase();
  if (value === "SUCCESS" || value === "CONFIRMED" || value === "COMPLETED") return { color: C.green, background: C.greenBg };
  if (value === "PENDING") return { color: C.amber, background: C.amberBg };
  if (value === "FAILED" || value === "CANCELLED") return { color: C.red, background: C.redBg };
  if (value === "REFUNDED" || value === "PARTIALLY_REFUNDED") return { color: C.blue, background: C.blueBg };
  return { color: C.muted, background: C.track };
}
function StatusPill({ value }) {
  const tone = statusTone(value);
  return <span style={{ display: "inline-flex", borderRadius: 999, padding: "5px 10px", fontSize: 11, fontWeight: 700, letterSpacing: .35, color: tone.color, background: tone.background, whiteSpace: "nowrap" }}>{value || "UNKNOWN"}</span>;
}
function Detail({ label, value, mono = false }) {
  return <div style={{ minWidth: 0 }}><div style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: .8, color: C.muted, marginBottom: 5 }}>{label}</div><div title={value == null ? "" : String(value)} style={{ fontSize: 12, color: C.ink, overflowWrap: "anywhere", fontFamily: mono ? "ui-monospace, SFMono-Regular, monospace" : "inherit" }}>{value || "—"}</div></div>;
}

// Everything about one booking: under its row in the list, and in the pop-up.
function BookingDetails({ booking: b, onChanged }) {
  return <>
    <div style={{padding:"0 20px 14px",fontSize:11,color:C.muted}}>Booked {momentText(b.created_at)}</div>
    <div className="booking-card-grid" style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:"17px 22px",padding:"0 20px 20px"}}>
      <Detail label="Phone number" value={b.user_phone}/>
      <Detail label="Email" value={b.user_email}/>
      <Detail label="Participants" value={b.number_of_people}/>
      <Detail label="Pickup" value={[b.pickup_point,b.pickup_city].filter(Boolean).join(", ")}/>
      <Detail label="Pickup time" value={dateTime(b.pickup_datetime)}/>
      <Detail label="Final amount" value={money(b.final_amount,b.currency)}/>
      <Detail label="Amount paid" value={money(b.amount_paid,b.currency)}/>
      <Detail label="Paid at" value={momentText(b.paid_at)}/>
      {b.payment_plan === "PART" && <Detail label="Part payment" value={b.balance_due > 0 ? `${money(b.balance_due,b.currency)} due by ${b.balance_due_by || "—"}` : `Fully paid${b.balance_method ? ` (balance: ${b.balance_method.toLowerCase().replace("_"," ")})` : ""}`}/>}
      <Detail label="Payment method" value={b.payment_method || (b.razorpay_payment_id ? "Online (Razorpay)" : null)}/>
      <Detail label="Price per person" value={money(b.price_per_person,b.currency)}/>
      <Detail label="Subtotal" value={money(b.subtotal,b.currency)}/>
      {Number(b.discount_amount) > 0 && <Detail label="Discount" value={b.discount_label ? `${b.discount_label} · ${money(b.discount_amount,b.currency)}` : money(b.discount_amount,b.currency)}/>}
      {Number(b.coupon_discount) > 0 && <Detail label="Coupon code" value={`${b.coupon_code} · ${money(b.coupon_discount,b.currency)}`}/>}
      {b.source === "OFFLINE" && <Detail label="Added in admin" value={b.admin_note || "Yes"}/>}
      {b.refunded_amount > 0 && <Detail label="Refunded" value={`${money(b.refunded_amount,b.currency)} · ${momentText(b.refunded_at)}`}/>}
      {b.refund_id && <Detail label="Razorpay refund ID" value={b.refund_id} mono/>}
      {String(b.booking_status).toUpperCase()==="CANCELLED" && b.cancelled_at && <Detail label="Cancelled" value={[momentText(b.cancelled_at), b.cancelled_by && `by ${b.cancelled_by}`, b.cancel_reason].filter(Boolean).join(" · ")}/>}
    </div>
    <details className="booking-tech" style={{padding:"0 20px 14px"}}>
      <summary style={{fontSize:12,fontWeight:700,color:C.gold,display:"inline-flex",alignItems:"center",gap:5}}><ChevronDown size={13}/> Technical details (IDs)</summary>
      <div className="booking-tech-grid" style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:"14px 22px",padding:"14px 0 0"}}>
        <Detail label="Booking ID" value={b.booking_id} mono/>
        <Detail label="User ID" value={b.user_id} mono/>
        <Detail label="Schedule ID" value={b.schedule_id} mono/>
        <Detail label="Razorpay order ID" value={b.razorpay_order_id} mono/>
        <Detail label="Razorpay payment ID" value={b.razorpay_payment_id} mono/>
        {b.discount_type && <Detail label="Discount rule" value={[b.discount_type,b.discount_scope,b.discount_value].filter(v=>v!=null&&v!=="").join(" · ")}/>}
      </div>
    </details>
    <BookingActionBar booking={b} onChanged={onChanged}/>
  </>;
}

// One booking on its own, opened from the notifications bell (?booking=<id>).
function BookingPopup({ booking: b, loading, onClose, onChanged }) {
  return <Dialog title="Booking details" onClose={onClose} wide>
    {!b ? <p style={{margin:0,fontSize:13,color:C.muted}}>{loading ? "Loading booking…" : "This booking couldn't be found. It may have been removed."}</p> : <div className="booking-popup">
      <style>{`.booking-popup .booking-card-grid{grid-template-columns:repeat(auto-fit,minmax(150px,1fr))!important}.booking-popup>div,.booking-popup>details,.booking-popup .booking-card-grid{padding-left:0!important;padding-right:0!important}`}</style>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"start",gap:12,flexWrap:"wrap",paddingBottom:14}}>
        <div style={{minWidth:0}}>
          <div style={{fontSize:20,fontWeight:700,color:C.navy,overflowWrap:"anywhere"}}>{b.user_name || "Customer name unavailable"}</div>
          {b.traveller_name && <div style={{fontSize:13,color:C.ink,marginTop:4,overflowWrap:"anywhere"}}>Participant: {b.traveller_name}, {b.traveller_phone}</div>}
          <div style={{fontSize:13,color:C.ink,marginTop:4}}>{b.event_title || "Untitled event"}</div>
          <div style={{fontSize:12,color:C.muted,marginTop:4}}>Trip date: {dateOnly(b.event_start_datetime)}</div>
        </div>
        <div style={{display:"flex",gap:5,flexWrap:"wrap"}}><StatusPill value={b.booking_status}/><StatusPill value={b.payment_status}/></div>
      </div>
      <BookingDetails booking={b} onChanged={onChanged}/>
    </div>}
  </Dialog>;
}

export default function BookingsPage() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // Opened from the admin search with ?q=...: start with that search.
  const [searchParams, setSearchParams] = useSearchParams();
  const urlQ = searchParams.get("q") || "";
  const [seenQ, setSeenQ] = useState(urlQ);
  const [filters, setFilters] = useState({ ...NO_FILTERS, search: urlQ });
  const [sort, setSort] = useState("next");

  if (seenQ !== urlQ) {
    setSeenQ(urlQ);
    setFilters({ ...NO_FILTERS, search: urlQ });
  }
  const [expandedEvents, setExpandedEvents] = useState(() => new Set());
  const [expandedBookings, setExpandedBookings] = useState(() => new Set());

  // Loads every booking (the server gives at most 100 at a time), so the filters,
  // search and totals cover all of them and not just one page.
  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const getPage = (page) => API.get("/payments/get-all-bookings", { params: { page, limit: 100 } }).then((r) => r.data);
      const first = await getPage(1);
      const pages = Math.ceil((first.total || 0) / 100);
      const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, i) => getPage(i + 2)));
      const byId = new Map([first, ...rest].flatMap((d) => d.bookings || []).map((b) => [b.booking_id, b]));
      setBookings([...byId.values()]);
    } catch (err) {
      setError(err.response?.data?.detail || err.message || "Couldn't load bookings. Please try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadBookings(); }, [loadBookings]);

  // Opened from the notifications bell with ?booking=...: show that booking on its own.
  const popupId = searchParams.get("booking");
  const popupBooking = popupId ? bookings.find((b) => b.booking_id === popupId) : null;
  // The bell can know about a booking made after this page was loaded: look again, once.
  const lookedFor = useRef("");
  useEffect(() => {
    if (!popupId || popupBooking || loading || lookedFor.current === popupId) return;
    lookedFor.current = popupId;
    loadBookings();
  }, [popupId, popupBooking, loading, loadBookings]);
  const closePopup = () => setSearchParams((now) => {
    const next = new URLSearchParams(now);
    next.delete("booking");
    return next;
  }, { replace: true });

  // Customers asking to cancel from their Profile (answered on the Cancel requests page).
  const [waitingCancels, setWaitingCancels] = useState(0);
  useEffect(() => {
    let active = true;
    API.get("/cancel-requests/admin", { params: { status: "PENDING" } })
      .then(({ data }) => { if (active) setWaitingCancels(data?.counts?.PENDING || 0); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const filtered = useMemo(() => applyFilters(bookings, filters), [bookings, filters]);
  const groups = useMemo(() => groupAndSort(filtered, sort), [filtered, sort]);

  // While filtering, the matching bookings are opened so the result is visible at once.
  // expandedEvents holds the events switched from that starting state by hand.
  const filtering = isFiltering(filters);
  const [wasFiltering, setWasFiltering] = useState(filtering);
  if (wasFiltering !== filtering) {
    setWasFiltering(filtering);
    setExpandedEvents(new Set());
  }
  const isOpen = (key) => expandedEvents.has(key) !== filtering;

  const stats = useMemo(() => {
    const paid = filtered.filter(isPaid);
    return {
      bookings: filtered.length,
      paid: paid.length,
      revenue: paid.reduce((sum, b) => sum + Number(b.amount_paid ?? b.final_amount ?? 0), 0),
      discounts: filtered.reduce((sum, b) => sum + Number(b.discount_amount || 0) + Number(b.coupon_discount || 0), 0),
    };
  }, [filtered]);
  const firstLoad = loading && !bookings.length;

  const exportCSV = (rows = filtered, filename = "event-bookings.csv") => {
    if (!rows.length) return;
    const headers = ["Event", "Event date", "Booking ID", "User name", "User ID", "Phone", "Email", "People", "Pickup point", "Pickup city", "Pickup time", "Price per person", "Subtotal", "Discount label", "Discount amount", "Coupon code", "Coupon discount", "Final amount", "Amount paid", "Currency", "Booking status", "Payment status", "Payment method", "Razorpay order ID", "Razorpay payment ID", "Refunded", "Came on trip", "Added in admin", "Cancel reason", "Booked at", "Participant", "Participant phone"];
    const values = rows.map(b => [b.event_title, tripTimeForSheet(b.event_start_datetime), b.booking_id, b.user_name, b.user_id, b.user_phone, b.user_email, b.number_of_people, b.pickup_point, b.pickup_city, tripTimeForSheet(b.pickup_datetime), b.price_per_person, b.subtotal, b.discount_label, b.discount_amount, b.coupon_code, b.coupon_discount, b.final_amount, b.amount_paid, b.currency, b.booking_status, b.payment_status, b.payment_method, b.razorpay_order_id, b.razorpay_payment_id, b.refunded_amount, b.attended == null ? "" : (b.attended ? "Yes" : "No"), b.source === "OFFLINE" ? "Yes" : "", b.cancel_reason, momentForSheet(b.created_at), b.traveller_name, b.traveller_phone]);
    const csv = [headers, ...values].map(row => row.map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a"); a.href = url; a.download = filename; a.click(); URL.revokeObjectURL(url);
  };

  const userSite = "https://livingtheadventure.in";

  return <div style={{ background: C.cream, minHeight: "100vh", fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif", color: C.ink }}><Navbar /><main style={{ padding: "clamp(18px, 3vw, 42px)", maxWidth: 1600, margin: "0 auto" }}>
    <style>{`@import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap'); .booking-link:hover{opacity:.78;text-decoration:underline} @media(max-width:700px){.booking-stats{grid-template-columns:repeat(2,minmax(0,1fr))!important}.booking-card-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:14px 16px!important;padding:0 16px 16px!important}.booking-actions{display:grid!important;grid-template-columns:1fr 1fr;width:100%}.booking-actions>*{justify-content:center}.booking-row{grid-template-columns:minmax(0,1fr) auto!important;gap:8px 12px!important;padding:14px 16px!important}.booking-row-id,.booking-row-chevron{display:none!important}.booking-row-pills{grid-column:1/-1}.booking-row-amount{text-align:right}.booking-event-links{display:grid!important;grid-template-columns:1fr 1fr;width:100%}.booking-event-links>*{justify-content:center}.booking-tech-grid{grid-template-columns:1fr!important}.booking-tech{padding:0 16px 14px!important}.booking-event-title{font-size:19px!important;line-height:1.3}.booking-event-id{display:none}} .booking-event-meta>span{display:inline-flex;align-items:center;gap:5px} .booking-event-meta svg{margin-right:0!important;flex-shrink:0} .booking-tech summary{cursor:pointer;list-style:none} .booking-tech summary::-webkit-details-marker{display:none}`}</style>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "end", gap: 16, flexWrap: "wrap", marginBottom: 26 }}>
      <div><div style={{ fontSize: 11, letterSpacing: 2.5, color: C.gold, fontWeight: 800, marginBottom: 7 }}>BASECAMP · OPERATIONS</div><h1 style={{ fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif", fontSize: "clamp(30px,4vw,42px)", margin: 0, fontWeight: 600 }}>Event bookings</h1><p style={{ color: C.muted, margin: "8px 0 0", fontSize: 13 }}>Bookings grouped by event, with customer, discount and Razorpay details.</p></div>
      <div className="booking-actions" style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
        <Link to="/admin/bookings/unpaid" style={{...buttonStyle("light"),textDecoration:"none"}}>Unpaid follow-up</Link>
        <button onClick={() => loadBookings()} disabled={loading} style={buttonStyle("light")}><RefreshCw size={15}/> {loading ? "Refreshing…" : "Refresh"}</button>
        <AddOfflineBookingButton onSaved={() => loadBookings()} style={buttonStyle("light")} />
        <button onClick={() => exportCSV()} disabled={!filtered.length} style={buttonStyle("dark")}><Download size={15}/> Export CSV</button>
      </div>
    </div>

    {waitingCancels > 0 && <Link to="/admin/cancel-requests" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "12px 16px", marginBottom: 18, background: C.redBg, border: `1px solid ${C.redBorder}`, borderRadius: 10, color: C.red, fontSize: 13, fontWeight: 700, textDecoration: "none" }}><span>{waitingCancels} {waitingCancels === 1 ? "customer is" : "customers are"} asking to cancel</span><span>Answer now →</span></Link>}
    {error && <div style={{ padding: 14, marginBottom: 18, background: C.redBg, border: `1px solid ${C.redBorder}`, borderRadius: 9, color: C.red, fontSize: 13 }}>{error}</div>}

    <div className="booking-stats" style={{ display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 12, marginBottom: 22 }}>
      {[["Bookings", stats.bookings],["Paid bookings", stats.paid],["Paid amount", money(stats.revenue)],["Discounts given", money(stats.discounts)]].map(([label,value])=>[label, firstLoad ? "—" : value]).map(([label,value],i)=><div key={label} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: "18px 20px" }}><div style={{ fontSize: 10, color: C.muted, textTransform: "uppercase", letterSpacing: 1, marginBottom: 9 }}>{label}</div><div style={{ fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif", fontSize: "clamp(20px,2.4vw,29px)", fontWeight: 600, color: i===2?C.gold:C.ink }}>{value}</div></div>)}
    </div>

    <BookingFilterBar bookings={bookings} filters={filters} onChange={setFilters} sort={sort} onSort={setSort} shown={filtered.length} />

    {!filtering && groups.length > 0 && <section style={{background:C.card,border:`1px solid ${C.border}`,borderRadius:12,padding:18,marginBottom:18}}>
      <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap",marginBottom:14}}><div><h2 style={{margin:0,fontSize:16,color:C.navy}}>Collection by event</h2><p style={{margin:"4px 0 0",fontSize:12,color:C.muted}}>Successful payment totals for the first 6 events below.</p></div><span style={{fontSize:12,color:C.muted}}>{groups.length} events</span></div>
      <div style={{display:"grid",gap:12}}>{groups.slice(0,6).map(g=>{const paid=g.bookings.filter(b=>String(b.payment_status).toUpperCase()==="SUCCESS").reduce((n,b)=>n+Number(b.amount_paid??b.final_amount??0),0);const max=Math.max(1,...groups.map(x=>x.bookings.filter(b=>String(b.payment_status).toUpperCase()==="SUCCESS").reduce((n,b)=>n+Number(b.amount_paid??b.final_amount??0),0)));return <div key={g.key} style={{display:"grid",gridTemplateColumns:"minmax(130px,1fr) minmax(100px,3fr) auto",alignItems:"center",gap:12}}><span style={{fontSize:12,color:C.ink,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{g.event.event_title||"Untitled event"}</span><div style={{height:9,background:C.track,borderRadius:99,overflow:"hidden"}}><div style={{height:"100%",width:`${Math.min(100,paid/max*100)}%`,background:C.gold,borderRadius:99}}/></div><strong style={{fontSize:12,whiteSpace:"nowrap"}}>{money(paid)}</strong></div>})}</div>
    </section>}
    {firstLoad ? <div style={{ padding: 45, textAlign: "center", color: C.muted, background: C.card, borderRadius: 12 }}>Loading bookings…</div> : groups.length === 0 ? <div style={{ padding: 50, textAlign: "center", background: C.card, border: `1px solid ${C.border}`, borderRadius: 12 }}><CalendarDays size={28} color={C.muted}/><h3 style={{margin:"12px 0 5px"}}>No bookings found</h3><p style={{margin:"0 0 14px",color:C.muted,fontSize:13}}>{filtering ? "No booking matches these filters." : "New bookings will show here."}</p>{filtering && <button onClick={()=>setFilters(NO_FILTERS)} style={buttonStyle("light")}>Clear filters</button>}</div> : <div style={{display:"grid",gap:16}}>
      {groups.map(group => {
        const event = group.event;
        const isLive = ["in progress","launched now!","live"].includes(String(event.event_state||"").toLowerCase());
        const eventPaid = group.bookings.filter(b=>String(b.payment_status).toUpperCase()==="SUCCESS").reduce((sum,b)=>sum+Number(b.amount_paid??b.final_amount??0),0);
        const eventDiscount = group.bookings.reduce((sum,b)=>sum+Number(b.discount_amount||0)+Number(b.coupon_discount||0),0);
        return <section key={group.key} style={{background:C.card,border:`1px solid ${C.border}`,borderRadius:14,overflow:"hidden",boxShadow:"0 3px 12px rgba(27,36,54,.025)"}}>
          <div style={{padding:"18px 20px",background:C.soft,borderBottom:`1px solid ${C.border}`,display:"flex",justifyContent:"space-between",alignItems:"start",gap:18,flexWrap:"wrap"}}>
            <div style={{minWidth:220,flex:"1 1 300px"}}>
              <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",marginBottom:7}}><span style={{fontSize:10,letterSpacing:1.1,textTransform:"uppercase",color:C.muted,fontWeight:800}}>Event</span>{isLive&&<span style={{fontSize:10,letterSpacing:.5,fontWeight:800,color:C.green,background:C.greenBg,borderRadius:999,padding:"4px 8px"}}>LIVE EVENT</span>}</div>
              <h2 className="booking-event-title" style={{fontFamily:"'Plus Jakarta Sans', system-ui, sans-serif",fontSize:23,fontWeight:600,margin:"0 0 7px",color:C.navy}}>{event.event_title||"Untitled event"}</h2>
              <div className="booking-event-meta" style={{display:"flex",gap:"6px 14px",flexWrap:"wrap",fontSize:12,color:C.muted}}><span><CalendarDays size={13} style={{verticalAlign:-2,marginRight:5}}/> {dateOnly(event.event_start_datetime)}</span>{event.event_location&&<span><MapPin size={13} style={{verticalAlign:-2,marginRight:5}}/> {event.event_location}</span>}<span><Users size={13} style={{verticalAlign:-2,marginRight:5}}/> {group.bookings.length} booking{group.bookings.length===1?"":"s"}</span></div>
            </div>
            <div className="booking-event-links" style={{display:"flex",gap:8,flexWrap:"wrap"}}>
              <button onClick={()=>exportCSV(group.bookings, `${String(event.event_title||"event").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")}-bookings.csv`)} style={linkStyle}><Download size={13}/> Export event CSV</button>
              <button onClick={()=>setExpandedEvents(prev=>{const next=new Set(prev);next.has(group.key)?next.delete(group.key):next.add(group.key);return next})} style={linkStyle}><ChevronDown size={13}/>{isOpen(group.key)?"Hide bookings":"View bookings"}</button>
              <a className="booking-link" href={`${window.location.origin}/admin/events/${event.event_id || event.event_internal_id}`} target="_blank" rel="noreferrer" style={linkStyle}>Go to event admin <ExternalLink size={13}/></a>
              <a className="booking-link" href={`${userSite}/eventDetails/${event.event_id}`} target="_blank" rel="noreferrer" style={linkStyle}>Go to user event <ExternalLink size={13}/></a>
            </div>
          </div>
          <div style={{display:"flex",gap:22,flexWrap:"wrap",padding:"13px 20px",borderBottom:`1px solid ${C.border}`,fontSize:12}}><span style={{color:C.muted}}>Paid amount <strong style={{color:C.green,marginLeft:6}}>{money(eventPaid)}</strong></span><span style={{color:C.muted}}>Discounts <strong style={{color:C.ink,marginLeft:6}}>{money(eventDiscount)}</strong></span><span className="booking-event-id" style={{color:C.muted}}>Event ID <code style={{color:C.ink,marginLeft:6}}>{event.event_id||"—"}</code></span></div>
          {isOpen(group.key) && <div style={{display:"grid",gap:0}}>
            {group.bookings.map((b,index)=><article key={b.booking_id} style={{borderBottom:index===group.bookings.length-1?"none":`1px solid ${C.border}`}}>
              <button
                type="button"
                aria-expanded={expandedBookings.has(b.booking_id)}
                onClick={() => setExpandedBookings(previous => {
                  const next = new Set(previous);
                  if (next.has(b.booking_id)) next.delete(b.booking_id);
                  else next.add(b.booking_id);
                  return next;
                })}
                className="booking-row" style={{display:"grid",gridTemplateColumns:"minmax(170px,1.5fr) minmax(140px,1fr) minmax(160px,1.4fr) auto auto",alignItems:"center",gap:14,width:"100%",padding:"16px 20px",border:0,background:expandedBookings.has(b.booking_id)?C.soft:C.card,textAlign:"left",cursor:"pointer",color:C.ink}}
              >
                <span style={{minWidth:0}}>
                  <span style={{display:"block",fontSize:13,fontWeight:700,color:C.navy,overflowWrap:"anywhere"}}>{b.user_name || "Customer name unavailable"}</span>
                  <span style={{display:"block",fontSize:12,color:C.muted,marginTop:4}}>{b.user_phone || "No phone number"}</span>
                  {b.traveller_name && <span style={{display:"block",fontSize:12,color:C.muted,marginTop:4,overflowWrap:"anywhere"}}>Participant: {b.traveller_name}, {b.traveller_phone}</span>}
                </span>
                <span className="booking-row-id" style={{minWidth:0}}>
                  <span style={{display:"block",fontSize:10,textTransform:"uppercase",letterSpacing:.7,color:C.muted,marginBottom:4}}>Booking ID</span>
                  <code style={{fontSize:11,overflowWrap:"anywhere",color:C.navy}}>{b.booking_id}</code>
                </span>
                <span className="booking-row-amount">
                  <span style={{display:"block",fontSize:10,textTransform:"uppercase",letterSpacing:.7,color:C.muted,marginBottom:4}}>Amount</span>
                  <strong style={{fontSize:13,color:C.ink}}>{money(b.final_amount,b.currency)}</strong>
                  {b.balance_due > 0 && <span style={{display:"block",fontSize:11,fontWeight:700,color:b.balance_overdue?C.red:"var(--bk-amber)",marginTop:3}}>{money(b.balance_due,b.currency)} {b.balance_overdue ? "overdue" : "still to pay"}</span>}
                </span>
                <span className="booking-row-pills" style={{display:"flex",gap:5,flexWrap:"wrap"}}><StatusPill value={b.booking_status}/><StatusPill value={b.payment_status}/>{b.source==="OFFLINE"&&<StatusPill value={b.payment_method||"OFFLINE"}/>}{b.attended===false&&<StatusPill value="NO-SHOW"/>}</span>
                <ChevronDown className="booking-row-chevron" size={16} style={{color:C.muted,transform:expandedBookings.has(b.booking_id)?"rotate(180deg)":"rotate(0deg)",transition:"transform .15s"}}/>
              </button>
              {expandedBookings.has(b.booking_id) && <BookingDetails booking={b} onChanged={loadBookings}/>}
            </article>)}
          </div>}
        </section>;
      })}
    </div>}

    {popupId && <BookingPopup booking={popupBooking} loading={loading} onClose={closePopup} onChanged={loadBookings} />}
    </main></div>;
}

function buttonStyle(kind) {
  return { display:"inline-flex",alignItems:"center",justifyContent:"center",gap:8,border:kind==="dark"?"none":`1px solid ${C.border}`,borderRadius:9,padding:"10px 14px",background:kind==="dark"?"#1E4FB4":C.card,color:kind==="dark"?"#fff":C.ink,fontSize:12,fontWeight:700,cursor:"pointer",opacity:1 };
}
const linkStyle = {display:"inline-flex",alignItems:"center",gap:7,padding:"9px 11px",borderRadius:8,border:`1px solid ${C.border}`,background:C.card,color:C.navy,textDecoration:"none",fontSize:11,fontWeight:700,whiteSpace:"nowrap"};
