import React from "react";
import { FaCheck } from "react-icons/fa";

import { money } from "../utils/pricing.js";

const dueText = (d) =>
    d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });

// "Pay in full" or "Pay part now, rest later" (only shown when the team has it on
// and this trip is far enough away; see Backend/part_payment/).
function PayPlanChoice({ total, plan, value, onChange, people }) {
    if (!plan) return null;

    const options = [
        {
            key: "FULL",
            title: "Pay in full",
            amount: money(total),
            note: "Nothing more to pay later.",
        },
        {
            key: "PART",
            title: `Pay ${money(plan.advance)} now`,
            amount: money(plan.advance),
            note: `${money(plan.balance)} by ${dueText(plan.dueBy)} from your Profile. Seats confirmed today.`,
            hint: `${money(plan.advance / people)} per person`,
        },
    ];

    return (
        <fieldset>
            <legend className="text-sm font-medium text-white">How would you like to pay?</legend>
            <div role="radiogroup" className="mt-3 grid gap-3 sm:grid-cols-2">
                {options.map((o) => {
                    const on = value === o.key;
                    return (
                        <button
                            key={o.key}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            onClick={() => onChange(o.key)}
                            className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 ${on ? "border-white bg-white/[0.08]" : "border-white/15 bg-white/[0.02] hover:border-white/35"}`}
                        >
                            <span
                                aria-hidden="true"
                                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${on ? "border-white bg-white text-black" : "border-white/40"}`}
                            >
                                {on && <FaCheck className="text-[9px]" />}
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                                    <span className="font-semibold text-white">{o.title}</span>
                                    {o.key === "FULL" && <span className="text-sm font-semibold text-white">{o.amount}</span>}
                                    {o.hint && <span className="text-xs text-gray-400">{o.hint}</span>}
                                </span>
                                <span className="mt-1 block text-xs leading-5 text-gray-400">{o.note}</span>
                            </span>
                        </button>
                    );
                })}
            </div>
        </fieldset>
    );
}

export default PayPlanChoice;
