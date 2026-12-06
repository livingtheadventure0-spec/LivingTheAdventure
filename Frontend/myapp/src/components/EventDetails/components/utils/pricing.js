// utils/pricing.js

// The "pay part now" offer for a booking, or null. Mirrors Backend/part_payment/service.py
// (the server decides for real when the order is made).
export const partPlan = (settings, startDatetime, total, people) => {
    if (!settings?.enabled || !startDatetime || !total) return null;
    const start = new Date(String(startDatetime).slice(0, 10) + "T00:00:00");
    if (Number.isNaN(start.getTime())) return null;
    const due = new Date(start);
    due.setDate(due.getDate() - Number(settings.due_days_before || 0));
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    if (due <= tomorrow) return null;
    const advance = Number(settings.advance_per_person || 0) * Number(people || 0);
    const balance = Math.round((Number(total) - advance) * 100) / 100;
    if (advance < 1 || balance < 100) return null;
    return { advance, balance, dueBy: due };
};

export const money = (value) =>
    `₹${Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export const calculateDiscount = ({
    pickup,
    numberOfPeople,
}) => {

    if (!pickup || !numberOfPeople) {
        return {
            subtotal: 0,
            discountAmount: 0,
            finalAmount: 0,
            discount: null,
        };
    }


    const pricePerPerson =
        Number(pickup.price_per_person) || 0;


    const subtotal =
        pricePerPerson * numberOfPeople;


    const discounts =
        Array.isArray(pickup.discounts)
            ? pickup.discounts
            : [];


    const eligibleDiscounts =
        discounts.filter(
            (discount) =>
                numberOfPeople >=
                Number(discount.min_group_size || 0)
        );


    if (!eligibleDiscounts.length) {

        return {
            subtotal,
            discountAmount: 0,
            finalAmount: subtotal,
            discount: null,
        };
    }


    let bestDiscount = null;


    for (const discount of eligibleDiscounts) {

        let discountAmount = 0;


        if (discount.type === "percentage") {

            discountAmount =
                subtotal *
                (Number(discount.value) / 100);

        } else if (discount.type === "fixed") {

            if (
                discount.scope ===
                "per_person"
            ) {

                discountAmount =
                    Number(discount.value) *
                    numberOfPeople;

            } else {

                discountAmount =
                    Number(discount.value);
            }
        }


        discountAmount =
            Math.min(
                discountAmount,
                subtotal
            );


        if (
            !bestDiscount ||
            discountAmount >
            bestDiscount.discountAmount
        ) {

            bestDiscount = {
                ...discount,
                discountAmount,
            };
        }
    }


    const discountAmount =
        bestDiscount?.discountAmount || 0;


    return {

        subtotal,

        discountAmount,

        finalAmount:
            subtotal - discountAmount,

        discount: bestDiscount,
    };
};