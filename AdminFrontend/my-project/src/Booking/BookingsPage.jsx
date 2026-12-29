import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronDown, ChevronRight, Download, ExternalLink, Pencil } from "lucide-react";
import API from "../api";
import { Button, Figures, Loading, Nothing, Page, Problem, Tabs } from "../components/page";
import useLoad from "../hooks/useLoad";
import { plural, rupees } from "../Dashboard/numbers";
import { AddOfflineBookingButton } from "./BookingActions";
import BookingDetails, { StatusTags } from "./BookingDetails";
import BookingFilterBar from "./BookingFilterBar";
import { applyFilters, groupAndSort, isFiltering, isPaid, momentText, NO_FILTERS, sortBookings, tripDateText } from "./bookingFilters";
import { downloadBookings } from "./bookingSheet";
import { fetchAllBookings } from "./fetchBookings";

/** Every booking: one list (newest first) or grouped by trip date. A tap opens the whole booking. */

const WEBSITE = "https://www.livingtheadventure.in";
const NONE = [];
const STEP = 40;
const VIEWS = [{ id: "list", label: "All bookings" }, { id: "trips", label: "By trip" }];

export default function BookingsPage() {
  const [params, setParams] = useSearchParams();
  const urlQ = params.get("q") || "";
  const { data, loading, error, reload: load } = useLoad(fetchAllBookings, "Couldn't load the bookings. Please try again.");
  const bookings = data || NONE;
  const [waitingCancels, setWaitingCancels] = useState(0);
  const [filters, setFilters] = useState({ ...NO_FILTERS, search: urlQ });
  const [view, setView] = useState("list");
  const [sort, setSort] = useState("newest");
  const [limit, setLimit] = useState(STEP);

  // The admin search opens this page with ?q=...: start again with that search.
  const [seenQ, setSeenQ] = useState(urlQ);
  if (seenQ !== urlQ) {
    setSeenQ(urlQ);
    setFilters({ ...NO_FILTERS, search: urlQ });
  }

  // Customers asking to cancel (answered on the Cancel requests page).
  useEffect(() => {
    let active = true;
    API.get("/cancel-requests/admin", { params: { status: "PENDING" } })
      .then(({ data }) => { if (active) setWaitingCancels(data?.counts?.PENDING || 0); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  // ?booking=<id> opens one booking. The bell can know about one made after this page loaded: look again, once.
  const openId = params.get("booking");
  const openBooking = openId ? bookings.find((b) => b.booking_id === openId) : null;
  const lookedFor = useRef("");
  useEffect(() => {
    if (!openId || openBooking || loading || lookedFor.current === openId) return;
    lookedFor.current = openId;
    load();
  }, [openId, openBooking, loading, load]);
  const show = useCallback((id) => setParams((now) => {
    const next = new URLSearchParams(now);
    if (id) next.set("booking", id); else next.delete("booking");
    return next;
  }, { replace: true }), [setParams]);
  const close = useCallback(() => show(null), [show]);

  const filtering = isFiltering(filters);
  const filtered = useMemo(() => applyFilters(bookings, filters), [bookings, filters]);
  const rows = useMemo(() => sortBookings(filtered, sort), [filtered, sort]);
  const trips = useMemo(() => (view === "trips" ? groupAndSort(filtered, sort) : []), [filtered, sort, view]);
  const paid = filtered.filter(isPaid);
  const sum = (list, value) => list.reduce((total, b) => total + value(b), 0);
  const discounts = sum(paid, (b) => Number(b.discount_amount || 0) + Number(b.coupon_discount || 0));
  const change = (next) => { setFilters(next); setLimit(STEP); };

  return (
    <Page title="Bookings" text="Who booked, for which trip, and what they paid." onRefresh={load} loading={loading}
      actions={<>
        <AddOfflineBookingButton onSaved={load} />
        <Button icon={Download} disabled={!filtered.length} onClick={() => downloadBookings(rows, "bookings")}>Download list</Button>
      </>}>
      <Problem>{error}</Problem>
      {waitingCancels > 0 && (
        <Link to="/admin/cancel-requests" className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-[#F5C2BD] bg-[#FDECEA] px-4 py-3 text-sm font-medium text-[#B42318]">
          <span>{waitingCancels === 1 ? "1 customer is" : `${waitingCancels} customers are`} asking to cancel</span>
          <span className="inline-flex shrink-0 items-center gap-0.5">Answer<ChevronRight size={15} aria-hidden="true" /></span>
        </Link>
      )}
      <Figures loading={!data} items={[
        { label: "Bookings", value: filtered.length.toLocaleString("en-IN"), note: filtering ? "matching your filters" : "since the start" },
        { label: "Paid", value: paid.length.toLocaleString("en-IN"), note: `${plural(sum(paid, (b) => b.number_of_people || 0), "person", "people")} going` },
        { label: "Money received", value: rupees(sum(paid, (b) => Number(b.amount_paid ?? b.final_amount ?? 0))), note: "refunded bookings not counted" },
        { label: "Discounts given", value: rupees(discounts), note: "on paid bookings" },
      ]} />

      <BookingFilterBar bookings={bookings} filters={filters} onChange={change} sort={sort} onSort={setSort} shown={filtered.length} />
      <Tabs className="mb-4" label="View" items={VIEWS} value={view} onChange={(id) => { setView(id); setSort(id === "trips" ? "next" : "newest"); }} />

      {!data ? loading && <Loading rows={6} /> : !filtered.length ? (
        <Nothing title={filtering ? "No booking matches these filters" : "No bookings yet"} action={filtering && <Button onClick={() => change(NO_FILTERS)}>Clear filters</Button>}>
          {filtering ? "" : "New bookings from the website show here by themselves."}
        </Nothing>
      ) : view === "list" ? (
        <>
          <Rows rows={rows.slice(0, limit)} onOpen={show} />
          {rows.length > limit && <div className="mt-4 flex justify-center"><Button onClick={() => setLimit(limit + STEP)}>Show more ({(rows.length - limit).toLocaleString("en-IN")} left)</Button></div>}
        </>
      ) : <div className="space-y-3">{trips.map((trip) => <Trip key={trip.key} trip={trip} startOpen={filtering} onOpen={show} />)}</div>}

      {openId && <BookingDetails booking={openBooking} loading={loading} onClose={close} onChanged={load} />}
    </Page>
  );
}

function Rows({ rows, onOpen, inTrip }) {
  return (
    <ul className={inTrip ? "divide-y divide-[#E3E8F0] border-t border-[#E3E8F0]" : "divide-y divide-[#E3E8F0] overflow-hidden rounded-2xl border border-[#E3E8F0] bg-white"}>
      {rows.map((b) => (
        <li key={b.booking_id}>
          <button type="button" onClick={() => onOpen(b.booking_id)}
            className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-4 py-3.5 text-left hover:bg-[#F8FAFD] sm:px-5 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.5fr)_11rem_7rem_1rem]">
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-[#0F172A]">{b.user_name || "Name not given"}</span>
              <span className="block truncate text-sm text-[#5B6475]">{b.traveller_name ? `For ${b.traveller_name}` : b.user_phone || "No phone number"}</span>
            </span>
            <span className="order-3 col-span-2 min-w-0 md:order-none md:col-span-1">
              {!inTrip && <span className="block truncate text-sm text-[#0F172A]">{b.event_title || "Trip"}</span>}
              <span className="block truncate text-sm text-[#5B6475]">{inTrip ? "" : `${tripDateText(b)} · `}{plural(b.number_of_people || 0, "person", "people")}{inTrip && (b.pickup_point || b.pickup_city) ? ` · from ${b.pickup_point || b.pickup_city}` : ""}</span>
            </span>
            <span className="order-4 col-span-2 md:order-none md:col-span-1"><StatusTags booking={b} /></span>
            <span className="text-right">
              <span className="block text-sm font-semibold tabular-nums text-[#0F172A]">{rupees(b.final_amount)}</span>
              <span className="block whitespace-nowrap text-xs text-[#5B6475]" title={momentText(b.created_at)}>{momentText(b.created_at).split(",")[0]}</span>
            </span>
            <ChevronRight size={16} aria-hidden="true" className="hidden text-[#5B6475] md:block" />
          </button>
        </li>
      ))}
    </ul>
  );
}

const LINK = "inline-flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-[#1E4FB4] hover:bg-[#EAF0FB]";

function Trip({ trip, startOpen, onOpen }) {
  const [open, setOpen] = useState(startOpen);
  const e = trip.event;
  const paid = trip.bookings.filter(isPaid);
  const going = paid.reduce((n, b) => n + (b.number_of_people || 0), 0);
  return (
    <section className="overflow-hidden rounded-2xl border border-[#E3E8F0] bg-white">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-4 px-4 py-4 text-left hover:bg-[#F8FAFD] sm:px-5">
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold text-[#0F172A]">{e.event_title || "Trip"}</span>
          <span className="block text-sm text-[#5B6475]">{tripDateText(e)} · {plural(trip.bookings.length, "booking")} · {plural(going, "person", "people")} going</span>
        </span>
        <span className="shrink-0 text-right"><span className="block text-base font-semibold tabular-nums text-[#0F172A]">{rupees(paid.reduce((n, b) => n + Number(b.amount_paid || 0), 0))}</span><span className="block text-xs text-[#5B6475]">received</span></span>
        <ChevronDown size={18} aria-hidden="true" className={`shrink-0 text-[#5B6475] transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <>
        <div className="flex flex-wrap gap-1 border-t border-[#E3E8F0] px-2 py-1 sm:px-3">
          <button type="button" className={LINK} onClick={() => downloadBookings(trip.bookings, e.event_title)}><Download size={15} aria-hidden="true" />Download list</button>
          {e.event_internal_id && <Link className={LINK} to={`/admin/events/${e.event_id}`}><Pencil size={15} aria-hidden="true" />Event page</Link>}
          {e.event_internal_id && <a className={LINK} href={`${WEBSITE}/eventDetails/${e.event_internal_id}`} target="_blank" rel="noreferrer"><ExternalLink size={15} aria-hidden="true" />See on website</a>}
        </div>
        <Rows rows={trip.bookings} onOpen={onOpen} inTrip />
      </>}
    </section>
  );
}
