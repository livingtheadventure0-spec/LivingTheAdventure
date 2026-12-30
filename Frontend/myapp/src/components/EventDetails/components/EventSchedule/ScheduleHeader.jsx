import { MdOutlineAccessTime, MdOutlinePeople } from 'react-icons/md';
// Worked out from the dates, so a 25–27 Dec trip reads "3 Days" even if the saved number is off.
function days(start, end, saved) {
    const a = new Date(start);
    const b = new Date(end);
    const fromDates = Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())
        ? 0
        : Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000) + 1;
    const n = fromDates > 0 ? fromDates : Number(saved) || 1;
    return `${n} ${n === 1 ? "Day" : "Days"}`;
}

function ScheduleHeader({ start, end, duration, seats }) {
    return (
        <div className="text-center space-y-4 bg-neutral-950">
            <h2 className="text-3xl md:text-4xl font-semibold text-white">
                Event Schedule
            </h2>

            <p className="text-gray-400">
                {new Date(start).toDateString()} → {new Date(end).toDateString()}
            </p>

            <div className="flex justify-center gap-8 mt-6 text-gray-300">
                <span className="flex items-center gap-2">
                    <MdOutlineAccessTime /> {days(start, end, duration)}
                </span>
                <span className="flex items-center gap-2">
                    <MdOutlinePeople />{" "}
                    {seats === null || seats === undefined || seats === ""
                        ? "Seats Available"
                        : Number(seats) <= 0
                        ? <span className="font-medium text-amber-200">Fully booked</span>
                        : `${seats} ${Number(seats) === 1 ? "Seat" : "Seats"} Available`}
                </span>
            </div>
        </div>
    );
}
export default ScheduleHeader;
