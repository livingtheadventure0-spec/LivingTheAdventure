import { useState } from "react";
import { Link } from "react-router-dom";
import { FaMapMarkerAlt, FaRegClock, FaSignOutAlt, FaTicketAlt, FaUserFriends, FaUserPlus, FaWhatsapp } from "react-icons/fa";
import { displayTitle } from "../Common/EventCard/eventCardData.js";
import { money } from "../../utils/bookingTicket.js";
import { primaryClass } from "./PartnerDialog.jsx";
import PartnerNav from "./PartnerNav.jsx";
import { day, dayTime, daysAway, people } from "./partnerApi.js";

// On a photo: a dark button, so it reads on bright skies too.
const glassClass = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-white/25 bg-black/60 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:border-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60";

const when = (b) => b.pickup_datetime || b.start_datetime;

/** The partner's cheapest price on the offer that leaves first, with its date. */
function firstOffer(offers) {
    const offer = offers.find((o) => o.dates.length);
    if (!offer) return null;
    const pickup = offer.dates[0].pickups.reduce((low, p) => (p.price < low.price ? p : low));
    return { offer, date: offer.dates[0], pickup };
}

function Line({ icon, children }) {
    return <li className="flex items-start gap-2.5"><span className="mt-1 shrink-0 text-sm text-amber-300" aria-hidden="true">{icon}</span><span className="min-w-0 break-words">{children}</span></li>;
}

/** The top of the dashboard: the next trip over its photo, or else an offer, or else where to start. */
export default function PartnerHero({ partner, bookings, offers, fallbackPhoto, onSignOut, onTraveller, onReminder, onTicket, onView }) {
    const [broken, setBroken] = useState("");
    const next = bookings.filter((b) => b.upcoming).sort((a, b) => String(when(a)).localeCompare(String(when(b))))[0];
    const deal = next ? null : firstOffer(offers);
    const photo = next ? next.cover_image_url : deal ? deal.offer.cover_image_url : fallbackPhoto;

    return (
        <header className="relative isolate overflow-hidden bg-black">
            {photo && photo !== broken && <img src={photo} alt="" fetchPriority="high" onError={() => setBroken(photo)} className="absolute inset-0 -z-20 h-full w-full object-cover" />}
            <div aria-hidden="true" className="absolute -inset-px -z-10 bg-gradient-to-t from-black via-black/30 to-black/40" />
            <div aria-hidden="true" className="absolute -inset-px -z-10 bg-gradient-to-r from-black/80 via-black/45 to-transparent" />

            <div className="px-4 pb-8 pt-[calc(env(safe-area-inset-top)+0.75rem)] sm:px-6 sm:pb-10 sm:pt-4">
                <div className="mx-auto flex w-full max-w-5xl flex-col sm:min-h-[400px]">
                    {/* The site's back button sits on the left of this row. */}
                    <div className="flex min-h-11 items-center justify-end gap-2">
                        <div className="hidden sm:block"><PartnerNav current="/partner" className="bg-black/60" /></div>
                        <button type="button" onClick={onSignOut} className={glassClass}><FaSignOutAlt aria-hidden="true" /> Log out</button>
                    </div>
                    <div className="mt-5">
                        <p className="text-sm text-gray-300">Travel partner</p>
                        <h1 className="break-words text-xl font-semibold leading-snug text-white sm:text-2xl">{partner.name}</h1>
                    </div>
                    <div className="mt-4 sm:hidden"><PartnerNav current="/partner" className="bg-black/60" /></div>

                    <section aria-labelledby="hero-title" className="mt-auto pt-12">
                        {next ? (
                            <>
                                <p className="flex flex-wrap items-center gap-2.5 text-sm font-medium text-white">Your next trip <span className="rounded-full bg-amber-300 px-3 py-1 text-xs font-semibold text-black">{daysAway(when(next)) || "Coming up"}</span></p>
                                <h2 id="hero-title" className="mt-2 max-w-3xl break-words font-bebas text-4xl leading-none tracking-wide text-white sm:text-6xl">{displayTitle(next.event_title)}</h2>
                                <ul className="mt-4 space-y-1.5 text-sm text-gray-100 sm:text-base">
                                    <Line icon={<FaRegClock />}>Pickup {dayTime(when(next))}</Line>
                                    <Line icon={<FaMapMarkerAlt />}>{[next.pickup_point, next.pickup_city].filter(Boolean).join(", ") || "Pickup point to be confirmed"}</Line>
                                    <Line icon={<FaUserFriends />}>{next.traveller_name ? `${next.traveller_name}, ${people(next.number_of_people)}` : `${people(next.number_of_people)}, participant not added yet`}</Line>
                                </ul>
                                <div className="mt-6 flex flex-wrap gap-2">
                                    {next.needs_traveller
                                        ? <button type="button" onClick={() => onTraveller(next)} className={primaryClass}><FaUserPlus aria-hidden="true" /> Add participant</button>
                                        : <button type="button" onClick={() => onReminder(next)} className={primaryClass}><FaWhatsapp className="text-base" aria-hidden="true" /> {next.reminded_at ? "Send reminder again" : "Send pickup reminder"}</button>}
                                    <button type="button" onClick={() => onTicket(next)} className={glassClass}><FaTicketAlt aria-hidden="true" /> Ticket</button>
                                    <button type="button" onClick={() => onView(next)} className={glassClass}>View booking</button>
                                </div>
                            </>
                        ) : deal ? (
                            <>
                                <p className="text-sm font-medium text-white">Your partner price</p>
                                <h2 id="hero-title" className="mt-2 max-w-3xl break-words font-bebas text-4xl leading-none tracking-wide text-white sm:text-6xl">{displayTitle(deal.offer.title)}</h2>
                                <p className="mt-4 text-gray-100"><strong className="text-3xl tabular-nums text-white">{money(deal.pickup.price)}</strong> per person, you save <span className="font-semibold text-emerald-300">{money(deal.pickup.saves)}</span></p>
                                <p className="mt-1 text-sm text-gray-200">Next date: {day(deal.date.start_datetime)}</p>
                                <div className="mt-6 flex flex-wrap gap-2">
                                    <Link to={`/eventDetails/${deal.offer.page_id}?date=${deal.date.schedule_id}`} className={primaryClass}>Book now</Link>
                                    <Link to="/" className={glassClass}>Explore trips</Link>
                                </div>
                            </>
                        ) : (
                            <>
                                <h2 id="hero-title" className="max-w-2xl font-bebas text-4xl leading-none tracking-wide text-white sm:text-6xl">Pick your next trip</h2>
                                <p className="mt-3 max-w-md text-sm leading-relaxed text-gray-100 sm:text-base">Book a date, add who is travelling, and send them the pickup details from here.</p>
                                <div className="mt-6 flex flex-wrap gap-2">
                                    <Link to="/events" className={primaryClass}>See upcoming dates</Link>
                                    <Link to="/" className={glassClass}>Explore trips</Link>
                                </div>
                            </>
                        )}
                    </section>
                </div>
            </div>
        </header>
    );
}
