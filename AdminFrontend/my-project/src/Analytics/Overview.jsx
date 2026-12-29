import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, CalendarHeart, Clock, Trophy } from "lucide-react";
import Columns from "../Dashboard/Columns";
import { plural, rupees, shortRupees } from "../Dashboard/numbers";
import { MEASURES, standsOut } from "./summary";

const LOOK = { bar: "var(--bk-chart)", soft: "var(--bk-muted)", line: "var(--bk-border)", empty: "var(--bk-track)", before: "var(--bk-muted)" };
const whole = (n) => Math.round(n).toLocaleString("en-IN");
const shortWhole = (n) => (Number.isInteger(n) ? n.toLocaleString("en-IN") : "");

function Change({ now, before }) {
    if (!before) return <span className="text-xs text-[#5B6475]">{before === 0 && now ? "None before" : ""}&nbsp;</span>;
    const percent = Math.round(((now - before) / before) * 100);
    const Icon = percent >= 0 ? ArrowUpRight : ArrowDownRight;
    return (
        <span className={`inline-flex items-center gap-0.5 text-xs font-medium ${percent >= 0 ? "text-[#15803D]" : "text-[#B42318]"}`}>
            <Icon size={14} aria-hidden="true" />{Math.abs(percent)}% {percent >= 0 ? "up" : "down"}
        </span>
    );
}

/** The four main numbers. Pick one to see it over time. */
export function Overview({ period, stats }) {
    const [key, setKey] = useState("money");
    const measure = MEASURES.find((m) => m.key === key);
    const format = measure.money ? rupees : whole;
    return (
        <section aria-label="Overview" className="overflow-hidden rounded-2xl border border-[#E3E8F0] bg-white">
            <div role="group" aria-label="Show in the chart" className="grid grid-cols-2 gap-px bg-[#E3E8F0] lg:grid-cols-4">
                {MEASURES.map((m) => {
                    const on = m.key === key;
                    return (
                        <button key={m.key} type="button" aria-pressed={on} onClick={() => setKey(m.key)} className="relative bg-white px-4 py-4 text-left hover:bg-[#F8FAFD] sm:px-5">
                            {on && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[3px] bg-[var(--bk-chart)]" />}
                            <span className={`block text-sm ${on ? "font-semibold text-[#0F172A]" : "text-[#5B6475]"}`}>{m.label}</span>
                            <span className="mt-1 block text-2xl font-semibold tracking-tight text-[#0F172A] sm:text-[28px]">{m.money ? rupees(stats.now[m.key]) : whole(stats.now[m.key])}</span>
                            {stats.before && <span className="mt-1 block"><Change now={stats.now[m.key]} before={stats.before[m.key]} /></span>}
                        </button>
                    );
                })}
            </div>
            <div className="p-4 sm:p-5">
                {stats.before && (
                    <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#5B6475]">
                        <li className="flex items-center gap-2"><span aria-hidden="true" className="h-3 w-3 rounded-sm bg-[var(--bk-chart)]" />This time</li>
                        <li className="flex items-center gap-2"><span aria-hidden="true" className="h-0.5 w-4 rounded-full bg-[var(--bk-muted)]" />{period.before[0].toUpperCase() + period.before.slice(1)}</li>
                    </ul>
                )}
                <div className="flex h-72 flex-col">
                    <Columns key={`${period.key}-${key}`} title={measure.label} look={LOOK} format={format} short={measure.money ? shortRupees : shortWhole}
                        data={stats.columns.map((c) => ({ ...c, value: c[key], before: c.before ? c.before[key] : undefined, note: key === "bookings" ? "" : plural(c.bookings, "booking") }))} />
                </div>
            </div>
        </section>
    );
}

const ICONS = { trip: Trophy, time: Clock, early: CalendarHeart };

export function StandsOut({ stats }) {
    const list = standsOut(stats);
    if (!list.length) return null;
    return (
        <section aria-label="What stands out" className="rounded-2xl border border-[#E3E8F0] bg-white p-5">
            <h2 className="mb-4 text-base font-semibold text-[#0F172A]">What stands out</h2>
            <ul className="grid gap-5 md:auto-cols-fr md:grid-flow-col">
                {list.map((item) => {
                    const Icon = ICONS[item.key];
                    return (
                        <li key={item.key} className="flex gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EAF0FB] text-[#0F3D91]"><Icon size={17} aria-hidden="true" /></span>
                            <p className="text-sm leading-relaxed text-[#5B6475]"><b className="block font-semibold text-[#0F172A]">{item.title}</b>{item.text}</p>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}
