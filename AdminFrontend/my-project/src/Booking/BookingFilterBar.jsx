import { useMemo, useState } from "react";
import { ArrowUpDown, CalendarDays, ChevronDown, Mountain, Search, SlidersHorizontal, X } from "lucide-react";
import { applyFilters, eventKey, isFiltering, NO_FILTERS, SORTS, STATUS_TABS, WHEN_OPTIONS } from "./bookingFilters";
import BookedDatePicker from "./BookedDatePicker";

const css = `
.bf{background:var(--bk-card);border:1px solid var(--bk-border);border-radius:16px;padding:16px;margin-bottom:20px;display:grid;gap:12px}
.bf-row{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.bf-field{position:relative;display:flex;align-items:center;flex:1 1 180px;min-width:0}
.bf-search{flex:1 1 100%}
.bf-field>svg{position:absolute;pointer-events:none;color:var(--bk-muted)}
.bf-field>svg:first-child{left:13px}
.bf-field>svg.bf-arrow{right:12px}
.bf-field input,.bf-field select{box-sizing:border-box;width:100%;min-width:0;height:44px;border:1px solid var(--bk-border);border-radius:12px;background:var(--bk-card);color:var(--bk-ink);font:inherit;font-size:14px;padding:0 12px 0 38px;text-overflow:ellipsis}
.bf-field select{appearance:none;-webkit-appearance:none;padding-right:34px;cursor:pointer}
.bf-search input{padding-right:46px}
.bf-search input::-webkit-search-cancel-button{display:none}
.bf-field.is-on select,.bf-field.is-on input{border-color:var(--bk-blue);background:var(--bk-blue-bg);font-weight:600}
.bf :is(input,select,button):focus-visible{outline:2px solid var(--bk-blue);outline-offset:1px}
.bf-x{position:absolute;right:5px;width:36px;height:36px;display:grid;place-items:center;border:0;background:transparent;color:var(--bk-muted);cursor:pointer;border-radius:8px}
.bf-tab{min-height:40px;display:inline-flex;align-items:center;gap:8px;padding:0 14px;border-radius:12px;border:1px solid var(--bk-border);background:var(--bk-card);color:var(--bk-ink);font:inherit;font-size:14px;font-weight:500;cursor:pointer;white-space:nowrap}
.bf-tab:hover{border-color:var(--bk-blue)}
.bf-tab b{font-weight:500;color:var(--bk-muted)}
.bf-tab[aria-pressed=true]{background:var(--bk-primary);border-color:var(--bk-primary);color:#fff}
.bf-tab[aria-pressed=true] b{color:#fff}
.bf-more{display:none;justify-content:center}
@media(max-width:700px){.bf-more{display:flex}.bf-lists:not(.is-open){display:none}}
.bf-foot{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;font-size:13px;color:var(--bk-muted)}
.bf-foot strong{color:var(--bk-ink)}
.bf-clear{min-height:36px;display:inline-flex;align-items:center;gap:6px;border:0;background:transparent;color:var(--bk-blue);font:inherit;font-size:13px;font-weight:700;cursor:pointer}
`;

export default function BookingFilterBar({ bookings, filters, onChange, sort, onSort, shown }) {
  const [more, setMore] = useState(false); // phones: the four lists open with a tap
  const inMore = [filters.eventId, filters.from, filters.when !== "any"].filter(Boolean).length;
  const set = (change) => onChange({ ...filters, ...change });

  const tabs = useMemo(() => {
    const rows = applyFilters(bookings, filters, "status");
    return STATUS_TABS
      .map((tab) => ({ ...tab, count: rows.filter(tab.test).length, exists: bookings.some(tab.test) }))
      .filter((tab) => !tab.optional || tab.exists || tab.id === filters.status);
  }, [bookings, filters]);

  const events = useMemo(() => {
    const names = new Map(bookings.map((b) => [eventKey(b), b.event_title || "Untitled event"]));
    const counts = {};
    for (const b of applyFilters(bookings, filters, "event")) counts[eventKey(b)] = (counts[eventKey(b)] || 0) + 1;
    return [...names]
      .map(([id, title]) => ({ id, title, count: counts[id] || 0 }))
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [bookings, filters]);

  const dateRows = useMemo(() => applyFilters(bookings, filters, "booked"), [bookings, filters]);

  return <section className="bf" aria-label="Find bookings">
    <style>{css}</style>

    <div className="bf-field bf-search">
      <Search size={17} />
      <input type="search" aria-label="Search bookings" value={filters.search} onChange={(e) => set({ search: e.target.value })} placeholder="Search name, phone, event or ID" />
      {filters.search && <button type="button" className="bf-x" aria-label="Clear search" onClick={() => set({ search: "" })}><X size={16} /></button>}
    </div>

    <div className="min-w-0"><div className="chip-row" role="group" aria-label="Payment">
      {tabs.map((tab) => <button key={tab.id} type="button" className="bf-tab" aria-pressed={filters.status === tab.id} onClick={() => set({ status: tab.id })}>{tab.label} <b>{tab.count}</b></button>)}
    </div></div>

    <button type="button" className="bf-tab bf-more" aria-expanded={more} onClick={() => setMore(!more)}><SlidersHorizontal size={15} /> Dates, event and order{inMore ? ` (${inMore} on)` : ""}</button>
    <div className={`bf-row bf-lists${more ? " is-open" : ""}`}>
      <BookedDatePicker rows={dateRows} from={filters.from} to={filters.to} onChange={set} />
      <div className={`bf-field${filters.eventId ? " is-on" : ""}`}>
        <Mountain size={16} />
        <select aria-label="Event" value={filters.eventId} onChange={(e) => set({ eventId: e.target.value })}>
          <option value="">All events</option>
          {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title} ({ev.count})</option>)}
        </select>
        <ChevronDown className="bf-arrow" size={15} />
      </div>
      <div className={`bf-field${filters.when !== "any" ? " is-on" : ""}`}>
        <CalendarDays size={16} />
        <select aria-label="Trip date" value={filters.when} onChange={(e) => set({ when: e.target.value })}>
          {WHEN_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
        <ChevronDown className="bf-arrow" size={15} />
      </div>
      <div className="bf-field">
        <ArrowUpDown size={16} />
        <select aria-label="Sort by" value={sort} onChange={(e) => onSort(e.target.value)}>
          {SORTS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
        <ChevronDown className="bf-arrow" size={15} />
      </div>
    </div>

    <div className="bf-foot" aria-live="polite">
      <span>Showing <strong>{shown}</strong> of <strong>{bookings.length}</strong> bookings</span>
      {isFiltering(filters) && <button type="button" className="bf-clear" onClick={() => onChange(NO_FILTERS)}><X size={15} /> Clear filters</button>}
    </div>
  </section>;
}
