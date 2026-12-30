import React, {
    useEffect,
    useMemo,
    useState,
} from "react";

import { FaCheckCircle, FaEnvelope } from "react-icons/fa";
import { fetchMe, updateProfile } from "../../../Profile/Profileapi.js";
import { getApiErrorMessage } from "../../../../api/errors.js";
import { rememberPartner, usePartnerName } from "../../../../utils/partner.js";
import { validPhone } from "../../../Partner/partnerApi.js";

import PickupPoints from "./PickupPoints.jsx";
import ParticipantSelector from "./ParticipantSelector.jsx";
import BookingSummary from "./BookingSummary.jsx";
import CouponBox from "./CouponBox.jsx";
import PayPlanChoice from "./PayPlanChoice.jsx";
import PaymentButton from "./PaymentButton.jsx";
import TravellerBox from "./TravellerBox.jsx";
import BookingClosedCard from "./BookingClosedCard.jsx";

import { calculateDiscount, money, partPlan } from "../utils/pricing.js";
import { fetchPartSettings } from "../utils/payment.js";

import usePayment from "../../hooks/usePayment.js";
import { closingTime, openPickups, openSeats, pickupClosed, pickupClosesAt } from "../../../../utils/bookingWindow.js";
import { clearDraft, readDraft } from "../../../../utils/bookingDraft.js";
import BookingTicketPopup from "../../../BookingTicket/BookingTicketPopup.jsx";
import SeatAlertCard from "../../../SeatAlerts/SeatAlertCard.jsx";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;


