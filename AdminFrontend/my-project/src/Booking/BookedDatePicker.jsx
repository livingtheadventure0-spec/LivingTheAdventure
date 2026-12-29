import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarSearch, ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import { addDays, bookedDay, dayText, todayIST } from "./bookingFilters";

const css = `
.bf-booked{position:relative}
.bf-booked>.bf-open{box-sizing:border-box;width:100%;min-width:0;height:44px;border:1px solid var(--bk-border);border-radius:12px;background:var(--bk-card);color:var(--bk-ink);font:inherit;font-size:14px;text-align:left;padding:0 34px 0 38px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bf-booked.is-on>.bf-open{border-color:var(--bk-blue);background:var(--bk-blue-bg);font-weight:600}
.bf-pop{position:absolute;z-index:30;scroll-margin:12px;top:calc(100% + 6px);left:0;width:max(100%,340px);max-width:calc(100vw - 32px);box-sizing:border-box;padding:14px;border:1px solid var(--bk-border);border-radius:14px;background:var(--bk-card);color:var(--bk-ink);box-shadow:0 18px 44px rgba(15,23,42,.22)}
.bf-quick{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;padding-bottom:12px;margin-bottom:10px;border-bottom:1px solid var(--bk-border)}
.bf-quick .bf-tab{min-height:36px;padding:0 4px;justify-content:center;font-size:12px}
.bf-month{display:flex;align-items:center;justify-content:space-between;font-size:15px;font-weight:700}
.bf-month button{width:40px;height:40px;display:grid;place-items:center;border:0;border-radius:10px;background:transparent;color:var(--bk-ink);cursor:pointer}
.bf-month button:hover{background:var(--bk-blue-bg)}
.bf-days{display:grid;grid-template-columns:repeat(7,1fr);row-gap:2px;text-align:center}
.bf-days span{font-size:12px;color:var(--bk-muted);padding:6px 0}
.bf-day{height:44px;min-width:0;padding:0;border:0;border-radius:10px;background:transparent;color:var(--bk-ink);font:inherit;font-size:14px;line-height:1.15;cursor:pointer}
.bf-day:hover{background:var(--bk-blue-bg)}
.bf-day small{display:block;height:13px;font-size:11px;font-weight:700;color:var(--bk-blue)}
.bf-day:disabled,.bf-month button:disabled{opacity:.4;cursor:default;background:transparent}
.bf-day.is-empty{color:var(--bk-muted)}
.bf-day.is-today{box-shadow:inset 0 0 0 1px var(--bk-blue)}
.bf-day.is-between{background:var(--bk-blue-bg);border-radius:0}
.bf-day.is-end,.bf-day.is-end small{background:var(--bk-primary);color:#fff;font-weight:700}
.bf-help{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:10px;font-size:13px;color:var(--bk-muted)}
.bf-done{flex:none;min-height:40px;padding:0 18px;border:0;border-radius:12px;background:var(--bk-primary);color:#fff;font:inherit;font-size:13px;font-weight:700;cursor:pointer}
@media(max-width:700px){.bf-booked{flex-basis:100%}.bf-pop{width:100%}}
`;

const WEEK = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const STEPS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
const asDate = (day) => new Date(`${day}T00:00`);
const show = (day, options) => asDate(day).toLocaleDateString("en-IN", options);
// The year only when it isn't this one, so a range fits in the button.
const short = (day) => show(day, { day: "numeric", month: "short", ...(day.slice(0, 4) === todayIST().slice(0, 4) ? {} : { year: "numeric" }) });
const addMonths = (month, n) => {
  const [y, m] = month.split("-").map(Number);
  return dayText(new Date(y, m - 1 + n, 1)).slice(0, 7);
};

const quickChoices = (today) => [
  { label: "Any date", from: "", to: "" },
  { label: "Today", from: today, to: "" },
  { label: "Yesterday", from: addDays(today, -1), to: "" },
  { label: "Last 7 days", from: addDays(today, -6), to: today },
  { label: "Last 30 days", from: addDays(today, -29), to: today },
  // On the 1st this is the same as "Today", so no range then.
  { label: "This month", from: `${today.slice(0, 7)}-01`, to: today.endsWith("-01") ? "" : today },
];

