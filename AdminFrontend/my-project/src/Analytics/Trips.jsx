import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, Star } from "lucide-react";
import { Card, Empty, Meter, Photo } from "../Dashboard/parts";
import { plural, rupees } from "../Dashboard/numbers";

const SORTS = [["money", "Money"], ["people", "Travellers"], ["filled", "Seats filled"], ["rating", "Rating"]];
const FIRST = 8;

/** Every trip that sold in this time, in the order of one number. */
export default function Trips({ trips, unsold, names, canOpen }) {
    const [sort, setSort] = useState("money");
    const [all, setAll] = useState(false);
    const list = [...trips].sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1) || b.money - a.money);
    const most = Math.max(...trips.map((t) => t.money), 1);
    const title = (t) => (canOpen && t.type ? <Link to={`/admin/events/${t.id}`} className="font-medium text-[#0F172A] hover:text-[#1E4FB4] hover:underline">{t.title}</Link> : <span className="font-medium text-[#0F172A]">{t.title}</span>);
    return (
        <Card title="Trips">
            {trips.length > 0 ? (
                <>
                    <div role="group" aria-label="Sort by" className="mb-3 flex flex-wrap gap-1.5">
                        {SORTS.map(([key, label]) => (
                            <button key={key} type="button" aria-pressed={sort === key} onClick={() => setSort(key)}
                                className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${sort === key ? "border-[#1E4FB4] bg-[#EAF0FB] text-[#0F3D91]" : "border-[#E3E8F0] bg-white text-[#334155] hover:border-[#1E4FB4]"}`}>{label}</button>
                        ))}
                    </div>
                    <table className="w-full text-sm">
                        <thead className="text-xs text-[#5B6475]">
                            <tr className="border-b border-[#E3E8F0]">
                                <th scope="col" className="py-2 text-left font-medium">Trip</th>
                                <th scope="col" className="hidden px-3 py-2 text-right font-medium md:table-cell">Bookings</th>
                                <th scope="col" className="hidden px-3 py-2 text-right font-medium md:table-cell">Travellers</th>
                                <th scope="col" className="hidden px-3 py-2 text-left font-medium md:table-cell">Seats filled</th>
                                <th scope="col" className="hidden px-3 py-2 text-left font-medium md:table-cell">Rating</th>
                                <th scope="col" className="py-2 pl-3 text-right font-medium">Money</th>
                            </tr>
                        </thead>
                        <tbody className="tabular-nums">
                            {list.slice(0, all ? undefined : FIRST).map((t) => (
                                <tr key={t.id} className="border-b border-[#E3E8F0] last:border-0">
                                    <td className="py-3">
                                        <div className="flex items-center gap-3">
                                            <Photo src={t.photo} className="h-12 w-10 rounded-lg" />
                                            <div className="min-w-0">
                                                <p className="line-clamp-2">{title(t)}</p>
                                                <p className="text-xs text-[#5B6475]">
                                                    <span className="hidden md:inline">{names[t.type] || t.type}</span>
                                                    <span className="md:hidden">{plural(t.people, "traveller")}{t.filled !== null && `, ${Math.round(t.filled * 100)}% full`}{t.rating !== null && `, rated ${t.rating.toFixed(1)}`}</span>
                                                </p>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="hidden px-3 text-right text-[#334155] md:table-cell">{t.bookings}</td>
                                    <td className="hidden px-3 text-right text-[#334155] md:table-cell">{t.people}</td>
                                    <td className="hidden w-40 px-3 md:table-cell">{t.filled === null ? <span className="text-xs text-[#5B6475]">No dates</span> : <span className="flex items-center gap-2"><span className="flex-1"><Meter part={t.filled} className="bg-[var(--bk-chart)]" /></span><span className="w-9 text-right text-xs text-[#334155]">{Math.round(t.filled * 100)}%</span></span>}</td>
                                    <td className="hidden px-3 md:table-cell">{t.rating === null ? <span className="text-xs text-[#5B6475]">None yet</span> : <span className="flex items-center gap-1 text-[#334155]"><Star size={13} aria-hidden="true" className="fill-current text-[#B45309]" />{t.rating.toFixed(1)} <span className="text-xs text-[#5B6475]">({t.ratings})</span></span>}</td>
                                    <td className="w-28 py-3 pl-3 text-right md:w-40"><span className="font-semibold text-[#0F172A]">{rupees(t.money)}</span><span className="mt-1.5 block"><Meter part={t.money / most} className="bg-[var(--bk-chart)]" /></span></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {trips.length > FIRST && <button type="button" onClick={() => setAll(!all)} className="mt-3 rounded-lg border border-[#E3E8F0] bg-white px-3.5 py-2 text-sm font-medium text-[#334155] hover:bg-[#F8FAFD]">{all ? "Show fewer" : `Show all ${trips.length}`}</button>}
                </>
            ) : <Empty>No paid bookings in this time yet.</Empty>}
            {unsold.length > 0 && (
                <details className="group mt-4 rounded-xl bg-[#F8FAFD] px-4 py-3 text-sm">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium text-[#0F172A] [&::-webkit-details-marker]:hidden">{plural(unsold.length, "live trip")} without a paid booking in this time<ChevronDown size={16} aria-hidden="true" className="shrink-0 text-[#5B6475] transition-transform group-open:rotate-180" /></summary>
                    <ul className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">{unsold.map((t) => <li key={t.id} className="truncate">{title(t)}</li>)}</ul>
                </details>
            )}
        </Card>
    );
}
