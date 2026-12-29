import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import Columns from "./Columns";
import { PERIODS, plural, rupees, shortRupees } from "./numbers";

// The one dark panel of the page: the same navy in the light and the dark theme.
const PANEL = "#0B2150";
const SOFT = "#B7C6E6";
const LINE = "rgba(255,255,255,0.12)";
const LOOK = { bar: "#5B8CF5", soft: SOFT, line: LINE, empty: "rgba(255,255,255,0.05)" };

function Change({ now, before, words }) {
    const more = now - before;
    if (!before && !now) return null;
    if (!before) return <p className="mt-1 text-sm" style={{ color: SOFT }}>Nothing came in during {words}</p>;
    const Icon = more >= 0 ? ArrowUpRight : ArrowDownRight;
    return (
        <p className="mt-1 flex items-center gap-1.5 text-sm" style={{ color: SOFT }}>
            <Icon size={17} aria-hidden="true" className="shrink-0" style={{ color: more >= 0 ? "#6EE7A0" : "#FFB4A8" }} />
            {more === 0 ? `The same as ${words}` : `${rupees(Math.abs(more))} ${more > 0 ? "more" : "less"} than ${words}`}
        </p>
    );
}

export default function MoneyPanel({ period, onPeriod, sums }) {
    const { now, before, columns } = sums;
    const facts = [
        { label: "Paid bookings", value: now.bookings.toLocaleString("en-IN"), was: before.bookings.toLocaleString("en-IN") },
        { label: "Travellers", value: now.people.toLocaleString("en-IN"), was: before.people.toLocaleString("en-IN") },
        { label: "Average booking", value: now.bookings ? rupees(now.money / now.bookings) : "–", was: before.bookings ? rupees(before.money / before.bookings) : null },
        { label: "New customers", value: now.customers.toLocaleString("en-IN"), was: before.customers.toLocaleString("en-IN") },
    ];
    return (
        <section aria-label="Money received" className="flex flex-col rounded-2xl p-5 sm:p-6" style={{ background: PANEL, color: "#fff" }}>
            <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
                <div>
                    <h2 className="text-sm font-medium" style={{ color: SOFT }}>Money received</h2>
                    <p className="mt-1 text-[40px] font-semibold leading-none tracking-tight sm:text-5xl">{rupees(now.money)}</p>
                    <div className="mt-2"><Change now={now.money} before={before.money} words={period.before} /></div>
                </div>
                <div role="group" aria-label="Time" className="grid w-full grid-cols-4 rounded-xl p-1 sm:w-auto" style={{ background: "rgba(255,255,255,0.1)" }}>
                    {PERIODS.map((p) => (
                        <button key={p.key} type="button" aria-pressed={p.key === period.key} onClick={() => onPeriod(p)} className="whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-medium sm:px-3"
                            style={p.key === period.key ? { background: "#fff", color: PANEL } : { color: "#fff" }}>{p.label}</button>
                    ))}
                </div>
            </div>
            <div className="mt-6 flex flex-1 flex-col"><Columns key={period.key} title="Money received" look={LOOK} format={rupees} short={shortRupees} data={columns.map((c) => ({ ...c, value: c.money, note: plural(c.bookings, "booking") }))} /></div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-5 pt-6 sm:grid-cols-4">
                {facts.map((fact) => (
                    <div key={fact.label} className="pt-3" style={{ borderTop: `1px solid ${LINE}` }}>
                        <dt className="text-xs" style={{ color: SOFT }}>{fact.label}</dt>
                        <dd className="mt-1 text-xl font-semibold tracking-tight">{fact.value}</dd>
                        <dd className="mt-0.5 text-xs" style={{ color: SOFT }}>{fact.was === null ? "None before" : `${fact.was} before`}</dd>
                    </div>
                ))}
            </dl>
        </section>
    );
}
