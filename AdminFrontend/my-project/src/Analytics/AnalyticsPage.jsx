import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import API from "../api";
import { useAccess } from "../access";
import { errorText } from "../components/adminUi";
import Navbar from "../components/Navbar/NavBar";
import { useTypeNames } from "../Tabs/tabOptions";
import { Overview, StandsOut } from "./Overview";
import Trips from "./Trips";
import { BookingTimes, Customers, Funnel, Interest, MoneySteps, Reviews, Shares } from "./details";
import { PERIODS, analyse, periodDates } from "./summary";

let remembered = null; // the last answer, shown at once when coming back to this page

/** The detailed report: how money, trips and customers are doing. Read-only. Backend: GET /metadata/analytics. */
export default function AnalyticsPage() {
    const { can } = useAccess();
    const names = useTypeNames();
    const [data, setData] = useState(remembered);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [period, setPeriod] = useState(PERIODS[1]);
    const [type, setType] = useState("");

    const load = useCallback(() => API.get("/metadata/analytics")
        .then((res) => { remembered = res.data; setData(res.data); setError(""); })
        .catch((err) => setError(errorText(err, "Couldn't load Analytics. Please try again.")))
        .finally(() => setLoading(false)), []);
    useEffect(() => { load(); }, [load]);

    const stats = useMemo(() => data && analyse(data, period, type), [data, period, type]);
    const types = useMemo(() => [...new Set((data?.trips || []).map((t) => t.type))].sort(), [data]);

    return (
        <div className="min-h-screen bg-[#F3F6FB]">
            <Navbar />
            <main className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 sm:pt-8">
                <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A] sm:text-3xl">Analytics</h1>
                        <p className="mt-1 text-sm text-[#5B6475]">{data ? periodDates(period, data) : "Adding up your bookings…"}</p>
                    </div>
                    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                        <div role="group" aria-label="Time" className="grid w-full grid-cols-4 rounded-xl border border-[#E3E8F0] bg-white p-1 sm:w-auto">
                            {PERIODS.map((p) => (
                                <button key={p.key} type="button" aria-pressed={p.key === period.key} onClick={() => setPeriod(p)}
                                    className={`whitespace-nowrap rounded-lg px-2 py-2 text-xs font-medium sm:px-3 sm:py-1.5 sm:text-sm ${p.key === period.key ? "bg-[#0F3D91] text-white" : "text-[#334155] hover:bg-[#F3F6FB]"}`}>{p.label}</button>
                            ))}
                        </div>
                        <select aria-label="Kind of trip" value={type} onChange={(e) => setType(e.target.value)} className="h-10 flex-1 rounded-xl border border-[#E3E8F0] bg-white px-3 text-sm font-medium text-[#334155] sm:flex-none">
                            <option value="">All trips</option>
                            {types.map((t) => <option key={t} value={t}>{names[t] || t}</option>)}
                        </select>
                        <button type="button" onClick={() => { setLoading(true); load(); }} disabled={loading} aria-label="Refresh" title="Refresh" className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E3E8F0] bg-white text-[#334155] hover:bg-[#F8FAFD]"><RefreshCw size={16} className={loading ? "animate-spin" : ""} /></button>
                    </div>
                </header>

                {error && <p role="alert" className="mb-4 rounded-xl border border-[#C2362F]/20 bg-[#C2362F]/[0.06] px-4 py-3 text-sm text-[#C2362F]">{error}</p>}
                {!data && loading && <div aria-hidden="true" className="grid animate-pulse gap-4 lg:grid-cols-2"><div className="h-[28rem] rounded-2xl bg-white lg:col-span-2" /><div className="h-72 rounded-2xl bg-white" /><div className="h-72 rounded-2xl bg-white" /></div>}
                {stats && (
                    <div className="space-y-4">
                        <Overview period={period} stats={stats} />
                        <StandsOut stats={stats} />
                        <div className="grid gap-4 lg:grid-cols-2"><Funnel funnel={stats.funnel} /><MoneySteps price={stats.price} refunds={stats.refunds} /></div>
                        <Trips trips={stats.trips} unsold={stats.unsold} names={names} canOpen={can.path("/admin/home")} />
                        <div className="grid gap-4 lg:grid-cols-[2fr_1fr]"><BookingTimes heat={stats.heat} />
                            <div className="grid gap-4"><Shares title="How early they book" rows={stats.early} unit="booking" /><Shares title="How they pay" rows={stats.methods} unit="booking" /></div>
                        </div>
                        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                            <Customers customers={stats.customers} />
                            <Shares title="Group size" rows={stats.groups} unit="booking" />
                            <Shares title="Where they join" rows={stats.cities} unit="traveller" />
                        </div>
                        <div className="grid gap-4 md:grid-cols-2"><Interest enquiries={stats.enquiries} coupons={stats.coupons} /><Reviews reviews={stats.reviews} /></div>
                    </div>
                )}
            </main>
        </div>
    );
}
