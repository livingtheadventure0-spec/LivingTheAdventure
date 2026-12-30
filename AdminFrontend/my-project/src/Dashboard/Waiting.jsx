import { Suspense, lazy, useState } from "react";
import { Link } from "react-router-dom";
import { BellRing, CalendarPlus, CalendarX, ChevronDown, ChevronRight, CircleCheck, Compass, FileText, Inbox, Star, Store, Wallet } from "lucide-react";
import { Card } from "./parts";
import { ago, dayText, plural, rupees } from "./numbers";

// The date form is big: it only loads when someone adds a date.
const QuickDate = lazy(() => import("../CreateEvent/Eventschedulesection").then((page) => ({ default: page.QuickDate })));

const RED = "bg-[#FDECEA] text-[#B42318]";
const AMBER = "bg-[#FEF4E6] text-[#B45309]";
const BLUE = "bg-[#EAF0FB] text-[#0F3D91]";

const SHOWN = 3; // of each kind; the rest unfolds
const line = (...parts) => parts.filter(Boolean).join(", ");

/**
 * What is waiting, most urgent first. Only what is there, and only pages this admin can open.
 * `items`: the things themselves, each opening its own place. The server sends the first few (w.preview).
 */
function jobs(w, can) {
    const p = w.preview || {};
    const booking = (id, page) => can.path("/admin/bookings") ? `/admin/bookings?booking=${id}` : page;
    const list = [
        { key: "cancel", n: w.cancel_requests, Icon: CalendarX, tone: RED, title: (n) => plural(n, "cancel request"), hint: "Customers are waiting for an answer", to: "/admin/cancel-requests",
            items: p.cancel_requests?.map((c) => ({ key: c.id, title: c.name, note: line(c.trip, c.text), side: ago(c.at), to: `/admin/cancel-requests?request=${c.id}` })) },
        { key: "late", n: w.balance_late?.count, Icon: Wallet, tone: RED, title: (n) => plural(n, "late balance"), hint: `${rupees(w.balance_late?.money)} should be paid by now`, to: "/admin/part-payments",
            items: p.balance_late?.map((b) => ({ key: b.id, title: b.name, note: line(b.trip, `due ${dayText(b.due)}`), side: rupees(b.money), to: booking(b.id, "/admin/part-payments") })) },
        { key: "guide", n: w.no_coordinator?.length, Icon: Compass, tone: RED, title: (n) => `${plural(n, "trip")} without a coordinator`, hint: "Leaving in the next 7 days", to: "/admin/trips",
            items: w.no_coordinator?.map((t) => ({ key: t.schedule_id, title: t.title, note: `${dayText(t.leaves)}, ${plural(t.people, "person", "people")}`, to: `/admin/trips?trip=${t.schedule_id}`, action: "Add" })) },
        { key: "enquiries", n: w.enquiries, Icon: Inbox, tone: AMBER, title: (n) => plural(n, "new enquiry", "new enquiries"), hint: "Reply soon to win the booking", to: "/admin/enquiries",
            items: p.enquiries?.map((e) => ({ key: e.id, title: e.name, note: e.text, side: ago(e.at), to: `/admin/enquiries?enquiry=${e.id}` })) },
        { key: "partners", n: w.partner_messages, Icon: Store, tone: AMBER, title: (n) => plural(n, "partner message"), hint: "Not read yet", to: "/admin/vendors",
            items: p.partner_messages?.map((m) => ({ key: m.id, title: m.name, note: m.text, side: ago(m.at), to: `/admin/vendors?view=messages&partner=${m.vendor_id}` })) },
        { key: "unpaid", n: w.unpaid?.count, Icon: BellRing, tone: AMBER, title: (n) => `${plural(n, "booking")} not paid`, hint: `${rupees(w.unpaid?.money)} from the last 7 days`, to: "/admin/bookings/unpaid",
            items: p.unpaid?.map((b) => ({ key: b.id, title: b.name, note: line(b.trip, ago(b.at)), side: rupees(b.money), to: booking(b.id, "/admin/bookings/unpaid") })) },
        { key: "dates", n: w.needs_dates?.length, Icon: CalendarPlus, tone: AMBER, title: (n) => `${plural(n, "trip")} finished`, hint: "Add new dates to open booking again", to: "/admin/home",
            items: w.needs_dates?.map((e) => ({ key: e.event_id, title: e.title, note: `Ended ${dayText(e.last_trip_ended)}`, to: `/admin/events/${e.event_id}#dates`, action: "Add date", eventId: e.event_id })) },
        { key: "reviews", n: w.reviews, Icon: Star, tone: BLUE, title: (n) => plural(n, "review to check", "reviews to check"), hint: "They show on the website after you approve", to: "/admin/reviews",
            items: p.reviews?.map((r) => ({ key: r.id, title: r.name, note: line(r.trip, r.text), side: `${r.rating} of 5`, to: `/admin/reviews?review=${r.id}` })) },
        { key: "drafts", n: w.drafts, Icon: FileText, tone: BLUE, title: (n) => plural(n, "draft event"), hint: "Not on the website yet", to: "/admin/home?status=draft",
            items: p.drafts?.map((e) => ({ key: e.id, title: e.name, note: e.text, to: `/admin/events/${e.id}` })) },
    ];
    return list.filter((job) => job.n > 0 && can.path(job.to.split("?")[0]));
}

