import { useState } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { PERIODS, niceTop, plural, rupees, shortRupees } from "./numbers";

// The one dark panel of the page: the same navy in the light and the dark theme.
const PANEL = "#0B2150";
const BAR = "#5B8CF5";
const SOFT = "#B7C6E6";
const LINE = "rgba(255,255,255,0.12)";

/** Money per day, week or month. Point, touch or use the arrow keys to read a column. */
function Columns({ data }) {
    const [picked, setPicked] = useState(null);
    const max = Math.max(...data.map((d) => d.money));
    if (!max) return <p className="flex min-h-48 flex-1 items-center justify-center rounded-xl text-sm" style={{ color: SOFT, background: "rgba(255,255,255,0.05)" }}>No paid bookings in this time yet.</p>;
    const top = niceTop(max);
    const every = Math.ceil(data.length / 6);
    const column = data[picked];
    const pick = (e) => {
        const box = e.currentTarget.getBoundingClientRect();
        setPicked(Math.min(data.length - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * data.length))));
    };
    const key = (e) => {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (!step) return;
        e.preventDefault();
        setPicked((now) => Math.min(data.length - 1, Math.max(0, (now ?? (step > 0 ? -1 : data.length)) + step)));
    };
    return (
        <figure className="flex flex-1 flex-col">
            <div className="relative min-h-48 flex-1">
                {[0, 0.5, 1].map((part) => (
                    <div key={part} className="absolute inset-x-0" style={{ bottom: `${part * 100}%`, borderTop: `1px solid ${LINE}` }}>
                        <span className="absolute left-0 top-0.5 text-[11px] tabular-nums" style={{ color: SOFT }}>{part > 0 && shortRupees(top * part)}</span>
                    </div>
                ))}
                <div tabIndex={0} role="group" aria-label="Money received over time. Use the left and right arrow keys." onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setPicked(null)} onKeyDown={key} onBlur={() => setPicked(null)}
                    className="absolute inset-y-0 left-11 right-0 flex touch-pan-y items-end rounded">
                    {data.map((d, i) => (
                        <span key={d.from} className="flex h-full flex-1 items-end justify-center px-px">
                            <span className="bk-grow w-full max-w-6 rounded-t" style={{ height: d.money ? `max(${(d.money / top) * 100}%, 3px)` : 0, background: BAR, opacity: picked === null || picked === i ? 1 : 0.4 }} />
                        </span>
                    ))}
                    {column && (
                        <span role="status" className="pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-lg px-3 py-2 text-xs shadow-lg"
                            style={{ background: "#fff", color: "#475569", left: `${((picked + 0.5) / data.length) * 100}%`, translate: `${-((picked + 0.5) / data.length) * 100}% 0` }}>
                            <b className="block text-sm font-semibold" style={{ color: "#0F172A" }}>{rupees(column.money)}</b>
                            {column.label}, {plural(column.bookings, "booking")}
                        </span>
                    )}
                </div>
            </div>
            <div aria-hidden="true" className="mt-2 flex pl-11 text-[11px]" style={{ color: SOFT }}>
                {data.map((d, i) => <span key={d.from} className="relative h-4 flex-1">{i % every === 0 && <span className={`absolute whitespace-nowrap ${i ? "left-1/2 -translate-x-1/2" : "left-0"}`}>{d.tick}</span>}</span>)}
            </div>
            <table className="sr-only">
                <caption>Money received</caption>
                <tbody>{data.map((d) => <tr key={d.from}><th scope="row">{d.label}</th><td>{rupees(d.money)}</td><td>{plural(d.bookings, "booking")}</td></tr>)}</tbody>
            </table>
        </figure>
    );
}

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
            <div className="mt-6 flex flex-1 flex-col"><Columns key={period.key} data={columns} /></div>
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
