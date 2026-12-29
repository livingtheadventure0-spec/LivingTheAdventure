import { useState } from "react";
import { Link } from "react-router-dom";
import { BellRing, CalendarPlus, CalendarX, ChevronDown, ChevronRight, CircleCheck, Compass, FileText, Inbox, Star, Store, Wallet } from "lucide-react";
import { Card } from "./parts";
import { dayText, plural, rupees } from "./numbers";

const RED = "bg-[#FDECEA] text-[#B42318]";
const AMBER = "bg-[#FEF4E6] text-[#B45309]";
const BLUE = "bg-[#EAF0FB] text-[#0F3D91]";

/** What is waiting, most urgent first. Only what is there, and only pages this admin can open. */
function jobs(w, can) {
    const list = [
        { key: "cancel", n: w.cancel_requests, Icon: CalendarX, tone: RED, title: (n) => plural(n, "cancel request"), hint: "Customers are waiting for an answer", to: "/admin/cancel-requests" },
        { key: "late", n: w.balance_late?.count, Icon: Wallet, tone: RED, title: (n) => plural(n, "late balance"), hint: `${rupees(w.balance_late?.money)} should be paid by now`, to: "/admin/part-payments" },
        { key: "guide", n: w.no_coordinator?.length, Icon: Compass, tone: RED, title: (n) => `${plural(n, "trip")} without a coordinator`, hint: "Leaving in the next 7 days", items: w.no_coordinator?.map((t) => ({ key: t.schedule_id, title: t.title, note: `${dayText(t.leaves)}, ${plural(t.people, "person", "people")}`, to: `/admin/trips?trip=${t.schedule_id}`, action: "Add" })), to: "/admin/trips" },
        { key: "enquiries", n: w.enquiries, Icon: Inbox, tone: AMBER, title: (n) => plural(n, "new enquiry", "new enquiries"), hint: "Reply soon to win the booking", to: "/admin/enquiries" },
        { key: "partners", n: w.partner_messages, Icon: Store, tone: AMBER, title: (n) => plural(n, "partner message"), hint: "Not read yet", to: "/admin/vendors" },
        { key: "unpaid", n: w.unpaid?.count, Icon: BellRing, tone: AMBER, title: (n) => `${plural(n, "booking")} not paid`, hint: `${rupees(w.unpaid?.money)} from the last 7 days`, to: "/admin/bookings/unpaid" },
        { key: "dates", n: w.needs_dates?.length, Icon: CalendarPlus, tone: AMBER, title: (n) => `${plural(n, "trip")} finished`, hint: "Add new dates to open booking again", items: w.needs_dates?.map((e) => ({ key: e.event_id, title: e.title, note: `Ended ${dayText(e.last_trip_ended)}`, to: `/admin/events/${e.event_id}#dates`, action: "Add dates" })), to: "/admin/home" },
        { key: "reviews", n: w.reviews, Icon: Star, tone: BLUE, title: (n) => plural(n, "review to check", "reviews to check"), hint: "They show on the website after you approve", to: "/admin/reviews" },
        { key: "drafts", n: w.drafts, Icon: FileText, tone: BLUE, title: (n) => plural(n, "draft event"), hint: "Not on the website yet", to: "/admin/home?status=draft" },
    ];
    return list.filter((job) => job.n > 0 && can.path(job.to.split("?")[0]));
}

function Job({ job }) {
    const [open, setOpen] = useState(false);
    const { Icon } = job;
    const face = (
        <>
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${job.tone}`}><Icon size={17} aria-hidden="true" /></span>
            <span className="min-w-0 flex-1 text-left">
                <span className="block text-sm font-semibold text-[#0F172A]">{job.title(job.n)}</span>
                <span className="block text-xs text-[#5B6475]">{job.hint}</span>
            </span>
        </>
    );
    const row = "flex w-full items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-[#F8FAFD]";
    if (!job.items) return <li><Link to={job.to} className={row}>{face}<ChevronRight size={16} aria-hidden="true" className="shrink-0 text-[#5B6475]" /></Link></li>;
    return (
        <li>
            <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={row}>{face}<ChevronDown size={16} aria-hidden="true" className={`shrink-0 text-[#5B6475] transition-transform ${open ? "rotate-180" : ""}`} /></button>
            {open && (
                <ul className="mb-2 ml-[3.25rem] mr-2 max-h-64 divide-y divide-[#EBEFF5] overflow-y-auto">
                    {job.items.map((item) => (
                        <li key={item.key} className="flex items-center gap-3 py-2">
                            <span className="min-w-0 flex-1">
                                <span className="block text-sm text-[#0F172A]">{item.title}</span>
                                <span className="block text-xs text-[#5B6475]">{item.note}</span>
                            </span>
                            <Link to={item.to} aria-label={`${item.action}: ${item.title}`} className="shrink-0 rounded-lg bg-[#0F3D91] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E4FB4]">{item.action}</Link>
                        </li>
                    ))}
                </ul>
            )}
        </li>
    );
}

export default function Waiting({ waiting, can }) {
    const list = jobs(waiting, can);
    return (
        <Card title="Needs your attention">
            {list.length > 0 ? <ul className="-mx-2 -mb-2">{list.map((job) => <Job key={job.key} job={job} />)}</ul> : (
                <div className="flex h-full min-h-48 flex-col items-center justify-center gap-2 text-center">
                    <CircleCheck size={28} aria-hidden="true" className="text-[#15803D]" />
                    <p className="text-sm font-semibold text-[#0F172A]">All done</p>
                    <p className="text-xs text-[#5B6475]">Nothing is waiting for you right now.</p>
                </div>
            )}
        </Card>
    );
}
