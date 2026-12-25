import { useEffect, useState } from "react";

import {
    createPaymentOrder,
    fetchMyBooking,
    verifyPayment,
} from "../components/utils/payment.js";
import { refreshPush } from "../../../utils/push.js";
import { addressWithDate, saveDraft } from "../../../utils/bookingDraft.js";


function usePayment({
    user,
    event,
    schedule,
    selectedPickup,
    numberOfPeople,
    navigate,
    contactEmail,
    couponCode,
    payMode = "FULL",
    traveller, // travel partners only: { traveller_name, traveller_phone } or { traveller_self }
}) {

    const [loading, setLoading] =
        useState(false);

    const [error, setError] =
        useState(null);

    // The booking just made, shown as a ticket over the page.
    const [bookedTicket, setBookedTicket] =
        useState(null);

    const [razorpayReady, setRazorpayReady] =
        useState(false);


    // =====================================================
    // LOAD RAZORPAY
    // =====================================================

    useEffect(() => {

        if (window.Razorpay) {

            setRazorpayReady(true);

            return;
        }


        const existing =
            document.querySelector(
                'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
            );


        if (existing) {
            const onLoad = () => {
                setRazorpayReady(Boolean(window.Razorpay));
                if (!window.Razorpay) {
                    setError("Razorpay Checkout did not initialize. Please refresh and try again.");
                }
            };
            const onError = () => {
                setError("Unable to load Razorpay Checkout. Check your network or browser extensions and retry.");
                setRazorpayReady(false);
            };

            existing.addEventListener("load", onLoad, { once: true });
            existing.addEventListener("error", onError, { once: true });

            if (window.Razorpay) {
                setRazorpayReady(true);
                existing.removeEventListener("load", onLoad);
                existing.removeEventListener("error", onError);
            }

            return;
        }


        const script =
            document.createElement("script");


        script.src =
            "https://checkout.razorpay.com/v1/checkout.js";

        script.async = true;


        script.onload = () => {
            if (window.Razorpay) {
                setRazorpayReady(true);
                setError(null);
            } else {
                setError("Razorpay Checkout did not initialize. Please refresh and try again.");
            }
        };

        script.onerror = () => {
            setRazorpayReady(false);
            setError("Unable to load Razorpay Checkout. Check your network or browser extensions and retry.");
        };


        document.body.appendChild(
            script
        );

    }, []);


    // =====================================================
    // PAYMENT
    // =====================================================

    const handlePayment = async () => {

        setError(null);


        // -------------------------------------------------
        // LOGIN
        // -------------------------------------------------

        if (!user) {

            // Remember every choice: after signing in they land back on this step.
            saveDraft({
                schedule_id: schedule?.schedule_id,
                pickup_uuid: selectedPickup?.pickup_uuid,
                people: numberOfPeople,
                pay_mode: payMode,
            });

            navigate("/auth", {
                state: {
                    from: addressWithDate(schedule?.schedule_id),
                    booking: true,
                },
            });

            return;
        }


        // -------------------------------------------------
        // VALIDATION
        // -------------------------------------------------

        if (!selectedPickup) {

            setError(
                "Please select a pickup location."
            );

            return;
        }


        if (!numberOfPeople || numberOfPeople < 1) {

            setError(
                "Please select at least one participant."
            );

            return;
        }


        if (!schedule?.schedule_id) {

            setError(
                "Schedule is not available."
            );

            return;
        }


        if (!razorpayReady || !window.Razorpay) {

            setError(
                "Payment gateway is still loading."
            );

            return;
        }


        try {

            setLoading(true);

            // Notifications already allowed? Make sure this device gets "Event booked".
            refreshPush(user);


            // -------------------------------------------------
            // FIREBASE TOKEN
            // -------------------------------------------------

            const token =
                await user.getIdToken();


            // -------------------------------------------------
            // CREATE BACKEND ORDER
            // -------------------------------------------------

            const order =
                await createPaymentOrder({

                    event_id:
                        event.event_id,

                    schedule_id:
                        schedule.schedule_id,

                    pickup_uuid:
                        selectedPickup.pickup_uuid,

                    number_of_people:
                        numberOfPeople,

                    coupon_code:
                        couponCode || undefined,

                    pay_mode:
                        payMode,

                    traveller,

                    token,
                });


            if (!order?.booking_id || !order?.razorpay_order_id || !order?.razorpay_key) {
                throw new Error("Razorpay order setup is incomplete. Check the backend Razorpay environment variables.");
            }

            if (!Number.isInteger(Number(order.amount)) || Number(order.amount) < 100) {
                throw new Error("Invalid payment amount. The minimum payment is ₹1.00.");
            }


            // -------------------------------------------------
            // RAZORPAY
            // -------------------------------------------------

            const options = {

                key:
                    order.razorpay_key,

                amount:
                    order.amount,

                currency:
                    order.currency || "INR",

                name:
                    "Living The Adventure",

                description:
                    order.payment_plan === "PART"
                        ? `${event.title} (advance)`
                        : event.title,

                order_id:
                    order.razorpay_order_id,


                prefill: {

                    name:
                        user.displayName || "",

                    email:
                        contactEmail || user.email || "",

                    contact:
                        user.phoneNumber || "",
                },


                theme: {
                    color: "#000000",
                },


                handler:
                    async (response) => {

                        try {

                            setLoading(true);


                            const freshToken =
                                await user.getIdToken();


                            const result =
                                await verifyPayment({

                                    booking_id:
                                        order.booking_id,

                                    razorpay_order_id:
                                        response.razorpay_order_id,

                                    razorpay_payment_id:
                                        response.razorpay_payment_id,

                                    razorpay_signature:
                                        response.razorpay_signature,

                                    token:
                                        freshToken,
                                });


                            if (
                                result?.success ||
                                result?.payment_status ===
                                "SUCCESS"
                            ) {

                                // Show the ticket straight away from what we know,
                                // then fill in the saved booking from the server.
                                const basic = schedule.schedule_data?.basic_details || {};
                                const part = order.payment_plan === "PART";

                                setBookedTicket({
                                    booking_id: order.booking_id,
                                    event_id: event.event_id,
                                    event_title: event.title,
                                    event_location: event.location,
                                    start_datetime: basic.start_datetime,
                                    end_datetime: basic.end_datetime,
                                    pickup_point: selectedPickup.pickup_point,
                                    pickup_city: selectedPickup.city_name,
                                    pickup_datetime: selectedPickup.pickup_datetime,
                                    number_of_people: numberOfPeople,
                                    traveller_name: traveller?.traveller_name,
                                    final_amount: order.final_amount ?? order.amount / 100,
                                    amount_paid: order.amount / 100,
                                    balance_due: part ? Number(order.final_amount) - Number(order.pay_now) : 0,
                                    currency: order.currency || "INR",
                                    booking_status: "CONFIRMED",
                                    payment_status: "SUCCESS",
                                    created_at: new Date().toISOString(),
                                });

                                fetchMyBooking({ booking_id: order.booking_id, token: freshToken })
                                    .then((saved) => {
                                        if (saved) setBookedTicket((open) => open && saved);
                                    })
                                    .catch(() => { /* the ticket above is enough */ });

                            } else {

                                setError(
                                    "Payment verification failed."
                                );
                            }


                        } catch (err) {

                            console.error(
                                "Payment verification failed:",
                                err
                            );

                            setError(
                                err?.message ||
                                "Payment was completed but verification failed."
                            );

                        } finally {

                            setLoading(false);
                        }
                    },


                modal: {

                    ondismiss: () => {
                        setLoading(false);
                    },
                },
            };


            const razorpay =
                new window.Razorpay(
                    options
                );


            razorpay.on(
                "payment.failed",
                (response) => {

                    console.error(
                        response?.error
                    );


                    setError(
                        response?.error?.description ||
                        "Payment failed."
                    );


                    setLoading(false);
                }
            );


            setLoading(false);

            razorpay.open();


        } catch (err) {

            console.error(
                "Payment error:",
                err
            );


            setError(
                err?.response?.data?.detail ||
                err?.message ||
                "Unable to start payment."
            );


            setLoading(false);
        }
    };


    return {
        handlePayment,
        paymentLoading: loading,
        paymentError: error,
        razorpayReady,
        bookedTicket,
        closeTicket: () => setBookedTicket(null),
    };
}


export default usePayment;