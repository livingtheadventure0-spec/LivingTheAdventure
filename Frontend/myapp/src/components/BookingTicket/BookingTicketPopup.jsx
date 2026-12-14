import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import { FaBell, FaCheck, FaDownload, FaTimes } from "react-icons/fa";
import { downloadBookingTicket, money } from "../../utils/bookingTicket.js";
import { openInstallDialog } from "../../utils/installApp.js";
import { enablePush, pushState } from "../../utils/push.js";

const when = (value, withTime = true) => {
    const date = new Date(value);
    if (!value || Number.isNaN(date.getTime())) return "To be confirmed";
    return date.toLocaleString("en-IN", {
        weekday: "short", day: "numeric", month: "short", year: "numeric",
        ...(withTime ? { hour: "numeric", minute: "2-digit", hour12: true } : {}),
    });
};

function Detail({ label, children }) {
    return (
        <div className="min-w-0">
            <dt className="text-xs text-neutral-500">{label}</dt>
            <dd className="mt-0.5 break-words text-sm font-semibold leading-snug text-neutral-900">{children}</dd>
        </div>
    );
}

/**
 * The booking as a ticket, over the page. Shown right after paying (`justBooked`),
 * from a tapped "Event booked" notification, and from Profile. `hidePrices`: a travel
 * partner's ticket, which they forward to the person travelling.
 */
