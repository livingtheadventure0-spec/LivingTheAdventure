import { FiCheck, FiX } from "react-icons/fi";
import { serviceList } from "../../../../utils/serviceList.js";

function ServiceBox({ title, items, mark }) {
    if (!items.length) return null;
    return (
        <div className="rounded-2xl border border-neutral-800 bg-neutral-900/50 p-6 sm:p-8">
            <h3 className="mb-6 text-2xl font-bold text-white sm:text-3xl">{title}</h3>
            <ul className="space-y-3">
                {items.map((item, i) => (
                    <li key={i} className="flex items-start gap-3 text-neutral-300">
                        <span className="mt-1 shrink-0" aria-hidden="true">{mark}</span>
                        <span className="min-w-0 [overflow-wrap:anywhere]">{item}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

export default function InclusionsExclusions({ event }) {
    const included = serviceList(event.included_services);
    const excluded = serviceList(event.excluded_services);
    if (!included.length && !excluded.length) return null;

    return (
        <section className="bg-[#111111] py-14 sm:py-20">
            <div className="container mx-auto grid gap-6 px-4 sm:px-6 md:grid-cols-2 md:gap-12">
                <ServiceBox title="What's Included" items={included} mark={<FiCheck className="text-green-500" />} />
                <ServiceBox title="What's Not Included" items={excluded} mark={<FiX className="text-red-500" />} />
            </div>
        </section>
    );
}
