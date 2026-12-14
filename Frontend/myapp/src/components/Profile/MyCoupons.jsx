import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FaCheck, FaCopy, FaTag } from "react-icons/fa";

import { couponRules, fetchMyCoupons } from "../../api/coupons.js";

// "Your offers" in Profile: coupon codes the team made for this customer.
// Shows nothing when there are none.
function MyCoupons({ user }) {
    const [coupons, setCoupons] = useState([]);
    const [copied, setCopied] = useState("");

    useEffect(() => {
        if (!user) return undefined;
        let cancelled = false;
        (async () => {
            const list = await fetchMyCoupons(await user.getIdToken());
            // A partner's prices are on their dashboard.
            if (!cancelled) setCoupons(list.filter((c) => !c.partner));
        })();
        return () => { cancelled = true; };
    }, [user]);

    if (!coupons.length) return null;

    const copy = async (code) => {
        try {
            await navigator.clipboard.writeText(code);
            setCopied(code);
            setTimeout(() => setCopied((c) => (c === code ? "" : c)), 1500);
        } catch { /* the code is on screen anyway */ }
    };

    return (
        <section aria-labelledby="my-offers" className="mt-8">
            <div className="mb-3 flex items-center gap-2">
                <FaTag className="text-xs text-gray-400" aria-hidden="true" />
                <h2 id="my-offers" className="text-sm font-semibold text-white">Your offers</h2>
                <span className="rounded-full bg-white/10 px-1.5 text-[11px] text-gray-300">{coupons.length}</span>
            </div>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {coupons.map((c) => {
                    const trip = c.event_ids?.length === 1 ? c.event_ids[0] : null;
                    return (
                        <li key={c.code} className="flex min-w-0 flex-col gap-3 rounded-xl border border-dashed border-white/20 bg-white/[0.03] p-4">
                            <div className="flex min-w-0 items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <p className="text-lg font-semibold text-white">{c.offer}</p>
                                    <p className="mt-0.5 text-xs text-gray-400">{couponRules(c, { withTrips: true })}</p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => copy(c.code)}
                                    aria-label={`Copy code ${c.code}`}
                                    className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-white/20 bg-black px-3 py-2 font-mono text-sm font-semibold tracking-wide text-white transition-colors hover:border-white/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/60"
                                >
                                    {c.code}
                                    {copied === c.code ? <FaCheck className="text-xs text-green-400" /> : <FaCopy className="text-xs text-gray-400" />}
                                </button>
                            </div>
                            <p className="text-xs text-gray-500">
                                {copied === c.code ? "Copied. " : ""}Use it at checkout under “Have a coupon code?”.
                                {trip && (
                                    <>
                                        {" "}
                                        <Link to={`/eventDetails/${trip}`} className="text-gray-300 underline underline-offset-2 hover:text-white">See the trip</Link>
                                    </>
                                )}
                            </p>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}

export default MyCoupons;
