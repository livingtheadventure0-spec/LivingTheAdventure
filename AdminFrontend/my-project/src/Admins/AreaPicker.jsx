import { Check, Minus } from "lucide-react";
import { AREAS, areaForPath, pageKey } from "../access";
import { NAV_GROUPS } from "../components/Navbar/menu";

const LINKS = NAV_GROUPS.flatMap((group) => group.links);
const pagesOf = (area) => LINKS.filter((link) => areaForPath(link.to) === area);

// Ready-made choices for the usual jobs.
const JOBS = [
  { label: "Bookings team", areas: ["bookings", "customers", "mailbox"] },
  { label: "Website team", areas: ["events", "heroes"] },
  { label: "Everything", areas: AREAS.map((a) => a.key) },
];
const same = (a, b) => [...a].sort().join() === [...b].sort().join();

function Box({ state }) {
  return (
    <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${state === "off" ? "border-[#E3E8F0] bg-white" : "border-[#0F3D91] bg-[#0F3D91] text-white"}`}>
      {state === "on" && <Check size={13} strokeWidth={3} aria-hidden="true" />}
      {state === "some" && <Minus size={13} strokeWidth={3} aria-hidden="true" />}
    </span>
  );
}

/**
 * What an admin can use: tick an area for all its pages (also ones added later),
 * or pick single pages under it. `value` is the list of permission keys.
 */
export default function AreaPicker({ value, onChange }) {
  const setPages = (area, pages) => {
    const rest = value.filter((key) => key !== area && !key.startsWith(`${area}:`));
    if (pages.length && pages.length === pagesOf(area).length) onChange([...rest, area]);
    else onChange([...rest, ...pages.map((page) => pageKey(area, page))]);
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Usual jobs">
        {JOBS.map((job) => {
          const on = same(job.areas, value);
          return (
            <button key={job.label} type="button" aria-pressed={on} onClick={() => onChange(on ? [] : job.areas)}
              className={`h-10 rounded-xl px-3.5 text-sm font-medium ${on ? "bg-[#0F3D91] text-white" : "border border-[#E3E8F0] bg-white text-[#334155] hover:bg-[#F8FAFD]"}`}>{job.label}</button>
          );
        })}
      </div>
      <ul className="divide-y divide-[#EBEFF5] rounded-xl border border-[#E3E8F0]">
        {AREAS.map((area) => {
          const pages = pagesOf(area.key);
          const whole = value.includes(area.key);
          const picked = whole ? pages.map((p) => p.to) : pages.map((p) => p.to).filter((to) => value.includes(pageKey(area.key, to)));
          const state = whole ? "on" : picked.length ? "some" : "off";
          return (
            <li key={area.key} className="p-3.5">
              <button type="button" role="checkbox" aria-checked={whole ? true : picked.length ? "mixed" : false} aria-label={area.label}
                onClick={() => onChange(whole ? value.filter((k) => k !== area.key) : [...value.filter((k) => !k.startsWith(`${area.key}:`)), area.key])}
                className="flex w-full items-start gap-3 text-left">
                <Box state={state} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-[#0F172A]">{area.label}{state === "some" && <span className="font-normal text-[#5B6475]"> · {picked.length} of {pages.length} pages</span>}</span>
                  <span className="block text-xs text-[#5B6475]">{area.hint}</span>
                </span>
              </button>
              {pages.length > 1 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5 sm:pl-8">
                  {pages.map(({ to, label }) => {
                    const on = picked.includes(to);
                    return (
                      <button key={to} type="button" aria-pressed={on} onClick={() => setPages(area.key, on ? picked.filter((p) => p !== to) : [...picked, to])}
                        className={`inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium ${on ? "bg-[#EAF0FB] text-[#0F3D91]" : "border border-[#E3E8F0] bg-white text-[#5B6475] hover:bg-[#F8FAFD]"}`}>
                        {on && <Check size={12} strokeWidth={3} aria-hidden="true" />}{label}
                      </button>
                    );
                  })}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
