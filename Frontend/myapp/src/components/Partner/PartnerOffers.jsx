import { useState } from "react";
import { Link } from "react-router-dom";
import { money } from "../../utils/bookingTicket.js";
import { primaryClass, quietClass } from "./PartnerDialog.jsx";
import { day } from "./partnerApi.js";

const SHOWN = 4;
const uniq = (pickups) => [...new Map(pickups.map((p) => [`${p.web_price}:${p.price}`, p])).values()];

/** Web price crossed out, then the partner's own price. */
function Price({ pickup, large }) {
    return (
        <span className="whitespace-nowrap">
            <s className={`text-gray-500 ${large ? "text-base" : "text-sm"}`} aria-label={`Web price ${money(pickup.web_price)}`}>{money(pickup.web_price)}</s>{" "}
            <strong className={`tabular-nums text-white ${large ? "text-2xl" : "text-base"}`}>{money(pickup.price)}</strong>
        </span>
    );
}

function OfferCard({ offer }) {
    const [all, setAll] = useState(false);
    const prices = uniq(offer.dates.flatMap((d) => d.pickups));
    const best = prices.reduce((low, p) => (!low || p.price < low.price ? p : low), null);
    const same = prices.length === 1;
    const shown = all ? offer.dates : offer.dates.slice(0, SHOWN);
    const part = offer.part_payment;

    return (
        <li className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-white/10 bg-neutral-950">
            <div className="flex gap-4 p-4 sm:p-5">
                {offer.cover_image_url && <img src={offer.cover_image_url} alt="" loading="lazy" className="h-20 w-20 shrink-0 rounded-lg object-cover sm:h-24 sm:w-24" />}
                <div className="min-w-0">
                    <h3 className="break-words text-base font-semibold text-white sm:text-lg">{offer.title}</h3>
                    {offer.location && <p className="mt-0.5 break-words text-sm text-gray-400">{offer.location}</p>}
                    {best ? (
                        <>
                            <p className="mt-2">{!same && <span className="text-sm text-gray-400">From </span>}<Price pickup={best} large /></p>
                            <p className="text-sm text-emerald-300">You save {money(best.saves)} per person</p>
                        </>
                    ) : <p className="mt-2 text-sm text-gray-400">No dates open for booking now.</p>}
                </div>
            </div>

            {offer.dates.length > 0 && (
                <ul className="border-t border-white/10 px-4 sm:px-5">
                    {shown.map((d) => (
                        <li key={d.schedule_id} className="flex items-center justify-between gap-3 border-b border-white/[0.06] py-3 last:border-0">
                            <div className="min-w-0">
                                <p className="text-sm font-medium text-white">{day(d.start_datetime)}</p>
                                {d.seats_left !== null && d.seats_left <= 10 && <p className="text-xs text-amber-200">{d.seats_left} {d.seats_left === 1 ? "seat" : "seats"} left</p>}
                                {!same && (
                                    <ul className="mt-1 space-y-0.5 text-sm text-gray-400">
                                        {uniq(d.pickups).length === 1
                                            ? <li><Price pickup={d.pickups[0]} /></li>
                                            : d.pickups.map((p, i) => <li key={i} className="flex flex-wrap gap-x-2">{[p.pickup_point, p.city_name].filter(Boolean).join(", ")} <Price pickup={p} /></li>)}
                                    </ul>
                                )}
                            </div>
                            <Link to={`/eventDetails/${offer.page_id}?date=${d.schedule_id}`} aria-label={`Book ${offer.title} on ${day(d.start_datetime)}`} className={`${primaryClass} shrink-0`}>Book now</Link>
                        </li>
                    ))}
                </ul>
            )}
            {offer.dates.length > SHOWN && (
                <button type="button" onClick={() => setAll((v) => !v)} className="min-h-11 px-5 text-left text-sm font-medium text-gray-300 underline-offset-4 hover:text-white hover:underline">
                    {all ? "Show fewer dates" : `Show all ${offer.dates.length} dates`}
                </button>
            )}
            <p className="mt-auto border-t border-white/10 px-4 py-3 text-xs leading-relaxed text-gray-400 sm:px-5">
                {offer.ends_on ? `Book by ${day(offer.ends_on)} for this price.` : "This price has no last day."}
                {part && ` You can pay ${money(part.advance_per_person)} per person first and the rest later.`}
            </p>
        </li>
    );
}

/** Trips without a partner price can be booked too. */
function OtherTrips() {
    return (
        <section aria-labelledby="other-trips" className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 p-4 sm:p-5">
            <div className="min-w-0">
                <h2 id="other-trips" className="text-base font-semibold text-white">Book any other trip</h2>
                <p className="mt-1 text-sm text-gray-400">Other trips are at the website price. They also show in your Bookings tab.</p>
            </div>
            <div className="flex flex-wrap gap-2">
                <Link to="/" className={primaryClass}>Explore trips</Link>
                <Link to="/events" className={quietClass}>Upcoming dates</Link>
            </div>
        </section>
    );
}

export default function PartnerOffers({ offers }) {
    return (
        <>
            {offers.length ? (
                <ul className="grid items-start gap-4 lg:grid-cols-2">{offers.map((o) => <OfferCard key={o.event_id} offer={o} />)}</ul>
            ) : (
                <div className="rounded-xl border border-dashed border-white/15 px-6 py-14 text-center">
                    <p className="font-medium text-white">No offers right now</p>
                    <p className="mx-auto mt-1.5 max-w-sm text-sm text-gray-400">When we set a partner price on a trip, it shows here. You can also ask us in Messages.</p>
                </div>
            )}
            <OtherTrips />
        </>
    );
}
