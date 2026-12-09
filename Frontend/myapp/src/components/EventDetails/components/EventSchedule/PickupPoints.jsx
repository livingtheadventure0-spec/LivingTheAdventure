import {
    MdOutlineAccessTime,
    MdOutlineLocationOn
} from "react-icons/md";

import DiscountList from "./DiscountList.jsx";
import BorderBeam from "../../../ui/border-beam.jsx";


// Pickups often leave the night before the trip day: say so clearly.
function dayBefore(pickupValue, eventStart) {
    const p = new Date(pickupValue);
    const s = new Date(eventStart);
    if (Number.isNaN(p.getTime()) || Number.isNaN(s.getTime())) return false;
    return new Date(p.getFullYear(), p.getMonth(), p.getDate()) < new Date(s.getFullYear(), s.getMonth(), s.getDate());
}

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
    eventStart,
}) {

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

                    const isSelected =
                        selectedPickup?.pickup_uuid ===
                        pickup.pickup_uuid;


                    return (

                        <div
                            key={pickup.pickup_uuid}
                            onClick={() =>
                                onSelectPickup(pickup)
                            }
                            className={`
                                relative
                                cursor-pointer
                                p-6
                                rounded-2xl
                                border
                                transition

                                ${isSelected
                                    ? "bg-white/[0.10] border-white/40"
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
                                    {dayBefore(pickup.pickup_datetime, eventStart) && (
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