// Finds bookings by the day they were made: quick choices plus a calendar for one
// day or a range.
// `rows` are the bookings left by the other filters; they give each day its number.
export default function BookedDatePicker({ rows, from, to, onChange }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState("");
  const box = useRef(null);
  const trigger = useRef(null);
  const focusDay = useRef("");
  const today = todayIST();

  const counts = useMemo(() => {
    const all = {};
    for (const b of rows) {
      const day = bookedDay(b);
      if (day) all[day] = (all[day] || 0) + 1;
    }
    return all;
  }, [rows]);

  const close = () => { setOpen(false); trigger.current?.focus(); };

  useEffect(() => {
    if (!open) return undefined;
    box.current.querySelector(".bf-pop").scrollIntoView({ block: "nearest" });
    const outside = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  // Arrow keys can move into another month, so focus once that month is drawn.
  useEffect(() => {
    if (!focusDay.current) return;
    box.current?.querySelector(`[data-day="${focusDay.current}"]`)?.focus();
    focusDay.current = "";
  }, [month]);

  const toggle = () => {
    if (open) { setOpen(false); return; }
    // Start at the chosen day, else the latest day that has bookings.
    setMonth((to || from || Object.keys(counts).sort().pop() || today).slice(0, 7));
    setOpen(true);
  };

  const pick = (day) => {
    // A later second tap makes a range; anything else starts again from that day.
    if (from && !to && day > from) onChange({ from, to: day });
    else onChange({ from: day, to: "" });
  };

  const onKeyDown = (e) => {
    if (e.key === "Escape" && open) { e.stopPropagation(); close(); return; }
    const day = e.target.dataset?.day;
    if (!day || !STEPS[e.key]) return;
    e.preventDefault();
    const next = addDays(day, STEPS[e.key]);
    if (next > today) return;
    if (next.slice(0, 7) === month) box.current.querySelector(`[data-day="${next}"]`)?.focus();
    else { focusDay.current = next; setMonth(next.slice(0, 7)); }
  };

  const active = Boolean(from);
  const label = !from ? "Any booking date" : to ? `${short(from)} – ${short(to)}` : `Booked ${short(from)}`;

  let days = [];
  let blanks = 0;
  if (open) {
    const [y, m] = month.split("-").map(Number);
    blanks = (new Date(y, m - 1, 1).getDay() + 6) % 7;
    days = Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
  }
  const last = to || from;
  const chosen = from
    ? Object.keys(counts).reduce((n, day) => n + (day >= from && day <= last ? counts[day] : 0), 0)
    : 0;

  return <div ref={box} className={`bf-field bf-booked${active ? " is-on" : ""}`} onKeyDown={onKeyDown}>
    <CalendarSearch size={16} />
    <button ref={trigger} type="button" className="bf-open" aria-label={`Booking date: ${label}`} aria-haspopup="dialog" aria-expanded={open} onClick={toggle}>{label}</button>
    {active
      ? <button type="button" className="bf-x" aria-label="Clear booking date" onClick={() => { onChange({ from: "", to: "" }); close(); }}><X size={16} /></button>
      : <ChevronDown className="bf-arrow" size={15} />}

    {open && <div className="bf-pop" role="dialog" aria-label="Choose booking date">
      <div className="bf-quick">
        {quickChoices(today).map((o) => <button key={o.label} type="button" className="bf-tab" aria-pressed={from === o.from && to === o.to} onClick={() => { onChange({ from: o.from, to: o.to }); close(); }}>{o.label}</button>)}
      </div>
      <div className="bf-month">
        <button type="button" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft size={18} /></button>
        <span aria-live="polite">{show(`${month}-01`, { month: "long", year: "numeric" })}</span>
        <button type="button" aria-label="Next month" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(addMonths(month, 1))}><ChevronRight size={18} /></button>
      </div>
      <div className="bf-days">
        {WEEK.map((d) => <span key={d} aria-hidden="true">{d}</span>)}
        {days.map((day, i) => {
          const n = counts[day] || 0;
          const isEnd = day === from || day === to;
          const between = to && day > from && day < to;
          return <button
            key={day} type="button" data-day={day} disabled={day > today}
            className={`bf-day${n ? "" : " is-empty"}${day === today ? " is-today" : ""}${isEnd ? " is-end" : between ? " is-between" : ""}`}
            style={i === 0 ? { gridColumnStart: blanks + 1 } : undefined}
            aria-pressed={Boolean(isEnd || between)}
            aria-label={`${show(day, { weekday: "long", day: "numeric", month: "long" })}, ${n} booking${n === 1 ? "" : "s"}`}
            onClick={() => pick(day)}
          >{Number(day.slice(8))}<small>{n || ""}</small></button>;
        })}
      </div>
      <div className="bf-help">
        <span>{!from ? "Blue numbers: bookings made that day." : `${chosen} booking${chosen === 1 ? "" : "s"}.${to ? "" : " Tap a later day for a range."}`}</span>
        <button type="button" className="bf-done" onClick={close}>Done</button>
      </div>
    </div>}
    <style>{css}</style>
  </div>;
}
