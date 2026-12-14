import { useState } from "react";
import { FaCheckCircle, FaExclamationCircle, FaWallet } from "react-icons/fa";
import { useAuth } from "../../context/AuthContext";
import { money } from "../../utils/bookingTicket.js";
import { createBalanceOrder, verifyBalance } from "../EventDetails/components/utils/payment.js";

/**
 * Profile → a booking paid with "part now, rest later": shows what's left and
 * a button to pay it with Razorpay. Backend: Backend/part_payment/api.py
 */

const CHECKOUT = "https://checkout.razorpay.com/v1/checkout.js";

function loadRazorpay() {
    if (window.Razorpay) return Promise.resolve(true);
    return new Promise((resolve) => {
        let script = document.querySelector(`script[src="${CHECKOUT}"]`);
        if (!script) {
            script = document.createElement("script");
            script.src = CHECKOUT;
            script.async = true;
            document.body.appendChild(script);
        }
        script.addEventListener("load", () => resolve(Boolean(window.Razorpay)), { once: true });
        script.addEventListener("error", () => resolve(false), { once: true });
    });
}

const dueText = (iso) => {
    const d = new Date(`${iso}T00:00:00`);
    return Number.isNaN(d.getTime()) ? "before the trip" : d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
};

export default function BalancePanel({ booking, onPaid }) {
    const { user } = useAuth();
    const [state, setState] = useState("idle"); // idle | opening | checking | paid
    const [error, setError] = useState("");
    const left = Number(booking.balance_due || 0);

    if (state === "paid") {
        return (
            <div role="status" className="mt-4 flex items-start gap-3 rounded-xl border border-green-500/25 bg-green-500/[0.07] p-4">
                <FaCheckCircle className="mt-0.5 shrink-0 text-green-400" aria-hidden="true" />
                <div>
                    <p className="text-sm font-semibold text-white">Fully paid. Thank you!</p>
                    <p className="mt-0.5 text-xs text-gray-400">We've emailed you a receipt. See you on the trip.</p>
                </div>
            </div>
        );
    }
    if (!(left > 0)) return null;

    const overdue = Boolean(booking.balance_overdue);

    const pay = async () => {
        setError("");
        setState("opening");
        try {
            if (!(await loadRazorpay())) throw new Error("The payment window didn't load. Check your internet and try again.");
            const token = await user.getIdToken();
            const order = await createBalanceOrder({ booking_id: booking.booking_id, token });
            const checkout = new window.Razorpay({
                key: order.razorpay_key,
                amount: order.amount,
                currency: order.currency || "INR",
                name: "Living The Adventure",
                description: `${booking.event_title || "Trip"} (balance)`,
                order_id: order.razorpay_order_id,
                prefill: { name: user.displayName || "", email: user.email || "", contact: user.phoneNumber || "" },
                theme: { color: "#000000" },
                modal: { ondismiss: () => setState("idle") },
                handler: async (response) => {
                    setState("checking");
                    try {
                        await verifyBalance({
                            booking_id: booking.booking_id,
                            token: await user.getIdToken(),
                            razorpay_order_id: response.razorpay_order_id,
                            razorpay_payment_id: response.razorpay_payment_id,
                            razorpay_signature: response.razorpay_signature,
                        });
                        setState("paid");
                        onPaid?.();
                    } catch (err) {
                        setError(err.message);
                        setState("idle");
                    }
                },
            });
            checkout.on?.("payment.failed", (resp) => {
                setError(resp?.error?.description || "The payment didn't go through. You can try again.");
                setState("idle");
            });
            checkout.open();
        } catch (err) {
            setError(err.message || "Couldn't start the payment. Please try again.");
            setState("idle");
        }
    };

    const busy = state !== "idle";

    return (
        <div className={`mt-4 rounded-xl border p-4 ${overdue ? "border-red-500/40 bg-red-500/[0.07]" : "border-amber-400/30 bg-amber-400/[0.06]"}`}>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                    {overdue
                        ? <FaExclamationCircle className="mt-0.5 shrink-0 text-red-400" aria-hidden="true" />
                        : <FaWallet className="mt-0.5 shrink-0 text-amber-300" aria-hidden="true" />}
                    <div className="min-w-0">
                        <p className="text-sm font-semibold text-white">
                            {money(left)} left to pay{" "}
                            <span className={overdue ? "text-red-300" : "text-amber-200"}>
                                {overdue ? `(was due ${dueText(booking.balance_due_by)})` : `by ${dueText(booking.balance_due_by)}`}
                            </span>
                        </p>
                        <p className="mt-0.5 text-xs text-gray-400">
                            You've paid {money(booking.amount_paid)} of {money(booking.final_amount)}. Your seats are booked.
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={pay}
                    disabled={busy}
                    className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black transition-colors hover:bg-gray-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:opacity-60 sm:w-auto"
                >
                    {busy && <span className="h-3 w-3 animate-spin rounded-full border-2 border-black/20 border-t-black" aria-hidden="true" />}
                    {state === "checking" ? "Confirming…" : state === "opening" ? "Opening…" : `Pay ${money(left)}`}
                </button>
            </div>
            {error && <p role="alert" className="mt-3 text-xs text-red-300">{error}</p>}
        </div>
    );
}
