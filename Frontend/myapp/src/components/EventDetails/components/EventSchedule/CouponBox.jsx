import React, { useEffect, useRef, useState } from "react";
import { FaCheckCircle, FaTag } from "react-icons/fa";

import { couponRules, fetchMyCoupons } from "../../../../api/coupons.js";
import { checkCoupon } from "../utils/payment.js";
import { money } from "../utils/pricing.js";


// "Have a coupon code?" box under the booking summary.
// The real discount is applied again by the server when the payment order is made.
function CouponBox({ user, event, schedule, pickup, people, coupon, onChange, partner = false, onWaiting }) {
    const [open, setOpen] = useState(false);
    const [code, setCode] = useState("");
    const [checking, setChecking] = useState(false);
    const [error, setError] = useState("");
    const [loaded, setLoaded] = useState(false);
    const [offers, setOffers] = useState([]); // coupons made for this customer that work on this trip
    const [applying, setApplying] = useState("");
    const lastRequest = useRef(0);

    const eventId = event?.event_id;
    useEffect(() => {
        if (!user || !eventId) return undefined;
        let cancelled = false;
        (async () => {
            const list = await fetchMyCoupons(await user.getIdToken(), eventId);
            if (cancelled) return;
            setOffers(list);
            setLoaded(true);
        })();
        return () => { cancelled = true; };
    }, [user, eventId]);

    const ask = async (typed) => {
        const id = ++lastRequest.current;
        const result = await checkCoupon({
            code: typed,
            event_id: event?.event_id,
            schedule_id: schedule?.schedule_id,
            pickup_uuid: pickup?.pickup_uuid,
            number_of_people: people,
            token: await user.getIdToken(),
        });
        return id === lastRequest.current ? result : null;
    };

    const apply = async (e) => {
        e?.preventDefault();
        const typed = code.trim().toUpperCase();
        if (!typed) {
            setError("Type your code first.");
            return;
        }
        setError("");
        setChecking(true);
        try {
            const result = await ask(typed);
            if (result) {
                onChange(result);
                setCode("");
            }
        } catch (err) {
            setError(err.message);
        } finally {
            setChecking(false);
        }
    };

    // A travel partner's price goes on by itself, unless they took it off.
    const partnerCode = offers.find((o) => o.partner)?.code;
    const [tookOff, setTookOff] = useState(false);

    const applyOffer = async (offerCode) => {
        setError("");
        setApplying(offerCode);
        try {
            const result = await ask(offerCode);
            if (result) {
                onChange(result);
                setCode("");
            }
        } catch (err) {
            setError(offerCode === partnerCode ? `Your partner price can't be used here: ${err.message}` : `${offerCode}: ${err.message}`);
        } finally {
            setApplying("");
        }
    };

    const remove = () => {
        lastRequest.current += 1;
        setTookOff(true);
        onChange(null);
        setError("");
        setOpen(true);
    };

    // People or pickup changed: check the applied code again for the new price.
    const appliedCode = coupon?.code;
    useEffect(() => {
        if (!appliedCode || !pickup) return;
        let cancelled = false;
        (async () => {
            try {
                const result = await ask(appliedCode);
                if (result && !cancelled) onChange(result);
            } catch (err) {
                if (cancelled) return;
                onChange(null);
                setOpen(true);
                setCode(appliedCode);
                setError(`${appliedCode} was removed: ${err.message}`);
            }
        })();
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pickup?.pickup_uuid, people, schedule?.schedule_id]);

    const pickupId = pickup?.pickup_uuid;
    const wantsPartnerPrice = Boolean(partnerCode && pickupId && !coupon && !tookOff);
    useEffect(() => {
        if (wantsPartnerPrice) applyOffer(partnerCode);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [wantsPartnerPrice, partnerCode, pickupId, people, schedule?.schedule_id]);

    // Paying waits for the partner's price, so nobody pays the web price by tapping too fast.
    const waiting = partner && Boolean(pickupId) && (!loaded || Boolean(applying) || (wantsPartnerPrice && !error));
    useEffect(() => { onWaiting?.(waiting); }, [waiting, onWaiting]);

    if (!user || !pickup) return null;

    if (coupon) {
        return (
            <div className="flex items-start gap-3 rounded-xl border border-green-500/25 bg-green-500/[0.07] p-4">
                <FaCheckCircle className="mt-0.5 shrink-0 text-green-400" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-white">
                        {coupon.code === partnerCode
                            ? "Your partner price is applied"
                            : <><span className="font-mono tracking-wide">{coupon.code}</span> applied</>}
                    </p>
                    <p className="mt-0.5 text-xs text-gray-400">
                        {coupon.offer} · you save {money(coupon.coupon_discount)}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={remove}
                    className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-gray-300 underline-offset-2 hover:text-white hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/60"
                >
                    Remove
                </button>
            </div>
        );
    }

    const offerList = offers.length > 0 && (
        <div className="mt-3">
            <p className="text-xs font-medium text-gray-300">Offers for you</p>
            <ul className="mt-2 space-y-2">
                {offers.map((o) => (
                    <li key={o.code} className="flex items-center gap-3 rounded-lg border border-dashed border-white/20 bg-white/[0.03] px-3 py-2.5">
                        <div className="min-w-0 flex-1">
                            <p className="text-sm text-white">
                                {o.partner ? <span className="font-semibold">Your partner price</span> : <span className="font-mono font-semibold tracking-wide">{o.code}</span>}
                                <span className="text-gray-300"> · {o.offer}</span>
                            </p>
                            {couponRules(o) && <p className="mt-0.5 text-[11px] text-gray-500">{couponRules(o)}</p>}
                        </div>
                        <button
                            type="button"
                            onClick={() => applyOffer(o.code)}
                            disabled={Boolean(applying) || checking}
                            className="shrink-0 rounded-md border border-white/25 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:border-white/60 hover:bg-white/10 disabled:cursor-wait disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/60"
                        >
                            {applying === o.code ? "Applying…" : "Apply"}
                        </button>
                    </li>
                ))}
            </ul>
        </div>
    );

    if (!open && offers.length > 0) {
        return (
            <div>
                <button
                    type="button"
                    onClick={() => setOpen(true)}
                    className="inline-flex items-center gap-2 rounded-md py-1 text-sm font-medium text-gray-300 underline-offset-4 hover:text-white hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/60"
                >
                    <FaTag className="text-xs" aria-hidden="true" />
                    Have a coupon code?
                </button>
                {offerList}
                {error && <p role="alert" className="mt-2 text-xs text-red-400">{error}</p>}
            </div>
        );
    }

    if (!open) {
        return (
            <button
                type="button"
                onClick={() => setOpen(true)}
                className="inline-flex items-center gap-2 rounded-md py-1 text-sm font-medium text-gray-300 underline-offset-4 hover:text-white hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/60"
            >
                <FaTag className="text-xs" aria-hidden="true" />
                Have a coupon code?
            </button>
        );
    }

    return (
        <form onSubmit={apply} noValidate>
            <label htmlFor="coupon-code" className="text-sm font-medium text-white">
                Coupon code
            </label>
            <div className="mt-2 flex gap-2">
                <div className="relative min-w-0 flex-1">
                    <FaTag className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-xs text-gray-500" aria-hidden="true" />
                    <input
                        id="coupon-code"
                        type="text"
                        value={code}
                        onChange={(e) => { setCode(e.target.value.toUpperCase().replace(/\s/g, "")); setError(""); }}
                        placeholder="Enter code"
                        maxLength={40}
                        autoCapitalize="characters"
                        autoComplete="off"
                        autoCorrect="off"
                        spellCheck={false}
                        autoFocus={offers.length === 0}
                        aria-invalid={Boolean(error)}
                        aria-describedby="coupon-code-help"
                        className={`w-full rounded-lg border bg-black py-3 pl-10 pr-3 font-mono text-sm tracking-wide text-white outline-none transition-colors placeholder:font-sans placeholder:tracking-normal placeholder:text-gray-600 focus:border-white/50 ${error ? "border-red-500/60" : "border-white/15"}`}
                    />
                </div>
                <button
                    type="submit"
                    disabled={checking}
                    className="shrink-0 rounded-lg bg-white px-5 text-sm font-semibold text-black transition-colors hover:bg-gray-200 disabled:cursor-wait disabled:opacity-60"
                >
                    {checking ? "Checking…" : "Apply"}
                </button>
            </div>
            <p id="coupon-code-help" role={error ? "alert" : undefined} className={`mt-2 text-xs ${error ? "text-red-400" : "text-gray-500"}`}>
                {error || "Codes are checked for this trip, date and group size."}
            </p>
            {offerList}
        </form>
    );
}

export default CouponBox;
