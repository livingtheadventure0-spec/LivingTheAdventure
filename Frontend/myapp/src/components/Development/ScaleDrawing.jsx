import { Heading } from "./parts.jsx";
import { sizeOf } from "./development.js";

const PERSON = 1.7;
const PITCH = 20; // a cricket pitch, in metres (22 yards)

/** A steel tower that stretches to any height without its lines getting thicker. */
function Tower() {
    return (
        <svg viewBox="0 0 40 120" preserveAspectRatio="none" className="h-full w-full" fill="none" stroke="currentColor" aria-hidden="true">
            <path d="M2 120V0H38V120M2 120L38 90L2 60L38 30L2 0M38 120L2 90L38 60L2 30L38 0" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        </svg>
    );
}

/** The attractions' heights and lengths next to each other, drawn to scale from their facts. */
export default function ScaleDrawing({ attractions }) {
    const measure = (labels) => attractions.map((a) => ({ id: a.id, name: a.name, size: sizeOf(a, labels) })).filter((a) => a.size).sort((a, b) => a.size.metres - b.size.metres);
    const tall = measure(/^(height|tower)/i);
    const long = measure(/^length/i);
    if (tall.length < 2 || long.length < 2) return null;
    const highest = tall[tall.length - 1].size.metres;
    const longest = long[long.length - 1].size.metres;

    return (
        <section aria-labelledby="scale-title" className="rounded-3xl bg-amber-300 p-6 text-black sm:p-10 lg:p-14">
            <Heading id="scale-title">How big is it?</Heading>
            <p className="mt-4 max-w-lg text-lg leading-relaxed">Our attractions, drawn to scale. Use it to picture what could stand on your land.</p>

            <div className="mt-12 grid gap-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-20">
                <figure>
                    <figcaption className="text-base font-bold">Height</figcaption>
                    <ul className="mt-4 flex h-80 items-end gap-3 border-b-2 border-black sm:gap-6">
                        <li className="flex h-full w-12 shrink-0 flex-col items-center justify-end">
                            <span className="mb-1.5 text-center text-sm leading-tight">You</span>
                            <svg viewBox="0 0 20 48" style={{ height: `${(PERSON / highest) * 78}%` }} aria-hidden="true"><circle cx="10" cy="6" r="6" /><path d="M3 15h14v16h-3v17H6V31H3z" /></svg>
                        </li>
                        {tall.map((a) => (
                            <li key={a.id} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
                                <span className="mb-2 text-center text-sm leading-tight"><strong className="block font-bebas text-3xl font-normal leading-none tracking-normal!">{a.size.text}</strong>{a.name}</span>
                                <span className="block w-9 sm:w-11" style={{ height: `${(a.size.metres / highest) * 78}%` }}><Tower /></span>
                            </li>
                        ))}
                    </ul>
                </figure>

                <figure>
                    <figcaption className="text-base font-bold">Length</figcaption>
                    <ul className="mt-4 space-y-7">
                        <li>
                            <p className="text-sm">A cricket pitch, {PITCH} m</p>
                            <span className="mt-2 block h-3 bg-black" style={{ width: `${(PITCH / longest) * 100}%` }} />
                        </li>
                        {long.map((a) => (
                            <li key={a.id}>
                                <p className="flex items-baseline gap-2.5 text-sm"><strong className="font-bebas text-3xl font-normal leading-none tracking-normal!">{a.size.text}</strong>{a.name}</p>
                                <svg viewBox="0 0 400 40" preserveAspectRatio="none" className="mt-2 h-10" style={{ width: `${(a.size.metres / longest) * 100}%` }} fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                                    <path d="M1 40V2M399 40V2M1 4Q200 40 399 4" vectorEffect="non-scaling-stroke" />
                                </svg>
                            </li>
                        ))}
                    </ul>
                </figure>
            </div>
        </section>
    );
}