const ACTION = "shrink-0 rounded-lg bg-[#0F3D91] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E4FB4]";

/** One finished trip: choose its next date right here. */
function NextDate({ item }) {
    const [adding, setAdding] = useState(false);
    const [added, setAdded] = useState([]); // the new dates, "2027-01-10"
    return (
        <li className="py-2">
            <div className="flex items-center gap-3">
                <span className="min-w-0 flex-1">
                    <span className="block text-sm text-[#0F172A]">{item.title}</span>
                    {added.length > 0
                        ? <span role="status" className="flex items-start gap-1 text-xs font-medium text-[#15803D]"><CircleCheck size={14} aria-hidden="true" className="mt-px shrink-0" />Open for booking: {added.map(dayText).join("; ")}</span>
                        : <span className="block text-xs text-[#5B6475]">{item.note}</span>}
                </span>
                {!adding && <button type="button" onClick={() => setAdding(true)} aria-label={`${added.length ? "Add one more" : item.action}: ${item.title}`} className={ACTION}>{added.length ? "Add one more" : item.action}</button>}
            </div>
            {adding && (
                <div className="mt-2">
                    <Suspense fallback={<div role="status" aria-label="Loading" className="h-24 animate-pulse rounded-xl bg-[#EEF2F6]" />}>
                        <QuickDate eventId={item.eventId} pageLink={item.to} onCancel={() => setAdding(false)} onSaved={(saved) => {
                            setAdded((days) => [...days, String(saved.schedule_data?.basic_details?.start_datetime || "").slice(0, 10)].filter(Boolean).sort());
                            setAdding(false);
                        }} />
                    </Suspense>
                </div>
            )}
        </li>
    );
}

/** One waiting thing: click it to open it. */
function Item({ item }) {
    return (
        <li>
            <Link to={item.to} aria-label={item.action && `${item.action}: ${item.title}`} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-[#F8FAFD]">
                <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-[#0F172A]">{item.title}</span>
                    {item.note && <span className="block truncate text-xs text-[#5B6475]">{item.note}</span>}
                </span>
                {item.side && <span className="shrink-0 text-xs tabular-nums text-[#5B6475]">{item.side}</span>}
                {item.action ? <span className={ACTION}>{item.action}</span> : <ChevronRight size={14} aria-hidden="true" className="shrink-0 text-[#5B6475]" />}
            </Link>
        </li>
    );
}

/** One kind of work: its page, and the first few things right below it. */
function Job({ job }) {
    const [all, setAll] = useState(false);
    const { Icon } = job;
    const items = job.items || [];
    const more = job.n - Math.min(items.length, SHOWN);
    const moreLink = "inline-flex items-center gap-1 py-2 text-xs font-medium text-[#1E4FB4] hover:underline";
    return (
        <li className="py-1">
            <Link to={job.to} className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-[#F8FAFD]">
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${job.tone}`}><Icon size={17} aria-hidden="true" /></span>
                <span className="min-w-0 flex-1 text-left">
                    <span className="block text-sm font-semibold text-[#0F172A]">{job.title(job.n)}</span>
                    <span className="block text-xs text-[#5B6475]">{job.hint}</span>
                </span>
                <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-[#5B6475]" />
            </Link>
            {items.length > 0 && (
                <div className="ml-14 mr-2">
                    <ul className="divide-y divide-[#EBEFF5]">
                        {(all ? items : items.slice(0, SHOWN)).map((item) => item.eventId ? <NextDate key={item.key} item={item} /> : <Item key={item.key} item={item} />)}
                    </ul>
                    {more > 0 && !all && items.length > SHOWN && <button type="button" onClick={() => setAll(true)} className={moreLink}>Show {more} more<ChevronDown size={14} aria-hidden="true" /></button>}
                    {all && job.n > items.length && <Link to={job.to} className={moreLink}>See all {job.n}<ChevronRight size={14} aria-hidden="true" /></Link>}
                    {all && job.n <= items.length && <button type="button" onClick={() => setAll(false)} className={moreLink}>Show less</button>}
                </div>
            )}
        </li>
    );
}

export default function Waiting({ waiting, can }) {
    const list = jobs(waiting, can);
    return (
        // Beside the money chart (wide screens) it keeps the chart's height and scrolls inside.
        <div className="min-w-0 lg:relative lg:min-h-[34rem]">
        <Card title="Needs your attention" className="h-full lg:absolute lg:inset-0">
            {list.length > 0 ? <ul className="-mx-2 -mb-2 lg:absolute lg:inset-x-5 lg:bottom-3 lg:top-14 lg:mb-0 lg:overflow-y-auto">{list.map((job) => <Job key={job.key} job={job} />)}</ul> : (
                <div className="flex h-full min-h-48 flex-col items-center justify-center gap-2 text-center">
                    <CircleCheck size={28} aria-hidden="true" className="text-[#15803D]" />
                    <p className="text-sm font-semibold text-[#0F172A]">All done</p>
                    <p className="text-xs text-[#5B6475]">Nothing is waiting for you right now.</p>
                </div>
            )}
        </Card>
        </div>
    );
}
