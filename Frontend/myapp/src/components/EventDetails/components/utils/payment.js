import axios from "axios";
import { apiUrl } from "../../../../api/config.js";
import { ApiError } from "../../../../api/errors.js";


export const createPaymentOrder = async ({
    event_id,
    schedule_id,
    pickup_uuid,
    number_of_people,
    coupon_code,
    pay_mode,
    traveller,
    token,
}) => {

    try {

        const response = await axios.post(
            apiUrl("/payments/create-order"),
            {
                event_id,
                schedule_id,
                pickup_uuid,
                number_of_people,
                ...(coupon_code ? { coupon_code } : {}),
                ...(pay_mode === "PART" ? { pay_mode } : {}),
                ...traveller,
            },
            {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            }
        );

        return response.data;

    } catch (err) {

        const status =
            err?.response?.status;

        const detail =
            err?.response?.data?.detail ||
            err?.response?.data?.message ||
            "";

        throw new ApiError(
            detail ||
            "Failed to create payment order",
            {
                status,
                detail,
            }
        );
    }
};


export const verifyPayment = async ({
    booking_id,
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
    token,
}) => {

    try {

        const response = await axios.post(
            apiUrl("/payments/verify"),
            {
                booking_id,
                razorpay_order_id,
                razorpay_payment_id,
                razorpay_signature,
            },
            {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            }
        );

        return response.data;

    } catch (err) {

        const status =
            err?.response?.status;

        const detail =
            err?.response?.data?.detail ||
            err?.response?.data?.message ||
            "";

        throw new ApiError(
            detail ||
            "Payment verification failed",
            {
                status,
                detail,
            }
        );
    }
};

// One of the signed-in customer's own bookings, with all the ticket details.
export const fetchMyBooking = async ({ booking_id, token }) => {
    const { data } = await axios.get(apiUrl("/payments/my-bookings"), { headers: { Authorization: `Bearer ${token}` } });
    return (data?.bookings || []).find((b) => String(b.booking_id) === String(booking_id)) || null;
};

// Does this coupon code work for this booking? Returns the new price.
export const checkCoupon = async ({ code, event_id, schedule_id, pickup_uuid, number_of_people, token }) => {
    try {
        const { data } = await axios.post(
            apiUrl("/coupons/check"),
            { code, event_id, schedule_id, pickup_uuid, number_of_people },
            { headers: { Authorization: `Bearer ${token}` } }
        );
        return data;
    } catch (err) {
        const detail = err?.response?.data?.detail;
        throw new ApiError(
            typeof detail === "string" ? detail : "Could not check this code. Please try again.",
            { status: err?.response?.status, detail }
        );
    }
};


// ---------------------------------------------------------
// Pay part now, rest later
// ---------------------------------------------------------

const partSettings = new Map();

// Is part payment on for this event, and how much is the advance? (asked once per visit per event)
export const fetchPartSettings = (eventId) => {
    const key = eventId || "site";
    if (!partSettings.has(key)) {
        partSettings.set(key, axios.get(apiUrl("/part-payment/settings"), { params: eventId ? { event_id: eventId } : {} })
            .then(({ data }) => data)
            .catch(() => { partSettings.delete(key); return { enabled: false }; }));
    }
    return partSettings.get(key);
};

const balanceError = (err, fallback) => {
    const detail = err?.response?.data?.detail;
    return new ApiError(typeof detail === "string" ? detail : fallback, { status: err?.response?.status, detail });
};

export const createBalanceOrder = async ({ booking_id, token }) => {
    try {
        const { data } = await axios.post(apiUrl(`/part-payment/${booking_id}/order`), {}, { headers: { Authorization: `Bearer ${token}` } });
        return data;
    } catch (err) {
        throw balanceError(err, "Couldn't start the payment. Please try again.");
    }
};

export const verifyBalance = async ({ booking_id, token, ...body }) => {
    try {
        const { data } = await axios.post(apiUrl(`/part-payment/${booking_id}/verify`), body, { headers: { Authorization: `Bearer ${token}` } });
        return data;
    } catch (err) {
        throw balanceError(err, "We couldn't confirm the payment. If money was taken, message us on WhatsApp.");
    }
};