export default function BookingTicketPopup({ booking, user, onClose, justBooked = false, email, hidePrices = false }) {
    const panel = useRef(null);
    const [qr, setQr] = useState("");
    const [pdf, setPdf] = useState("idle");
    const [push, setPush] = useState(pushState);
    const [pushStep, setPushStep] = useState("idle"); // idle | busy | done | blocked | error
    const reference = String(booking.booking_id);

    useEffect(() => {
        let mounted = true;
        import("qrcode")
            .then((QRCode) => QRCode.toDataURL(reference, { margin: 0, width: 240, color: { dark: "#0A0A0A", light: "#FFFFFF" } }))
            .then((url) => { if (mounted) setQr(url); })
            .catch(() => {});
        return () => { mounted = false; };
    }, [reference]);

    // Behaves like a window: page behind stays still, Esc closes, Tab stays inside.
    const close = useRef(onClose);
    useEffect(() => { close.current = onClose; });
    useEffect(() => {
        const before = document.activeElement;
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        panel.current?.focus();
        const onKey = (event) => {
            if (event.key === "Escape") close.current();
            if (event.key !== "Tab") return;
            const items = [...panel.current.querySelectorAll("button:not([disabled])")];
            const first = items[0];
            const last = items[items.length - 1];
            if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
                event.preventDefault();
                last?.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first?.focus();
            }
        };
        document.addEventListener("keydown", onKey);
        return () => {
            document.body.style.overflow = overflow;
            document.removeEventListener("keydown", onKey);
            before?.focus?.();
        };
    }, []);

    const handleDownload = async () => {
        setPdf("busy");
        try {
            await downloadBookingTicket(booking, { hidePrices });
            setPdf("idle");
        } catch (err) {
            console.error("Ticket PDF failed", err);
            setPdf("error");
        }
    };

    const handleAllow = async () => {
        setPushStep("busy");
        try {
            const next = await enablePush(user, booking.booking_id);
            setPush(next);
            setPushStep(next === "on" ? "done" : next === "blocked" ? "blocked" : "idle");
        } catch (err) {
            console.error("Notifications failed", err);
            setPushStep("error");
        }
    };

    const people = Number(booking.number_of_people) || 1;
    const pickup = [booking.pickup_point, booking.pickup_city].filter(Boolean).join(", ");
    const balance = Number(booking.balance_due) || 0;

    return createPortal(
        <motion.div
            className="fixed inset-0 z-[100] overflow-y-auto overscroll-contain bg-black/80 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            onClick={(event) => { if (event.target === event.currentTarget || event.target.dataset.backdrop) onClose(); }}
        >
            <div data-backdrop="1" className="flex min-h-full items-center justify-center px-4 py-6">
                <motion.div
                    ref={panel}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="ticket-heading"
                    tabIndex={-1}
                    className="w-full max-w-sm text-white outline-none"
                    initial={{ y: 40, scale: 0.96 }}
                    animate={{ y: 0, scale: 1 }}
                    transition={{ type: "spring", stiffness: 320, damping: 28 }}
                >
                    <div className="mb-4 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            {justBooked && (
                                <motion.span
                                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-300 text-black"
                                    initial={{ scale: 0 }}
                                    animate={{ scale: 1 }}
                                    transition={{ type: "spring", stiffness: 420, damping: 18, delay: 0.15 }}
                                >
                                    <FaCheck aria-hidden="true" />
                                </motion.span>
                            )}
                            <h2 id="ticket-heading" className="text-2xl font-bold">{justBooked ? "Event booked!" : "Your ticket"}</h2>
                        </div>
                        <button type="button" onClick={onClose} aria-label="Close ticket" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 outline-none transition-colors hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white">
                            <FaTimes />
                        </button>
                    </div>

                    {/* The ticket */}
                    <div className="overflow-hidden rounded-2xl bg-white text-neutral-900">
                        <div className="p-5">
                            <p className="break-words text-xl font-bold leading-tight">{booking.event_title || "Adventure event"}</p>
                            {booking.event_location && <p className="mt-1 text-sm text-neutral-600">{booking.event_location}</p>}
                            <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4">
                                {booking.traveller_name && <div className="col-span-2"><Detail label="Participant">{booking.traveller_name}</Detail></div>}
                                <Detail label="Trip date">{when(booking.start_datetime, false)}</Detail>
                                <Detail label="Travellers">{people} {people === 1 ? "person" : "people"}</Detail>
                                <div className="col-span-2"><Detail label="Pickup">{pickup || "To be confirmed"}{booking.pickup_datetime && <span className="block font-normal text-neutral-600">{when(booking.pickup_datetime)}</span>}</Detail></div>
                                {!hidePrices && <Detail label={balance > 0 ? "Paid so far" : "Paid"}>{money(balance > 0 ? booking.amount_paid : booking.final_amount, booking.currency)}</Detail>}
                                {!hidePrices && balance > 0 && <Detail label="Still to pay">{money(balance, booking.currency)}{booking.balance_due_by && <span className="block font-normal text-neutral-600">by {when(`${booking.balance_due_by}T00:00:00`, false)}</span>}</Detail>}
                            </dl>
                        </div>

                        {/* Tear line */}
                        <div className="relative h-6" aria-hidden="true">
                            <span className="absolute -left-3 top-0 h-6 w-6 rounded-full bg-neutral-950" />
                            <span className="absolute -right-3 top-0 h-6 w-6 rounded-full bg-neutral-950" />
                            <span className="absolute inset-x-5 top-1/2 border-t-2 border-dashed border-neutral-300" />
                        </div>

                        <div className="flex items-center gap-4 p-5 pt-3">
                            <div className="h-24 w-24 shrink-0">
                                {qr && <img src={qr} alt="QR code with your booking number" className="h-full w-full" />}
                            </div>
                            <div className="min-w-0">
                                <p className="text-xs text-neutral-500">Booking number</p>
                                <p className="mt-0.5 font-mono text-base font-bold">{reference.slice(0, 8).toUpperCase()}</p>
                                <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">Show this at pickup.</p>
                            </div>
                        </div>
                    </div>

                    {justBooked && email && <p className="mt-4 text-center text-sm text-neutral-300">We're also emailing this to <span className="break-all text-white">{email}</span></p>}

                    <div className="mt-4 grid gap-2.5">
                        <button type="button" onClick={handleDownload} disabled={pdf === "busy"} className="flex min-h-12 items-center justify-center gap-2.5 rounded-full bg-white px-5 font-semibold text-black outline-none transition-colors hover:bg-neutral-200 focus-visible:ring-2 focus-visible:ring-amber-300 disabled:opacity-70">
                            <FaDownload aria-hidden="true" className="text-sm" /> {pdf === "busy" ? "Preparing ticket…" : pdf === "error" ? "Didn't work, try again" : "Download ticket"}
                        </button>

                        {user && push === "ask" && (
                            <button type="button" onClick={handleAllow} disabled={pushStep === "busy"} className="flex min-h-12 items-center justify-center gap-2.5 rounded-full border border-white/25 px-5 font-semibold outline-none transition-colors hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-amber-300 disabled:opacity-70">
                                <FaBell aria-hidden="true" className="text-sm text-amber-300" /> {pushStep === "busy" ? "Switching on…" : "Get this ticket as a notification"}
                            </button>
                        )}
                        {push === "install" && (
                            <button type="button" onClick={() => { onClose(); openInstallDialog(); }} className="flex min-h-12 items-center justify-center gap-2.5 rounded-full border border-white/25 px-5 font-semibold outline-none transition-colors hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-amber-300">
                                <FaBell aria-hidden="true" className="text-sm text-amber-300" /> Add the app for trip notifications
                            </button>
                        )}
                    </div>

                    <p role="status" className="mt-3 text-center text-sm text-neutral-300 empty:hidden">
                        {pushStep === "done" && "Notifications are on for this device."}
                        {pushStep === "error" && "Couldn't switch on notifications. Please try again later."}
                        {pushStep === "blocked" && "No problem, we won't send notifications. You can change this in your browser settings."}
                    </p>
                </motion.div>
            </div>
        </motion.div>,
        document.body,
    );
}
