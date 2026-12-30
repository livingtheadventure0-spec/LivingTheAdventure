import { useEffect, useRef } from "react";
import { RefreshCw, Search, X } from "lucide-react";
import Navbar from "./Navbar/NavBar";

/** The parts every admin page is built from, so they all look and behave the same (as on the Dashboard). */

const BUTTON = "inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50";
const KINDS = {
  plain: "border border-[#E3E8F0] bg-white text-[#334155] hover:bg-[#F8FAFD]",
  primary: "bg-[#0F3D91] text-white hover:bg-[#1E4FB4]",
  whatsapp: "bg-[#15803D] text-white hover:opacity-90",
};

/** A button, or a link that looks like one when it gets `href`. With only an icon it is a square and needs an aria-label. */
export function Button({ kind = "plain", icon: Icon, spin, href, className = "", children, ...rest }) {
  const Tag = href ? "a" : "button";
  return (
    <Tag {...(href ? { href } : { type: "button" })} className={`${BUTTON} ${children ? "px-3.5" : "w-10"} ${KINDS[kind]} ${className}`} {...rest}>
      {Icon && <Icon size={16} aria-hidden="true" className={`shrink-0 ${spin ? "animate-spin" : ""}`} />}{children}
    </Tag>
  );
}

/** The menu, the title with one line about the page, the buttons on the right, then the page itself. Narrow pages start at the same left edge as wide ones. */
export function Page({ title, text, back, actions, onRefresh, loading, narrow, children }) {
  const refresh = (className) => onRefresh && <Button icon={RefreshCw} spin={loading} onClick={onRefresh} disabled={loading} aria-label="Refresh" title="Refresh" className={className} />;
  return (
    <div className="min-h-screen bg-[#F3F6FB] text-[#0F172A]">
      <Navbar />
      <main className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 sm:pt-8">
        <div className={narrow ? "max-w-5xl" : ""}>
        {back}
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div className="w-full min-w-0 sm:w-auto sm:max-w-2xl sm:flex-1">
            <div className="flex items-start justify-between gap-3">
              <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A] sm:text-3xl">{title}</h1>
              {refresh("sm:hidden")}
            </div>
            {text && <p className="mt-1 text-pretty text-sm leading-relaxed text-[#5B6475]">{text}</p>}
          </div>
          <div className={`w-full flex-wrap gap-2 sm:flex sm:w-auto ${actions ? "flex" : "hidden"}`}>
            {actions}
            {refresh("hidden sm:inline-flex")}
          </div>
        </header>
        {children}
        </div>
      </main>
    </div>
  );
}

/** What went wrong, in red. */
export function Problem({ children }) {
  return children ? <p role="alert" className="mb-5 rounded-xl border border-[#F5C2BD] bg-[#FDECEA] px-4 py-3 text-sm text-[#B42318]">{children}</p> : null;
}

/** The page's main numbers in one row: [{ label, value, note, tone }]. */
export function Figures({ items, loading, className = "mb-5" }) {
  const three = items.length === 3;
  const columns = { 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-2 lg:grid-cols-4" }[items.length];
  return (
    <dl className={`grid gap-px overflow-hidden rounded-2xl border border-[#E3E8F0] bg-[#E3E8F0] ${columns} ${className}`}>
      {items.map(({ label, value, note, tone = "text-[#0F172A]" }) => (
        <div key={label} className={`flex min-w-0 flex-col bg-white py-4 sm:justify-start sm:px-5 ${three ? "justify-between px-3" : "px-4"}`}>
          <dt className="text-sm text-[#5B6475]">{label}</dt>
          <dd className={`mt-1 font-semibold tabular-nums tracking-tight sm:text-2xl ${three ? "text-lg" : "text-xl"} ${tone}`}>{loading ? <span className="block h-7 w-20 animate-pulse rounded-lg bg-[#EEF2F6]" /> : value}</dd>
          {note && !loading && <dd className="mt-0.5 text-xs text-[#5B6475]">{note}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** Choices next to each other, each with its count: [{ id, label, count }]. */
export function Tabs({ items, value, onChange, label = "Show", className = "" }) {
  const row = useRef(null);
  // On a phone the row slides sideways, so bring the chosen one into view.
  useEffect(() => {
    const box = row.current, on = box?.querySelector('[aria-pressed="true"]');
    if (!on || box.scrollWidth <= box.clientWidth) return;
    const from = on.offsetLeft - box.offsetLeft, to = from + on.offsetWidth;
    if (from < box.scrollLeft || to > box.scrollLeft + box.clientWidth - 28) box.scrollLeft = from - 40;
  }, [value]);
  return (
    <div className={`min-w-0 max-w-full ${className}`}>
    <div ref={row} role="group" aria-label={label} className="chip-row">
      {items.map((item) => {
        const on = item.id === value;
        return (
          <button key={item.id} type="button" aria-pressed={on} onClick={() => onChange(item.id)}
            className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-sm font-medium ${on ? "bg-[#0F3D91] text-white" : "border border-[#E3E8F0] bg-white text-[#334155] hover:bg-[#F8FAFD]"}`}>
            {item.label}{item.count != null && <span className={`tabular-nums ${on ? "opacity-80" : "text-[#5B6475]"}`}>{item.count}</span>}
          </button>
        );
      })}
    </div>
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder, label = "Search", className = "" }) {
  return (
    <div className={`relative ${className}`}>
      <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5B6475]" />
      <input type="text" inputMode="search" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className="h-11 w-full rounded-xl border border-[#E3E8F0] bg-white pl-10 pr-11 text-base text-[#0F172A] outline-none placeholder:text-[#5B6475] focus:border-[#1E4FB4] sm:text-sm" />
      {value && <button type="button" aria-label="Clear search" onClick={() => onChange("")} className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[#5B6475] hover:text-[#0F172A]"><X size={16} aria-hidden="true" /></button>}
    </div>
  );
}

const TONES = {
  green: "bg-[#E9F6EF] text-[#15803D]", amber: "bg-[#FEF4E6] text-[#B45309]", red: "bg-[#FDECEA] text-[#B42318]",
  blue: "bg-[#EAF0FB] text-[#1E4FB4]", grey: "bg-[#EEF2F6] text-[#5B6475]",
};
export function Tag({ tone = "grey", children }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${TONES[tone]}`}>{children}</span>;
}

/** On / off. */
export function Switch({ on, ...rest }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={`relative h-7 w-12 shrink-0 before:absolute before:-inset-2 before:content-[''] rounded-full disabled:opacity-60 ${on ? "bg-[#0F3D91]" : "bg-[#94A3B8]"}`} {...rest}>
      <span className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-white transition-transform ${on ? "translate-x-5" : ""}`} style={{ background: "#fff" }} />
    </button>
  );
}

/** Grey lines while a list loads for the first time. */
export function Loading({ rows = 4 }) {
  return <div role="status" aria-label="Loading" className="space-y-3">{Array.from({ length: rows }, (_, i) => <div key={i} className="h-20 animate-pulse rounded-2xl border border-[#E3E8F0] bg-white" />)}</div>;
}

export function Nothing({ title, children, action }) {
  return (
    <div className="rounded-2xl border border-[#E3E8F0] bg-white px-5 py-12 text-center">
      <p className="font-medium text-[#0F172A]">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-md text-pretty text-sm leading-relaxed text-[#5B6475]">{children}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}
