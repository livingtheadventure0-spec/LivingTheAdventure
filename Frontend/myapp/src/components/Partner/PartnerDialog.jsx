import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { FaTimes } from "react-icons/fa";

export const inputClass = "w-full rounded-lg border border-white/15 bg-black px-4 py-3 text-base text-white outline-none transition-colors placeholder:text-gray-600 focus:border-white/50";
export const primaryClass = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black transition-colors hover:bg-gray-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:opacity-50";
export const quietClass = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-white/15 px-4 py-2.5 text-sm font-medium text-gray-200 transition-colors hover:border-white/40 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:opacity-50";

/** A window over the dashboard: a sheet from the bottom on phones. Esc closes, Tab stays inside. */
export default function PartnerDialog({ title, subtitle, onClose, footer, children }) {
    const titleId = useId();
    const panel = useRef(null);
    const close = useRef(onClose);
    useEffect(() => { close.current = onClose; });

    useEffect(() => {
        const before = document.activeElement;
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        panel.current?.focus();
        const onKey = (event) => {
            if (event.key === "Escape") close.current();
            if (event.key !== "Tab") return;
            const items = [...panel.current.querySelectorAll("a[href], button:not([disabled]), input, textarea, select")];
            const first = items[0];
            const last = items.at(-1);
            if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
                event.preventDefault();
                last?.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first?.focus();
            }
        };
        document.addEventListener("keydown", onKey);
        return () => {
            document.body.style.overflow = overflow;
            document.removeEventListener("keydown", onKey);
            before?.focus?.();
        };
    }, []);

    return createPortal(
        <div
            className="ui-fade fixed inset-0 z-[100] flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-6"
            onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
            <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-white/10 bg-neutral-950 text-white outline-none sm:max-w-lg sm:rounded-2xl">
                <div className="flex items-start justify-between gap-4 border-b border-white/10 px-5 py-4">
                    <div className="min-w-0">
                        <h2 id={titleId} className="text-lg font-semibold leading-snug">{title}</h2>
                        {subtitle && <p className="mt-0.5 break-words text-sm text-gray-400">{subtitle}</p>}
                    </div>
                    <button type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/5 text-gray-300 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60">
                        <FaTimes />
                    </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">{children}</div>
                <div className="flex flex-col-reverse gap-2 border-t border-white/10 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4 sm:flex-row sm:justify-end">{footer}</div>
            </div>
        </div>,
        document.body,
    );
}
