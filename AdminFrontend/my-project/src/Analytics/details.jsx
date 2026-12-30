import { useState } from "react";
import { Star } from "lucide-react";
import { Card, Empty, Meter } from "../Dashboard/parts";
import { plural, rupees } from "../Dashboard/numbers";
import { HOURS } from "./summary";

const BAR = "bg-[var(--bk-chart)]";
const percent = (part, whole) => (whole ? `${Math.round((part / whole) * 100)}%` : "0%");

/** Names with a bar each. The bars compare with the longest one. */
export function Bars({ rows, text = (r) => r.value }) {
    const most = Math.max(...rows.map((r) => r.value), 1);
    return (
        <ul className="space-y-3">
            {rows.map((r) => (
                <li key={r.label}>
                    <p className="mb-1.5 flex justify-between gap-3 text-sm"><span className="truncate text-[#0F172A]">{r.label}</span><span className="shrink-0 tabular-nums text-[#5B6475]">{text(r)}</span></p>
                    <Meter part={r.value / most} className={BAR} />
                </li>
            ))}
        </ul>
    );
}

/** A card of bars that share one total, or a calm note when there is nothing. */
export function Shares({ title, rows, unit }) {
    const total = rows.reduce((sum, r) => sum + r.value, 0);
    return <Card title={title}>{total ? <Bars rows={rows} text={(r) => `${percent(r.value, total)}, ${plural(r.value, unit)}`} /> : <Empty>Nothing to show in this time yet.</Empty>}</Card>;
}

export function Funnel({ funnel }) {
    const rows = [{ label: "Started a booking", value: funnel.started }, { label: "Paid", value: funnel.paid }];
    return (
        <Card title="From booking to payment">
            {funnel.started ? (
                <>
                    <p className="mb-5 text-sm text-[#5B6475]"><b className="text-3xl font-semibold tracking-tight text-[#0F172A]">{percent(funnel.paid, funnel.started)}</b> of people who started on the website paid</p>
                    <Bars rows={rows} text={(r) => plural(r.value, "person", "people")} />
                    <p className="mt-5 text-sm text-[#5B6475]">{funnel.unpaid ? <>{plural(funnel.unpaid, "person", "people")} did not pay. That is <b className="font-semibold text-[#0F172A]">{rupees(funnel.unpaidMoney)}</b> of bookings.</> : "Everyone who started also paid."}{funnel.byTeam > 0 && ` Your team added ${plural(funnel.byTeam, "more booking")} by hand.`}</p>
                </>
            ) : <Empty>Nobody started a booking in this time.</Empty>}
        </Card>
    );
}

/** From the full price to the money that came in. */
export function MoneySteps({ price, refunds }) {
    const less = [["Group discounts", price.group], ["Coupon codes", price.coupon], ["Still to be paid", price.toPay], ["Other changes", price.other]].filter(([, n]) => Math.abs(n) >= 1);
    return (
        <Card title="Where the money goes">
            <dl className="text-sm tabular-nums">
                <div className="flex justify-between gap-3 pb-2.5"><dt className="text-[#0F172A]">Full price of paid bookings</dt><dd className="font-medium text-[#0F172A]">{rupees(price.full)}</dd></div>
                {less.map(([label, n]) => <div key={label} className="flex justify-between gap-3 border-t border-[#E3E8F0] py-2.5 text-[#5B6475]"><dt>{label}</dt><dd>{n > 0 ? "−" : "+"} {rupees(Math.abs(n))}</dd></div>)}
                <div className="flex items-baseline justify-between gap-3 border-t-2 border-current py-3 font-semibold text-[#0F172A]"><dt>Money received</dt><dd className="text-xl tracking-tight">{rupees(price.received)}</dd></div>
            </dl>
            <p className="mt-1 rounded-xl bg-[#F8FAFD] px-4 py-3 text-sm text-[#5B6475]">
                {refunds.count ? <>Not counted above: {plural(refunds.count, "refunded booking")}. You gave back <b className="font-semibold text-[#0F172A]">{rupees(refunds.money)}</b>{refunds.kept >= 1 && <> and kept {rupees(refunds.kept)}</>}.</> : "No refunds in this time."}
            </p>
        </Card>
    );
}

