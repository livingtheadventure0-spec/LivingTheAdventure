import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { LuCheck, LuX } from "react-icons/lu";

/*
 * Linear-style filter bar, adapted for the website (dark theme, plain JS).
 * Everything is on the page: no pop-up menus.
 *
 * `views` describes what can be filtered:
 *   [{ key, label, icon, options: [{ value, label, count, icon }] }]
 * `filters` is the user's choice:
 *   [{ key, values: [value, ...], exclude: false }]
 * A filter matches when the item has ANY of its values ("is" / "is any of"),
 * or NONE of them when `exclude` is true ("is not").
 */

const segment = "inline-flex h-9 shrink-0 items-center gap-1.5 bg-white/[0.06] px-2.5 text-[13px] transition-colors";
const pill = "inline-flex h-9 shrink-0 items-center gap-2 rounded-full px-3.5 text-[13px] font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70";
const pillOn = "bg-white text-black shadow-[0_4px_18px_-6px_rgba(255,255,255,0.4)]";
const pillOff = "bg-white/[0.04] text-gray-300 hover:bg-white/[0.09] hover:text-white";

/** Chosen filters, one chip each: [Type | is | value | x]. */
export default function Filters({ views, filters, setFilters }) {
    const update = (key, change) => setFilters((prev) => prev.map((f) => (f.key === key ? { ...f, ...change } : f)));
    const remove = (key) => setFilters((prev) => prev.filter((f) => f.key !== key));

    return (
        <AnimatePresence initial={false}>
            {filters.map((filter) => {
                const view = views.find((v) => v.key === filter.key);
                if (!view || !filter.values.length) return null;
                const chosen = view.options.filter((option) => filter.values.includes(option.value));
                const operator = filter.exclude ? "is not" : chosen.length > 1 ? "is any of" : "is";
                return (
                    <motion.div
                        key={filter.key}
                        layout
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        transition={{ duration: 0.15 }}
                        className="flex items-center gap-px overflow-hidden rounded-full"
                    >
                        <span className={`${segment} pl-3.5 font-medium text-gray-400`}>
                            {view.icon}
                            {view.label}
                        </span>
                        <button
                            type="button"
                            onClick={() => update(filter.key, { exclude: !filter.exclude })}
                            title="Switch between is and is not"
                            className={`${segment} ${filter.exclude ? "text-amber-300" : "text-gray-400"} hover:bg-white/[0.1] hover:text-white`}
                        >
                            {operator}
                        </button>
                        <span className={`${segment} text-gray-100`}>
                            {chosen.slice(0, 3).map((option) => option.icon && <span key={option.value}>{option.icon}</span>)}
                            {chosen.length === 1 ? chosen[0].label : `${chosen.length} selected`}
                        </span>
                        <button
                            type="button"
                            onClick={() => remove(filter.key)}
                            aria-label={`Remove ${view.label} filter`}
                            className={`${segment} pl-2 pr-3 text-gray-500 hover:bg-white/[0.1] hover:text-white`}
                        >
                            <LuX className="text-[13px]" />
                        </button>
                    </motion.div>
                );
            })}
        </AnimatePresence>
    );
}

/** One row of filter types, and below it the choices for the type that is open. */
export function FilterPills({ views, filters, setFilters }) {
    const [openKey, setOpenKey] = useState(null);
    const view = views.find((v) => v.key === openKey) || views[0];
    if (!view) return null;
    const current = filters.find((f) => f.key === view.key);

    const toggle = (value) => setFilters((prev) => {
        const existing = prev.find((f) => f.key === view.key);
        if (!existing) return [...prev, { key: view.key, values: [value], exclude: false }];
        const values = existing.values.includes(value) ? existing.values.filter((v) => v !== value) : [...existing.values, value];
        return values.length ? prev.map((f) => (f.key === view.key ? { ...f, values } : f)) : prev.filter((f) => f.key !== view.key);
    });

    return (
        <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02]">
            {/* Filter types */}
            <div className="-mb-px overflow-x-auto border-b border-white/[0.06] px-2 [scrollbar-width:none]">
                <div className="flex w-max gap-1" role="tablist" aria-label="Filter by">
                    {views.map((v) => {
                        const active = v.key === view.key;
                        const picked = filters.find((f) => f.key === v.key)?.values.length || 0;
                        return (
                            <button
                                key={v.key}
                                type="button"
                                role="tab"
                                aria-selected={active}
                                onClick={() => setOpenKey(v.key)}
                                className={`relative inline-flex h-11 items-center gap-2 px-3 text-[13px] font-medium transition-colors ${active ? "text-white" : "text-gray-500 hover:text-gray-200"}`}
                            >
                                <span className="text-[14px]">{v.icon}</span>
                                {v.label}
                                {picked > 0 && <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-white px-1 text-[10px] font-semibold text-black">{picked}</span>}
                                {active && <motion.span layoutId="filter-tab-line" className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-white" />}
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Choices for the open type */}
            <div className="overflow-x-auto px-3 py-3 [scrollbar-width:none]">
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                        key={view.key}
                        initial={{ opacity: 0, x: 8 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -8 }}
                        transition={{ duration: 0.15 }}
                        className="flex w-max gap-1.5 sm:w-auto sm:flex-wrap"
                        role="group"
                        aria-label={view.label}
                    >
                        {view.options.map((option) => {
                            const on = Boolean(current?.values.includes(option.value));
                            return (
                                <button key={option.value} type="button" aria-pressed={on} onClick={() => toggle(option.value)} className={`${pill} ${on ? pillOn : pillOff}`}>
                                    {on ? <LuCheck className="text-[13px]" /> : option.icon}
                                    {option.label}
                                    <span className={`min-w-[1.25rem] rounded-full px-1.5 text-center text-[11px] leading-5 tabular-nums ${on ? "bg-black/10 text-black/70" : "bg-white/[0.06] text-gray-500"}`}>{option.count}</span>
                                </button>
                            );
                        })}
                    </motion.div>
                </AnimatePresence>
            </div>
        </div>
    );
}
