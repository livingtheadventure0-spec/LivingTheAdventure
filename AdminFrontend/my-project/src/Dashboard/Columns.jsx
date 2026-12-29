import { useState } from "react";
import { niceTop } from "./numbers";

/**
 * Columns over time, for the Dashboard and Analytics. Point, touch or use the arrow keys to read one.
 * data: [{ from, label, tick, value, note, before }]. "before" draws a small line: the same column one period earlier.
 * look: { bar, soft, line, empty, before } colours.
 */
export default function Columns({ title, data, look, format, short = format, emptyText = "No paid bookings in this time yet." }) {
    const [picked, setPicked] = useState(null);
    const max = Math.max(...data.map((d) => d.value));
    if (!max) return <p className="flex min-h-48 flex-1 items-center justify-center rounded-xl px-4 text-center text-sm" style={{ color: look.soft, background: look.empty }}>{emptyText}</p>;
    const top = niceTop(Math.max(max, ...data.map((d) => d.before || 0)));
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
                    <div key={part} className="absolute inset-x-0" style={{ bottom: `${part * 100}%`, borderTop: `1px solid ${look.line}` }}>
                        <span className="absolute left-0 top-0.5 text-[11px] tabular-nums" style={{ color: look.soft }}>{part > 0 && short(top * part)}</span>
                    </div>
                ))}
                <div tabIndex={0} role="group" aria-label={`${title} over time. Use the left and right arrow keys.`} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setPicked(null)} onKeyDown={key} onBlur={() => setPicked(null)}
                    className="absolute inset-y-0 left-11 right-0 flex touch-pan-y items-end rounded">
                    {data.map((d, i) => (
                        <span key={d.from} className="relative flex h-full flex-1 items-end justify-center px-px">
                            <span className="bk-grow w-full max-w-6 rounded-t" style={{ height: d.value ? `max(${(d.value / top) * 100}%, 3px)` : 0, background: look.bar, opacity: picked === null || picked === i ? 1 : 0.4 }} />
                            {d.before > 0 && <span className="absolute inset-x-0 mx-auto h-0.5 w-full max-w-8 rounded-full" style={{ bottom: `${(d.before / top) * 100}%`, background: look.before }} />}
                        </span>
                    ))}
                    {column && (
                        <span role="status" className="pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-lg px-3 py-2 text-xs shadow-lg"
                            style={{ background: "#fff", color: "#475569", left: `${((picked + 0.5) / data.length) * 100}%`, translate: `${-((picked + 0.5) / data.length) * 100}% 0` }}>
                            <b className="block text-sm font-semibold" style={{ color: "#0F172A" }}>{format(column.value)}</b>
                            {column.label}{column.note && `, ${column.note}`}
                            {column.before !== undefined && <span className="block">{format(column.before)} the time before</span>}
                        </span>
                    )}
                </div>
            </div>
            <div aria-hidden="true" className="mt-2 flex pl-11 text-[11px]" style={{ color: look.soft }}>
                {data.map((d, i) => <span key={d.from} className="relative h-4 flex-1">{i % every === 0 && <span className={`absolute whitespace-nowrap ${i ? "left-1/2 -translate-x-1/2" : "left-0"}`}>{d.tick}</span>}</span>)}
            </div>
            <table className="sr-only">
                <caption>{title}</caption>
                <tbody>{data.map((d) => <tr key={d.from}><th scope="row">{d.label}</th><td>{format(d.value)}</td><td>{d.note}</td></tr>)}</tbody>
            </table>
        </figure>
    );
}