/** When people book: the darker the square, the more bookings. */
export function BookingTimes({ heat }) {
    const [spot, setSpot] = useState(null);
    const most = Math.max(...heat.flatMap((row) => row.hours));
    const shade = (n) => (n ? `color-mix(in srgb, var(--bk-chart) ${20 + Math.ceil((n / most) * 4) * 20}%, var(--bk-track))` : "var(--bk-track)");
    const say = (row, i) => `${row.day}, ${HOURS[i]}: ${plural(row.hours[i], "booking")}`;
    return (
        <Card title="When people book">
            {most ? (
                <>
                    <p className="mb-4 min-h-5 text-sm text-[#5B6475]" aria-live="polite">{spot || "Point at or tap a square to read it."}</p>
                    <table className="w-full table-fixed border-separate border-spacing-[3px]" onPointerLeave={() => setSpot(null)}>
                        <thead><tr><th className="w-11 sm:w-24"><span className="sr-only">Day</span></th>{HOURS.map((h) => <th key={h} scope="col" className="pb-1 align-bottom text-[11px] font-normal leading-tight text-[#5B6475] sm:text-xs">{h}</th>)}</tr></thead>
                        <tbody>
                            {heat.map((row) => (
                                <tr key={row.day}>
                                    <th scope="row" className="p-0 text-left text-xs font-normal text-[#5B6475]"><span className="sm:hidden">{row.day.slice(0, 3)}</span><span className="hidden sm:inline">{row.day}</span></th>
                                    {row.hours.map((n, i) => <td key={HOURS[i]} className="p-0"><button type="button" aria-label={say(row, i)} onPointerEnter={() => setSpot(say(row, i))} onFocus={() => setSpot(say(row, i))} onClick={() => setSpot(say(row, i))} className="block h-8 w-full rounded-md" style={{ background: shade(n) }} /></td>)}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <p aria-hidden="true" className="mt-3 flex items-center justify-end gap-1 text-xs text-[#5B6475]">Fewer{[0, 0.25, 0.5, 0.75, 1].map((part) => <span key={part} className="h-3 w-5 rounded-sm" style={{ background: shade(part * most) }} />)}More</p>
                </>
            ) : <Empty>No website bookings in this time yet.</Empty>}
        </Card>
    );
}

export function Customers({ customers }) {
    const fresh = customers.total - customers.returning;
    return (
        <Card title="Customers">
            {customers.total ? (
                <>
                    <p className="text-sm text-[#5B6475]"><b className="text-3xl font-semibold tracking-tight text-[#0F172A]">{customers.total.toLocaleString("en-IN")}</b> {customers.total === 1 ? "customer" : "customers"} booked</p>
                    <div className="my-4"><Meter part={fresh / customers.total} className={BAR} /></div>
                    <dl className="grid grid-cols-2 gap-4 text-sm">
                        <div><dt className="text-[#5B6475]">First booking</dt><dd className="font-semibold text-[#0F172A]">{fresh} ({percent(fresh, customers.total)})</dd></div>
                        <div className="text-right"><dt className="text-[#5B6475]">Came back</dt><dd className="font-semibold text-[#0F172A]">{customers.returning} ({percent(customers.returning, customers.total)})</dd></div>
                    </dl>
                </>
            ) : <Empty>No paid bookings in this time yet.</Empty>}
            {customers.joined > 0 && <p className="mt-5 border-t border-[#E3E8F0] pt-4 text-sm text-[#5B6475]">{plural(customers.joined, "new account")} made on the website.</p>}
        </Card>
    );
}

export function Reviews({ reviews }) {
    return (
        <Card title="Reviews" link={{ to: "/admin/reviews", label: "All" }}>
            {reviews.total ? (
                <>
                    <p className="mb-4 flex items-baseline gap-2 text-sm text-[#5B6475]"><b className="inline-flex items-center gap-2 text-3xl font-semibold tracking-tight text-[#0F172A]"><Star size={22} aria-hidden="true" className="fill-current text-[#B45309]" />{reviews.average.toFixed(1)}</b>from {plural(reviews.total, "review")}</p>
                    <Bars rows={reviews.stars} />
                </>
            ) : <Empty>No approved reviews in this time.</Empty>}
        </Card>
    );
}

export function Interest({ enquiries, coupons }) {
    return (
        <Card title="Enquiries and coupons">
            {enquiries.total ? (
                <>
                    <p className="mb-4 text-sm text-[#5B6475]"><b className="text-3xl font-semibold tracking-tight text-[#0F172A]">{enquiries.total}</b> {enquiries.total === 1 ? "enquiry" : "enquiries"}</p>
                    <Bars rows={[{ label: "Marked as booked", value: enquiries.booked }, { label: "Not answered yet", value: enquiries.waiting }]} text={(r) => `${r.value} (${percent(r.value, enquiries.total)})`} />
                </>
            ) : <p className="text-sm text-[#5B6475]">No enquiries in this time.</p>}
            <h3 className="mb-3 mt-5 border-t border-[#E3E8F0] pt-4 text-sm font-semibold text-[#0F172A]">Coupon codes used</h3>
            {coupons.length ? <Bars rows={coupons} text={(c) => `${plural(c.value, "booking")}, ${rupees(c.money)} off`} /> : <p className="text-sm text-[#5B6475]">None used in this time.</p>}
        </Card>
    );
}