function BookingSection({
    event,
    schedule,
    user,
    navigate,
    closed = false,
    now,
    otherDates = false,
    onSeatsChanged,
}) {

    // Came back from signing in: start from what they had already chosen.
    const [draft] = useState(() => readDraft(schedule?.schedule_id));

    const [
        selectedPickup,
        setSelectedPickup
    ] = useState(() => (draft && schedule?.schedule_data?.pickups?.find((p) => p.pickup_uuid === draft.pickup_uuid)) || null);


    const [
        peopleWanted,
        setNumberOfPeople
    ] = useState(draft?.people || 1);


    // Coupon the server accepted: { code, offer, coupon_discount, final_amount, ... }
    const [coupon, setCoupon] = useState(null);


    // Pay part now, rest later (only when the team has it on in admin).
    const [partSettings, setPartSettings] = useState(null);
    const [payChoice, setPayChoice] = useState(draft?.pay_mode || "FULL");

    useEffect(() => {
        let mounted = true;
        fetchPartSettings(event?.event_id).then((data) => { if (mounted) setPartSettings(data); });
        return () => { mounted = false; };
    }, [event?.event_id]);


    // Signed in and back on this step: the saved choices have done their job.
    useEffect(() => {
        if (!user || !draft) return undefined;
        const timer = setTimeout(clearDraft, 2000);
        return () => clearTimeout(timer);
    }, [user, draft]);

    // Travel partners say who is really going: { name, phone } or themselves.
    const partner = Boolean(usePartnerName(user));
    const [traveller, setTraveller] = useState({ self: false, name: "", phone: "" });
    const [travellerError, setTravellerError] = useState("");
    const [priceWaiting, setPriceWaiting] = useState(false);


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
                rememberPartner(user.uid, me?.partner_name);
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

    // Each pickup closes 1 hour before it leaves, also while the page is open.
    const pickupGone = Boolean(selectedPickup) && pickupClosed(schedule?.schedule_data, selectedPickup, now);

    // Seats can change while the page is open, so read the chosen pickup from today's list.
    const chosen = pickups.find((pickup) => pickup.pickup_uuid === selectedPickup?.pickup_uuid);
    const pickupFull = chosen?.room === 0;

    const seats = openSeats(schedule?.schedule_data, now);
    const isFull = seats !== null && seats <= 0;
    // A vehicle can still grow, so "room" can be more than the seats shown. No room given: no limit.
    const seatLimit = chosen && "room" in chosen ? chosen.room ?? Infinity
        : pickups.some((pickup) => "room" in pickup) ? Infinity
        : seats ?? Infinity;

    const maxParticipants =
        Math.max(1, Math.min(
            event?.max_participants_allowed ||
            20,

            seatLimit,

            20
        ));

    // Seats can go down while the page is open.
    const numberOfPeople = Math.min(peopleWanted, maxParticipants);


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


    const total = coupon ? coupon.final_amount : pricing.finalAmount;

    // A travel partner's coupon can allow part payment when it's off for everyone else.
    const partTerms = coupon?.part_payment || partSettings;

    const plan = useMemo(
        () => selectedPickup
            ? partPlan(partTerms, schedule?.schedule_data?.basic_details?.start_datetime, total, numberOfPeople)
            : null,
        [partTerms, schedule, total, numberOfPeople, selectedPickup]
    );

    const payMode = plan ? payChoice : "FULL";


    // =====================================================
    // PAYMENT
    // =====================================================

    const {
        handlePayment,
        paymentLoading,
        paymentError,
        razorpayReady,
        bookedTicket,
        closeTicket,
    } = usePayment({

        user,

        event,

        schedule,

        selectedPickup,

        numberOfPeople,

        navigate,

        contactEmail:
            email.trim().toLowerCase(),

        couponCode:
            coupon?.code,

        payMode,

        traveller:
            !partner ? undefined
                : traveller.self ? { traveller_self: true }
                    : { traveller_name: traveller.name.trim(), traveller_phone: traveller.phone.trim() },
    });


    // Booked, or refused (maybe someone took the last seats): show the seats left now.
    const bookedId = bookedTicket?.booking_id;
    useEffect(() => {
        if (bookedId || paymentError) onSeatsChanged?.();
    }, [bookedId, paymentError, onSeatsChanged]);


    // Save the email first (if new), then open payment.
    const handlePayWithEmail = async () => {
        setEmailError("");
        if (!user) {
            handlePayment();
            return;
        }
        if (partner && !traveller.self) {
            const missing = !traveller.name.trim() ? "name" : !validPhone(traveller.phone) ? "phone" : "";
            if (missing) {
                setTravellerError(missing);
                document.getElementById(`traveller-${missing}`)?.focus();
                return;
            }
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

        setNumberOfPeople(Math.min(numberOfPeople + 1, maxParticipants));
    };


    const decreasePeople = () => {

        setNumberOfPeople(Math.max(numberOfPeople - 1, 1));
    };


    // =====================================================
    // RENDER
    // =====================================================

    const ticket = bookedTicket && (
        <BookingTicketPopup
            booking={bookedTicket}
            user={user}
            email={email.trim().toLowerCase()}
            justBooked
            onClose={closeTicket}
        />
    );

    // A payment already under way may finish; the server decides.
    if (closed && !paymentLoading) {
        return (
            <>
                {ticket}
                <BookingClosedCard schedule={schedule} otherDates={otherDates} />
            </>
        );
    }

    if (isFull) {
        return (
            <>
                {ticket /* they may have just booked the last seat */}
                <SeatAlertCard
                    schedule={schedule}
                    user={user}
                    defaultEmail={savedEmail}
                    otherDates={otherDates}
                    navigate={navigate}
                />
            </>
        );
    }

    return (
        <div className="space-y-10">

            {ticket}

            {/* PICKUPS */}

            <PickupPoints
                pickups={pickups}
                scheduleData={schedule?.schedule_data}
                now={now}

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

                note={
                    Number.isInteger(chosen?.seats_left) && chosen.seats_left < numberOfPeople && !pickupFull
                        ? "Your group is bigger than the seats left in this vehicle. You can still book: we will bring a bigger one."
                        : ""
                }
            />


            <div className="space-y-5">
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

                    coupon={
                        coupon
                    }
                />


                {/* COUPON */}

                <CouponBox
                    user={user}
                    event={event}
                    schedule={schedule}
                    pickup={selectedPickup}
                    people={numberOfPeople}
                    coupon={coupon}
                    onChange={setCoupon}
                    partner={partner}
                    onWaiting={setPriceWaiting}
                />
            </div>


            {/* FULL OR PART PAYMENT */}

            <PayPlanChoice
                total={total}
                plan={plan}
                value={payMode}
                onChange={setPayChoice}
                people={numberOfPeople}
            />


            {partner && (
                <TravellerBox
                    value={traveller}
                    onChange={(next) => { setTraveller(next); setTravellerError(""); }}
                    error={travellerError}
                />
            )}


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


            {/* BACK FROM SIGNING IN */}
            {user && draft && selectedPickup && (
                <p role="status" className="flex items-start gap-2 text-sm text-emerald-300">
                    <FaCheckCircle className="mt-0.5 shrink-0" aria-hidden="true" />
                    You're signed in and your choices are saved. Continue to payment.
                </p>
            )}

            {/* PAYMENT */}

            <div id="booking-pay">
            <PaymentButton

                onClick={
                    handlePayWithEmail
                }

                loading={
                    paymentLoading || savingEmail || priceWaiting
                }

                ready={
                    razorpayReady
                }

                disabled={
                    !selectedPickup || pickupGone || pickupFull
                }

                label={
                    payMode === "PART"
                        ? `Pay ${money(plan.advance)} now`
                        : "Proceed to Payment"
                }
            />
            </div>


            {pickupGone && !paymentLoading && (
                <p className="text-sm text-amber-200" role="alert">
                    Booking from {selectedPickup.pickup_point} closed on {closingTime(pickupClosesAt(schedule?.schedule_data, selectedPickup))}.
                    {openPickups(schedule?.schedule_data, now).length > 0 && " Please choose another pickup above."}
                </p>
            )}

            {pickupFull && !pickupGone && !paymentLoading && (
                <p className="text-sm text-amber-200" role="alert">
                    {selectedPickup.pickup_point} is full now. Please choose another pickup above.
                </p>
            )}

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