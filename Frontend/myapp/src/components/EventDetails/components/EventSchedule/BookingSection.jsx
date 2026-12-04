import React, {
    useEffect,
    useMemo,
    useState,
} from "react";

import { FaEnvelope } from "react-icons/fa";
import { fetchMe, updateProfile } from "../../../Profile/Profileapi.js";
import { getApiErrorMessage } from "../../../../api/errors.js";

import PickupPoints from "./PickupPoints.jsx";
import ParticipantSelector from "./ParticipantSelector.jsx";
import BookingSummary from "./BookingSummary.jsx";
import PaymentButton from "./PaymentButton.jsx";

import { calculateDiscount } from "../utils/pricing.js";

import usePayment from "../../hooks/usePayment.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;


function BookingSection({
    event,
    schedule,
    user,
    navigate,
}) {

    const [
        selectedPickup,
        setSelectedPickup
    ] = useState(null);


    const [
        numberOfPeople,
        setNumberOfPeople
    ] = useState(1);


    // Email for the booking confirmation (saved to the profile).
    const [email, setEmail] = useState("");
    const [savedEmail, setSavedEmail] = useState("");
    const [emailError, setEmailError] = useState("");
    const [savingEmail, setSavingEmail] = useState(false);

    useEffect(() => {
        let mounted = true;
        if (!user) return undefined;
        (async () => {
            try {
                const me = await fetchMe(await user.getIdToken());
                if (!mounted) return;
                const current = me?.email || "";
                setSavedEmail(current);
                setEmail((typed) => typed || current);
            } catch {
                /* the field simply stays empty */
            }
        })();
        return () => { mounted = false; };
    }, [user]);


    const pickups =
        schedule?.schedule_data?.pickups ||
        [];


    const capacity =
        schedule?.schedule_data
            ?.capacity_pricing;


    const maxParticipants =
        Math.min(
            event?.max_participants_allowed ||
            20,

            capacity?.seats_available ||
            20,

            20
        );


    // =====================================================
    // PRICE
    // =====================================================

    const pricing = useMemo(
        () =>
            calculateDiscount({
                pickup:
                    selectedPickup,

                numberOfPeople,
            }),

        [
            selectedPickup,
            numberOfPeople,
        ]
    );


    // =====================================================
    // PAYMENT
    // =====================================================

    const {
        handlePayment,
        paymentLoading,
        paymentError,
        razorpayReady,
    } = usePayment({

        user,

        event,

        schedule,

        selectedPickup,

        numberOfPeople,

        navigate,

        contactEmail:
            email.trim().toLowerCase(),
    });


    // Save the email first (if new), then open payment.
    const handlePayWithEmail = async () => {
        setEmailError("");
        if (!user) {
            handlePayment();
            return;
        }
        const cleaned = email.trim().toLowerCase();
        if (!EMAIL_RE.test(cleaned)) {
            setEmailError("Please enter a valid email address for your booking confirmation.");
            return;
        }
        if (cleaned !== savedEmail.toLowerCase()) {
            try {
                setSavingEmail(true);
                await updateProfile(await user.getIdToken(), { email: cleaned });
                setSavedEmail(cleaned);
            } catch (err) {
                setEmailError(getApiErrorMessage(err, "Could not save your email. Please try again."));
                return;
            } finally {
                setSavingEmail(false);
            }
        }
        handlePayment();
    };


    // =====================================================
    // PARTICIPANTS
    // =====================================================

    const increasePeople = () => {

        setNumberOfPeople(
            (current) =>
                Math.min(
                    current + 1,
                    maxParticipants
                )
        );
    };


    const decreasePeople = () => {

        setNumberOfPeople(
            (current) =>
                Math.max(
                    current - 1,
                    1
                )
        );
    };


    // =====================================================
    // RENDER
    // =====================================================

    return (
        <div className="space-y-10">


            {/* PICKUPS */}

            <PickupPoints
                pickups={pickups}
                eventStart={schedule?.schedule_data?.basic_details?.start_datetime}

                selectedPickup={
                    selectedPickup
                }

                onSelectPickup={
                    (pickup) => {
                        setSelectedPickup(
                            pickup
                        );
                    }
                }
            />


            {/* PARTICIPANTS */}

            <ParticipantSelector
                value={
                    numberOfPeople
                }

                max={
                    maxParticipants
                }

                onIncrease={
                    increasePeople
                }

                onDecrease={
                    decreasePeople
                }
            />


            {/* SUMMARY */}

            <BookingSummary
                pickup={
                    selectedPickup
                }

                numberOfPeople={
                    numberOfPeople
                }

                pricing={
                    pricing
                }
            />


            {/* CONFIRMATION EMAIL */}

            {user && (
                <div>
                    <label htmlFor="booking-email" className="text-sm font-medium text-white">
                        Email for your booking confirmation
                    </label>
                    <div className="relative mt-2">
                        <FaEnvelope className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-xs text-gray-500" />
                        <input
                            id="booking-email"
                            type="email"
                            inputMode="email"
                            autoComplete="email"
                            value={email}
                            onChange={(e) => { setEmail(e.target.value); setEmailError(""); }}
                            placeholder="you@example.com"
                            aria-invalid={Boolean(emailError)}
                            aria-describedby="booking-email-help"
                            className={`w-full rounded-lg border bg-black py-3 pl-10 pr-4 text-sm text-white outline-none transition-colors placeholder:text-gray-600 focus:border-white/50 ${emailError ? "border-red-500/60" : "border-white/15"}`}
                        />
                    </div>
                    <p id="booking-email-help" className={`mt-2 text-xs ${emailError ? "text-red-400" : "text-gray-500"}`}>
                        {emailError || "We'll send your booking details and ticket link here."}
                    </p>
                </div>
            )}


            {/* ERROR */}

            {paymentError && (

                <div className="
                    p-4
                    rounded-lg
                    bg-red-500/10
                    border
                    border-red-500/20
                    text-red-400
                ">
                    {paymentError}
                </div>

            )}


            {/* PAYMENT */}

            <PaymentButton

                onClick={
                    handlePayWithEmail
                }

                loading={
                    paymentLoading || savingEmail
                }

                ready={
                    razorpayReady
                }

                disabled={
                    !selectedPickup
                }
            />


            {!selectedPickup && (

                <p className="
                    text-gray-500
                    text-sm
                ">
                    Please select a pickup location
                    to continue.
                </p>

            )}

        </div>
    );
}


export default BookingSection;