import { useEffect, useRef, useState } from "react";
import { FaRegStickyNote } from "react-icons/fa";
import { FiChevronDown, FiInfo, FiPackage, FiShield, FiXCircle } from "react-icons/fi";

const COLLAPSED_HEIGHT = 288; // px, about 10 lines

const policySections = [
    {
        key: "things_to_carry_text",
        title: "Things to Carry",
        description: "Pack the essentials for a comfortable trip.",
        icon: <FiPackage aria-hidden="true" className="h-5 w-5" />,
    },
    {
        key: "safety_guidelines_text",
        title: "Safety Guidelines",
        description: "Keep these important safety notes in mind.",
        icon: <FiShield aria-hidden="true" className="h-5 w-5" />,
    },
    {
        key: "cancellation_policy_text",
        title: "Cancellation Policy",
        description: "Review the terms before confirming your booking.",
        icon: <FiXCircle aria-hidden="true" className="h-5 w-5" />,
    },
];

/** `important`: the trip's own note. It stands alone above the section, across the whole width. */
function PolicyCard({ title, description, icon, important, children }) {
    const Heading = important ? "h2" : "h3";
    const bodyRef = useRef(null);
    const [expanded, setExpanded] = useState(false);
    const [overflows, setOverflows] = useState(false);

    useEffect(() => {
        const el = bodyRef.current;
        if (!el) return undefined;
        const measure = () => setOverflows(el.scrollHeight > COLLAPSED_HEIGHT + 24);
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => observer.disconnect();
    }, [children]);

    if (!children || (typeof children === "string" && !children.trim())) {
        return null;
    }

    const collapsed = overflows && !expanded;

    return (
        <article className={`group flex h-full flex-col items-start rounded-2xl border bg-neutral-900/70 p-5 transition-colors duration-200 hover:bg-neutral-900 sm:p-6 ${important ? "border-amber-400/30 hover:border-amber-400/50" : "border-white/10 hover:border-white/20"}`}>
            <div className="mb-5 flex items-start gap-4">
                <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${important ? "border-amber-400/30 bg-amber-400/10 text-amber-300" : "border-white/10 bg-white/[0.06] text-white"}`}>
                    {icon}
                </div>
                <div className="min-w-0">
                    <Heading className={`text-base font-semibold sm:text-lg ${important ? "text-amber-300" : "text-white"}`}>{title}</Heading>
                    <p className="mt-1 text-xs leading-5 text-neutral-400 sm:text-sm">{description}</p>
                </div>
            </div>
            <div className="relative w-full">
                <div
                    ref={bodyRef}
                    className={`overflow-hidden whitespace-pre-line break-words text-sm leading-7 text-neutral-300 sm:text-[15px] ${important ? "max-w-[85ch]" : ""}`}
                    style={collapsed ? { maxHeight: COLLAPSED_HEIGHT } : undefined}
                >
                    {children}
                </div>
                {collapsed && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-neutral-900 to-transparent" />
                )}
            </div>
            {overflows && (
                <button
                    type="button"
                    onClick={() => setExpanded((v) => !v)}
                    aria-expanded={expanded}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-white/15 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
                >
                    {expanded ? "Show less" : "Read more"}
                    <FiChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`} />
                </button>
            )}
        </article>
    );
}

const filled = (value) => typeof value === "string" ? value.trim().length > 0 : Boolean(value);

export default function Policy({ event }) {
    const note = event?.general_note;
    const visibleSections = policySections.filter(({ key }) => filled(event?.[key]));

    return (
        <>
            {filled(note) && (
                <section className="border-t border-white/[0.06] bg-[#0a0a0a] py-10 sm:py-14">
                    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                        <PolicyCard
                            important
                            title="Please note"
                            description="Read this first. It is about the whole trip."
                            icon={<FaRegStickyNote aria-hidden="true" className="h-5 w-5" />}
                        >
                            {note}
                        </PolicyCard>
                    </div>
                </section>
            )}
            {visibleSections.length > 0 && <GoodToKnow event={event} sections={visibleSections} />}
        </>
    );
}

function GoodToKnow({ event, sections }) {
    return (
        <section className="border-t border-white/[0.06] bg-[#0a0a0a] py-14 sm:py-20">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className="mx-auto mb-8 max-w-2xl text-center sm:mb-12">
                    <p className="mb-3 text-xs font-semibold uppercase tracking-[0.22em] text-neutral-400">
                        Before you book
                    </p>
                    <div className="flex items-center justify-center gap-2">
                        <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl lg:text-4xl">
                            Good to know
                        </h2>
                        <span className="group relative inline-flex shrink-0">
                            <button
                                type="button"
                                aria-label="Information about event policies"
                                aria-describedby="event-policy-agreement-tooltip"
                                className="inline-flex h-5 w-5 items-center justify-center rounded-full text-neutral-400 transition-colors hover:text-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a0a0a]"
                            >
                                <FiInfo aria-hidden="true" className="h-4 w-4" />
                            </button>
                            <span
                                id="event-policy-agreement-tooltip"
                                role="tooltip"
                                className="pointer-events-none fixed inset-x-4 bottom-24 z-[60] rounded-lg sm:absolute sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-full sm:z-20 sm:mt-2 sm:-translate-x-1/2 border border-white/10 bg-neutral-900 px-3 py-2 text-left text-xs font-normal leading-5 text-neutral-200 opacity-0 shadow-xl transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100 sm:w-72"
                            >
                                By continuing with your booking, you acknowledge that you’ve read and agree to the event policies below.
                            </span>
                        </span>
                    </div>
                    <p className="mt-3 text-sm leading-6 text-neutral-400 sm:text-base">
                        A few important details to help you prepare and book with confidence.
                    </p>
                </div>

                <div className={`grid grid-cols-1 items-stretch gap-4 md:gap-5 ${sections.length > 1 ? "md:grid-cols-2" : ""} ${sections.length === 3 ? "xl:grid-cols-3" : ""}`}>
                    {sections.map(({ key, title, description, icon }) => (
                        <PolicyCard
                            key={key}
                            title={title}
                            description={description}
                            icon={icon}
                        >
                            {event[key]}
                        </PolicyCard>
                    ))}
                </div>
            </div>
        </section>
    );
}
