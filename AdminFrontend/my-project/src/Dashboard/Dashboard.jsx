import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, Plus, RefreshCw, Star } from "lucide-react";
import API from "../api";
import { useAccess } from "../access";
import { errorText } from "../components/adminUi";
import Navbar from "../components/Navbar/NavBar";
import { useAddedTabs } from "../Tabs/tabOptions";
import Departures from "./Departures";
import MoneyPanel from "./MoneyPanel";
import Waiting from "./Waiting";
import { Card, Empty, Meter, Photo } from "./parts";
import { PERIODS, ago, dayText, plural, rupees, summarise } from "./numbers";

const PAGES = { trip: "Tours", trek: "Treks", adventure: "Adventure", peak: "Peaks", special_event: "Special events", best_of_the_year: "Best of the year" };
let remembered = null; // the last answer, shown at once when coming back to this page

function greeting() {
    const hour = new Date().getHours();
    return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

/** "1 trip is running now. 2 more leave this week." */
function headline(trips, today) {
    const running = trips.filter((t) => t.running).length;
    const week = trips.filter((t) => !t.running && Date.parse(t.leaves.slice(0, 10)) - Date.parse(today) < 7 * 86400000).length;
    return [
        running && `${plural(running, "trip is", "trips are")} running now.`,
        week ? `${plural(week, "trip leaves", "trips leave")} in the next 7 days.` : !running && "No trips leave in the next 7 days.",
    ].filter(Boolean).join(" ");
}

function TopTrips({ trips, period }) {
    return (
        <Card title={`Best sellers, ${period.label}`} link={{ to: "/admin/analytics", label: "Analytics" }}>
            {trips.length > 0 ? (
                <ol className="space-y-4">
                    {trips.map((trip) => (
                        <li key={trip.id} className="flex items-center gap-3">
                            <Photo src={trip.photo} className="h-12 w-10 rounded-lg" />
                            <div className="min-w-0 flex-1">
                                <p className="flex justify-between gap-3 text-sm"><span className="truncate font-medium text-[#0F172A]" title={trip.title}>{trip.title}</span><span className="shrink-0 font-semibold tabular-nums text-[#0F172A]">{rupees(trip.money)}</span></p>
                                <div className="my-1.5"><Meter part={trip.money / trips[0].money} /></div>
                                <p className="text-xs text-[#5B6475]">{plural(trip.bookings, "booking")}, {plural(trip.people, "traveller")}</p>
                            </div>
                        </li>
                    ))}
                </ol>
            ) : <Empty>No paid bookings in this time yet.</Empty>}
        </Card>
    );
}

function Latest({ bookings, can }) {
    const open = can.path("/admin/bookings");
    return (
        <Card title="Latest bookings" link={open && { to: "/admin/bookings", label: "All" }}>
            {bookings.length > 0 ? (
                <ul className="-mx-2 -mb-2">
                    {bookings.map((b) => {
                        const row = (
                            <>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-medium text-[#0F172A]">{b.name}</span>
                                    <span className="block truncate text-xs text-[#5B6475]">{b.title}, {plural(b.people, "person", "people")}</span>
                                </span>
                                <span className="shrink-0 text-right">
                                    <span className="block text-sm font-semibold tabular-nums text-[#0F172A]">{rupees(b.money)}</span>
                                    <span className="block text-xs text-[#5B6475]">{b.part ? "Part paid, " : ""}{ago(b.at)}</span>
                                </span>
                            </>
                        );
                        return <li key={b.booking_id}>{open ? <Link to={`/admin/bookings?booking=${b.booking_id}`} className="flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-[#F8FAFD]">{row}</Link> : <div className="flex items-center gap-3 px-2 py-2.5">{row}</div>}</li>;
                    })}
                </ul>
            ) : <Empty>No paid bookings yet.</Empty>}
        </Card>
    );
}

function Website({ catalogue, customers, rating, can }) {
    const added = useAddedTabs();
    const names = { ...PAGES, ...Object.fromEntries(added.map((tab) => [tab.key, tab.name])) };
    const events = can.path("/admin/home");
    return (
        <Card title="On your website" link={events && { to: "/admin/home", label: "Events" }}>
            <p className="text-sm text-[#5B6475]"><b className="text-2xl font-semibold tracking-tight text-[#0F172A]">{catalogue.bookable}</b> of {plural(catalogue.live, "live event")} can be booked now</p>
            <ul className="mt-4 space-y-3">
                {catalogue.types.map((type) => (
                    <li key={type.key}>
                        <p className="mb-1.5 flex justify-between gap-3 text-sm"><span className="truncate text-[#0F172A]">{names[type.key] || type.key}</span><span className="shrink-0 tabular-nums text-[#5B6475]">{type.bookable} of {type.live}</span></p>
                        <Meter part={type.bookable / type.live} />
                    </li>
                ))}
            </ul>
            <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-[#E3E8F0] pt-4">
                <div><dt className="text-xs text-[#5B6475]">Customers</dt><dd className="mt-0.5 text-lg font-semibold text-[#0F172A]">{customers.total.toLocaleString("en-IN")}</dd></div>
                <div><dt className="text-xs text-[#5B6475]">Rating</dt><dd className="mt-0.5 flex items-center gap-1.5 text-lg font-semibold text-[#0F172A]">{rating.count ? <><Star size={16} aria-hidden="true" className="fill-current text-[#B45309]" />{rating.average}<span className="text-xs font-normal text-[#5B6475]">{plural(rating.count, "review")}</span></> : <span className="text-sm font-normal text-[#5B6475]">No reviews yet</span>}</dd></div>
            </dl>
        </Card>
    );
}

/** The first page to look at: money, what needs doing, the next trips. Backend: GET /metadata/overview. */
export default function DashboardPage() {
    const { me, can } = useAccess();
    const [data, setData] = useState(remembered);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [period, setPeriod] = useState(PERIODS[1]);

    const load = useCallback(() => API.get("/metadata/overview")
        .then((res) => { remembered = res.data; setData(res.data); setError(""); })
        .catch((err) => setError(errorText(err, "Couldn't load the dashboard. Please try again.")))
        .finally(() => setLoading(false)), []);
    useEffect(() => { load(); }, [load]);
    const refresh = () => { setLoading(true); load(); };

    const sums = useMemo(() => data && summarise(data, period), [data, period]);
    const first = (me?.name || "").trim().split(/\s+/)[0];
    const todo = data && Object.keys(data.waiting).length > 0;

    return (
        <div className="min-h-screen bg-[#F3F6FB]">
            <Navbar />
            <main className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 sm:pt-8">
                <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A] sm:text-3xl">{greeting()}{first && `, ${first}`}</h1>
                        <p className="mt-1 text-sm text-[#5B6475]">{data ? <>{dayText(data.today)}. {headline(data.departures, data.today)}</> : "Getting today's numbers…"}</p>
                    </div>
                    <div className="flex items-center gap-2">
                        <button type="button" onClick={refresh} disabled={loading} aria-label="Refresh" title="Refresh" className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E3E8F0] bg-white text-[#334155] hover:bg-[#F8FAFD]"><RefreshCw size={16} className={loading ? "animate-spin" : ""} /></button>
                        <a href="https://www.livingtheadventure.in" target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#E3E8F0] bg-white px-3.5 text-sm font-medium text-[#334155] hover:bg-[#F8FAFD]"><ExternalLink size={15} aria-hidden="true" />Website</a>
                        {can.path("/admin/events/new") && <Link to="/admin/events/new" className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#0F3D91] px-3.5 text-sm font-medium text-white hover:bg-[#1E4FB4]"><Plus size={16} aria-hidden="true" />New event</Link>}
                    </div>
                </header>

                {error && <p role="alert" className="mb-4 rounded-xl border border-[#C2362F]/20 bg-[#C2362F]/[0.06] px-4 py-3 text-sm text-[#C2362F]">{error}</p>}
                {!data && loading && (
                    <div aria-hidden="true" className="grid animate-pulse gap-4 lg:grid-cols-3">
                        <div className="h-[30rem] rounded-2xl bg-white lg:col-span-2" /><div className="h-[30rem] rounded-2xl bg-white" /><div className="h-72 rounded-2xl bg-white lg:col-span-3" />
                    </div>
                )}
                {data && (
                    <div className="grid gap-4 lg:grid-cols-3">
                        <div className={`grid ${todo ? "lg:col-span-2" : "lg:col-span-3"}`}><MoneyPanel period={period} onPeriod={setPeriod} sums={sums} /></div>
                        {todo && <Waiting waiting={data.waiting} can={can} />}
                        <div className="lg:col-span-3"><Departures trips={data.departures} total={data.departures_total} today={data.today} can={can} /></div>
                        <TopTrips trips={sums.trips} period={period} />
                        <Latest bookings={data.latest} can={can} />
                        <Website catalogue={data.catalogue} customers={data.customers} rating={data.rating} can={can} />
                    </div>
                )}
            </main>
        </div>
    );
}
