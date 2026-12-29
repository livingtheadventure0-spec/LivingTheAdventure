import { Link } from "react-router-dom";
import { Compass, TriangleAlert } from "lucide-react";
import { Card, Empty, Meter, Photo } from "./parts";
import { dayText, daysUntil, plural, timeText } from "./numbers";

function Departure({ trip, today, to }) {
    const seats = trip.seats_left === null ? null : trip.people + trip.seats_left;
    const full = trip.seats_left === 0;
    return (
        <Link to={to} className="flex h-full gap-3.5 rounded-xl border border-[#E3E8F0] p-3 hover:border-[#1E4FB4]/40 hover:bg-[#F8FAFD]">
            <Photo src={trip.photo} className="h-28 w-20 rounded-lg" />
            <span className="flex min-w-0 flex-1 flex-col">
                <span className={`text-xs font-semibold ${trip.running ? "text-[#15803D]" : "text-[#1E4FB4]"}`}>{trip.running ? "Running now" : daysUntil(trip.leaves, today)}</span>
                <span className="mt-0.5 line-clamp-2 text-sm font-semibold leading-snug text-[#0F172A]">{trip.title}</span>
                <span className="mt-0.5 text-xs text-[#5B6475]">{trip.running ? `Until ${dayText(trip.end)}` : `${dayText(trip.leaves)}, ${timeText(trip.leaves)}`}</span>
                <span className="mt-auto pt-2">
                    <span className="mb-1.5 flex justify-between gap-2 text-xs text-[#5B6475]">
                        <span><b className="font-semibold text-[#0F172A]">{trip.people}</b> going</span>
                        {seats !== null && <span className={full ? "font-semibold text-[#15803D]" : ""}>{full ? "Full" : `${plural(trip.seats_left, "seat")} left`}</span>}
                    </span>
                    {seats > 0 && <Meter part={trip.people / seats} className={full ? "bg-[#15803D]" : undefined} />}
                    {trip.people > 0 && (trip.coordinator
                        ? <span className="mt-1.5 flex items-center gap-1 truncate text-xs text-[#5B6475]"><Compass size={13} aria-hidden="true" className="shrink-0" />{trip.coordinator}</span>
                        : <span className="mt-1.5 flex items-center gap-1 text-xs font-medium text-[#B45309]"><TriangleAlert size={13} aria-hidden="true" className="shrink-0" />No coordinator yet</span>)}
                </span>
            </span>
        </Link>
    );
}

export default function Departures({ trips, total, today, can }) {
    const calendar = can.path("/admin/trips");
    return (
        <Card title="Next trips" link={calendar && { to: "/admin/trips", label: total > trips.length ? `All ${total}` : "Trip calendar" }}>
            {trips.length > 0 ? (
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {trips.map((trip) => <li key={trip.schedule_id}><Departure trip={trip} today={today} to={calendar ? `/admin/trips?trip=${trip.schedule_id}` : `/admin/events/${trip.event_id}`} /></li>)}
                </ul>
            ) : <Empty>No trip dates ahead. Open an event and add dates, so visitors can book.</Empty>}
        </Card>
    );
}
