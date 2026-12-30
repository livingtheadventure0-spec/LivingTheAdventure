import {
    MdOutlineAccessTime,
    MdOutlineLocationOn
} from "react-icons/md";

import DiscountList from "./DiscountList.jsx";
import BorderBeam from "../../../ui/border-beam.jsx";
import { closingTime, pickupClosed, pickupClosesAt } from "../../../../utils/bookingWindow.js";
import { isNightBefore } from "../../../../utils/pickupDay.js";


function pickupDate(value) {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "To be confirmed";
    return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

function pickupTime(value) {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
}

function PickupPoints({
    pickups = [],
    selectedPickup,
    onSelectPickup,
    scheduleData,
    now,
}) {
    const eventStart = scheduleData?.basic_details?.start_datetime;

    return (

        <div>

            <h3 className="
                text-2xl
                font-semibold
                text-white
                mb-8
            ">
                Pickup Locations
            </h3>


            <div className="
                grid
                md:grid-cols-2
                gap-6
            ">

                {pickups.map((pickup, index) => {

                    // Closed 1 hour before this pickup leaves; the others can still be open.
                    const closed = pickupClosed(scheduleData, pickup, now);

                    const full = !closed && pickup.room === 0;
                    const blocked = closed || full;
                    const seats = pickup.seats_left;

                    const isSelected = !blocked &&
                        selectedPickup?.pickup_uuid ===
                        pickup.pickup_uuid;


                    return (

                        <div
                            key={pickup.pickup_uuid}
                            onClick={blocked ? undefined : () =>
                                onSelectPickup(pickup)
                            }
                            aria-disabled={blocked || undefined}
                            className={`
                                relative
                                ${blocked ? "cursor-not-allowed" : "cursor-pointer"}
                                p-6
                                rounded-2xl
                                border
                                transition

                                ${isSelected
                                    ? "bg-white/[0.10] border-white/40"
                                    : blocked
                                        ? "bg-white/[0.02] border-white/10"
                                        : "bg-white/[0.04] border-white/10 hover:bg-white/[0.07]"
                                }
                            `}
                        >

                            {/* Light running around the card edge; cards start at different points. */}
                            <BorderBeam delay={index * 2.3} duration={isSelected ? 4 : 7} from="#000000" to="#3f3f46" width={2} />

                            <div className="
                                flex
                                items-start
                                justify-between
                                gap-4
                            ">

                                <h4 className="
                                    text-lg
                                    font-semibold
                                    text-white
                                ">
                                    {pickup.pickup_point}
                                    {" "}
                                    ({pickup.city_name})
                                </h4>


                                {blocked && (
                                    <span className="shrink-0 rounded-full bg-white/10 px-2 py-1 text-xs font-medium text-gray-200">
                                        {closed ? "Booking closed" : "Full"}
                                    </span>
                                )}

                                {isSelected && (
                                    <span className="
                                        text-xs
                                        px-2
                                        py-1
                                        rounded-full
                                        bg-green-500/20
                                        text-green-400
                                    ">
                                        Selected
                                    </span>
                                )}

                            </div>


                            <p className="
                                text-gray-400
                                text-sm
                                mt-2
                            ">
                                {pickup.address?.street_address}
                            </p>


                            <div className="mt-4 flex items-start justify-between gap-4 rounded-xl border border-white/10 bg-black/20 p-3">

                                <div className="min-w-0">
                                    <p className="text-[10px] uppercase tracking-wider text-gray-500">Pickup time</p>
                                    <p className="mt-1 flex items-center gap-1.5 text-sm text-white">
                                        <MdOutlineAccessTime className="shrink-0 text-gray-400" />
                                        {pickupDate(pickup.pickup_datetime)}
                                    </p>
                                    <p className="mt-0.5 pl-5 text-sm text-gray-300">
                                        {pickupTime(pickup.pickup_datetime)}
                                    </p>
                                    {isNightBefore(pickup.pickup_datetime, eventStart) && (
                                        <span className="mt-2 inline-block rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                                            Night before the trip
                                        </span>
                                    )}
                                </div>

                                <div className="shrink-0 text-right">
                                    <p className="text-[10px] uppercase tracking-wider text-gray-500">Price</p>
                                    <p className="mt-1 text-lg font-semibold text-white">
                                        ₹{Number(pickup.price_per_person || 0).toLocaleString("en-IN")}
                                    </p>
                                    <p className="text-[11px] text-gray-400">per person</p>
                                </div>

                            </div>


                            {!blocked && Number.isInteger(seats) && (
                                <p className={`mt-3 text-sm font-medium ${seats <= 5 ? "text-amber-200" : "text-emerald-300"}`}>
                                    {seats <= 5 && "Only "}{seats} {seats === 1 ? "seat" : "seats"} left from here
                                </p>
                            )}

                            <p className={`mt-3 text-xs ${closed ? "text-gray-400" : "text-amber-200"}`}>
                                {closed ? "Booking closed on" : "Book before"} {closingTime(pickupClosesAt(scheduleData, pickup))}
                            </p>

                            <DiscountList
                                discounts={
                                    pickup.discounts
                                }
                            />


                            <a
                                href={
                                    pickup.address
                                        ?.google_map_url
                                }
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) =>
                                    e.stopPropagation()
                                }
                                className="
                                    inline-flex
                                    items-center
                                    gap-1
                                    mt-4
                                    text-teal-400
                                    text-sm
                                "
                            >
                                <MdOutlineLocationOn />

                                View on Map

                            </a>

                        </div>
                    );
                })}

            </div>

        </div>
    );
}


export default PickupPoints;