import { useState } from "react";
import { Link } from "react-router-dom";
import { money } from "../../utils/bookingTicket.js";
import { primaryClass, quietClass } from "./PartnerDialog.jsx";
import { displayTitle } from "../Common/EventCard/eventCardData.js";
import TripPhoto from "./TripPhoto.jsx";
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

/** `wide`: the only offer fills the row, with its photo beside the prices. */
function OfferCard({ offer, wide }) {
    const [all, setAll] = useState(false);
    const prices = uniq(offer.dates.flatMap((d) => d.pickups));
    const best = prices.reduce((low, p) => (!low || p.price < low.price ? p : low), null);
    const same = prices.length === 1;
    const shown = all ? offer.dates : offer.dates.slice(0, SHOWN);
    const part = offer.part_payment;

    return (
        <li className={`flex min-w-0 flex-col overflow-hidden rounded-2xl border border-white/10 bg-neutral-950 ${wide ? "lg:flex-row" : ""}`}>
            <div className={`relative ${wide ? "lg:flex lg:w-1/2" : ""}`}>
                <TripPhoto src={offer.cover_image_url} className={`h-44 w-full sm:h-52 ${wide ? "lg:h-auto lg:min-h-72" : ""}`} />
                {best && <span className="absolute bottom-3 left-4 rounded-full bg-emerald-300 px-3 py-1 text-sm font-semibold text-black sm:left-5">Save {money(best.saves)} per person</span>}
            </div>
            <div className="flex min-w-0 flex-1 flex-col">
            <div className="p-4 sm:p-5">
                <h3 className="break-words text-lg font-semibold leading-snug text-white">{displayTitle(offer.title)}</h3>
                {offer.location && <p className="mt-1 break-words text-sm text-gray-400">{offer.location}</p>}
                {best
                    ? <p className="mt-3">{!same && <span className="text-sm text-gray-400">From </span>}<Price pickup={best} large /> <span className="text-sm text-gray-400">per person</span></p>
                    : <p className="mt-3 text-sm text-gray-400">No dates open for booking now.</p>}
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
            </div>
        </li>
    );
}

/** Trips without a partner price can be booked too: the next few, then links to all of them. */
function OtherTrips({ departures, offers }) {
    const offered = new Set(offers.map((o) => o.event_id));
    const open = departures.filter((d) => !offered.has(d.event_id) && d.seats_available !== 0);
    const soon = open.filter((d, i) => open.findIndex((x) => x.event_id === d.event_id) === i).slice(0, 3); // one date per trip
    return (
        <section aria-labelledby="other-trips" className="mt-8">
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
                <div className="min-w-0">
                    <h2 id="other-trips" className="text-lg font-semibold text-white">{offers.length ? "Book any other trip" : "Trips you can book now"}</h2>
                    <p className="mt-1 text-sm text-gray-400">At the website price. They also show in your Bookings tab.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Link to="/events" className={quietClass}>All upcoming dates</Link>
                    <Link to="/" className={quietClass}>Explore trips</Link>
                </div>
            </div>
            {soon.length > 0 && (
                <ul className="mt-4 grid gap-4 sm:grid-cols-3">
                    {soon.map((d) => (
                        <li key={d.schedule_id} className="min-w-0">
                            <Link to={`/eventDetails/${d.event_page_id}?date=${d.schedule_id}`} className="flex h-full overflow-hidden rounded-2xl border border-white/10 bg-neutral-950 transition-colors hover:border-white/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 sm:flex-col">
                                <TripPhoto src={d.image_webp || d.image} date={d.start_datetime} className="w-32 sm:h-40 sm:w-full" />
                                <div className="flex min-w-0 flex-1 flex-col p-4">
                                    <h3 className="break-words text-sm font-semibold leading-snug text-white sm:text-base">{displayTitle(d.title)}</h3>
                                    <p className="mt-auto pt-3 text-sm text-gray-400">From <span className="font-semibold tabular-nums text-white">{money(d.from_price)}</span></p>
                                    {d.seats_available > 0 && d.seats_available <= 10 && <p className="mt-1 text-xs text-amber-200">{d.seats_available} {d.seats_available === 1 ? "seat" : "seats"} left</p>}
                                </div>
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

export default function PartnerOffers({ offers, departures }) {
    return (
        <>
            {offers.length ? (
                <ul className={`grid items-start gap-4 ${offers.length > 1 ? "lg:grid-cols-2" : ""}`}>{offers.map((o) => <OfferCard key={o.event_id} offer={o} wide={offers.length === 1} />)}</ul>
            ) : (
                <div className="rounded-2xl border border-white/10 bg-neutral-950 p-5 sm:p-6">
                    <p className="font-semibold text-white">No partner prices right now</p>
                    <p className="mt-1 max-w-xl text-sm leading-relaxed text-gray-400">When we set a special price for you, it shows here. Want one for a trip? Ask us in Messages.</p>
                </div>
            )}
            <OtherTrips offers={offers} departures={departures} />
        </>
    );
}
