import { useEffect, useMemo, useState } from "react";
import {
    FaCheck,
    FaDownload,
    FaEnvelope,
    FaFacebookF,
    FaLink,
    FaMapMarkerAlt,
    FaShareAlt,
    FaTelegramPlane,
    FaTimes,
    FaWhatsapp,
} from "react-icons/fa";
import { apiUrl } from "../../../api/config.js";

const SITE_URL = "https://www.livingtheadventure.in";

function formatInr(amount) {
    return `₹${Math.round(Number(amount)).toLocaleString("en-IN")}`;
}

function formatDuration(days, nights) {
    const d = Number(days) || 0;
    const n = Number(nights) || 0;
    if (!d && !n) return "";
    if (n) return `${d}D/${n}N`;
    return `${d} ${d === 1 ? "Day" : "Days"}`;
}

/** Soonest future batch date and lowest price, from the schedules the event page already loaded. */
function getNextBatch(schedules) {
    let start = null;
    let price = null;
    for (const item of schedules || []) {
        const data = item?.schedule_data || {};
        const when = new Date(data.basic_details?.start_datetime);
        if (!Number.isNaN(when.getTime()) && (!start || when < start)) start = when;
        for (const pickup of data.pickups || []) {
            const value = Number(pickup?.price_per_person);
            if (value > 0 && (price === null || value < price)) price = value;
        }
    }
    return { start, price };
}

export default function ShareSheet({ event, schedules, onClose }) {
    const [copied, setCopied] = useState(false);
    const [downloading, setDownloading] = useState(false);

    const details = useMemo(() => {
        const title = String(event?.title || "Living The Adventure").trim();
        const location = String(event?.location || "").trim().replace(/\.$/, "");
        const duration = formatDuration(event?.duration_days, event?.duration_nights);
        const { start, price } = getNextBatch(schedules);
        const dateText = start
            ? start.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })
            : "";
        // This link shows a rich preview (poster, name, price) in WhatsApp & co,
        // then opens the event page for people.
        const shareUrl = event?.id
            ? `${SITE_URL}/api/events/share/${encodeURIComponent(event.id)}`
            : window.location.href.split("#")[0];

        const lines = [`🏔️ *${title}*`];
        if (location) lines.push(`📍 ${location}`);
        const when = [dateText && `Next batch: ${dateText}`, duration].filter(Boolean).join(" · ");
        if (when) lines.push(`🗓️ ${when}`);
        if (price) lines.push(`💰 From ${formatInr(price)} per person`);
        lines.push("", `Itinerary & booking 👉 ${shareUrl}`);

        return {
            title,
            location,
            duration,
            dateText,
            price,
            shareUrl,
            message: lines.join("\n"),
            image: event?.poster_horizontal_1_url || event?.cover_image_url || "",
        };
    }, [event, schedules]);

    useEffect(() => {
        const onKeyDown = (e) => {
            if (e.key === "Escape") onClose();
        };
        document.addEventListener("keydown", onKeyDown);
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            document.removeEventListener("keydown", onKeyDown);
            document.body.style.overflow = previousOverflow;
        };
    }, [onClose]);

    useEffect(() => {
        if (!copied) return undefined;
        const timer = window.setTimeout(() => setCopied(false), 2000);
        return () => window.clearTimeout(timer);
    }, [copied]);

    const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

    const nativeShare = async () => {
        try {
            await navigator.share({ title: details.title, text: details.message });
        } catch (error) {
            if (error?.name !== "AbortError") console.warn("Share failed:", error);
        }
    };

    const copyLink = async () => {
        try {
            await navigator.clipboard.writeText(details.shareUrl);
        } catch {
            const input = document.createElement("textarea");
            input.value = details.shareUrl;
            document.body.appendChild(input);
            input.select();
            document.execCommand("copy");
            input.remove();
        }
        setCopied(true);
    };

    const downloadPoster = async () => {
        if (!event?.id) return;
        setDownloading(true);
        try {
            const response = await fetch(apiUrl(`/events/${encodeURIComponent(event.id)}/poster-image`), { cache: "no-store" });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const blob = await response.blob();
            const extension = blob.type.includes("png") ? "png" : blob.type.includes("webp") ? "webp" : "jpg";
            const name = `${details.title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "event"}-poster.${extension}`;
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement("a");
            anchor.href = url;
            anchor.download = name;
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 60000);
        } catch (error) {
            console.warn("Poster download failed, opening it instead:", error);
            if (details.image) window.open(details.image, "_blank", "noopener,noreferrer");
        } finally {
            setDownloading(false);
        }
    };

    const encodedUrl = encodeURIComponent(details.shareUrl);
    const apps = [
        {
            name: "WhatsApp",
            icon: <FaWhatsapp className="h-6 w-6" />,
            color: "bg-[#25D366] text-white",
            href: `https://wa.me/?text=${encodeURIComponent(details.message)}`,
        },
        {
            name: "Facebook",
            icon: <FaFacebookF className="h-5 w-5" />,
            color: "bg-[#1877F2] text-white",
            href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
        },
        {
            name: "Telegram",
            icon: <FaTelegramPlane className="h-5 w-5" />,
            color: "bg-[#229ED9] text-white",
            href: `https://t.me/share/url?url=${encodedUrl}&text=${encodeURIComponent(details.message.replace(/\n*Itinerary & booking 👉 .*$/, ""))}`,
        },
        {
            name: "Email",
            icon: <FaEnvelope className="h-5 w-5" />,
            color: "bg-neutral-700 text-white",
            href: `mailto:?subject=${encodeURIComponent(details.title)}&body=${encodeURIComponent(details.message.replace(/\*/g, ""))}`,
        },
    ];

    const facts = [details.duration, details.price && `From ${formatInr(details.price)}`, details.dateText && `Next batch ${details.dateText}`]
        .filter(Boolean)
        .join(" · ");

    return (
        <div
            className="ui-fade fixed inset-0 z-[100] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="event-share-title"
            onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
            <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-white/10 bg-neutral-950 px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-3 text-white shadow-2xl sm:max-w-md sm:rounded-3xl sm:p-6">
                <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-white/20 sm:hidden" aria-hidden="true" />

                <div className="flex items-center justify-between">
                    <h2 id="event-share-title" className="text-lg font-semibold">Share this adventure</h2>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close share"
                        className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-neutral-300 transition hover:bg-white/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    >
                        <FaTimes />
                    </button>
                </div>

                {/* Preview of the card people will see in the chat */}
                <div className="mt-4 overflow-hidden rounded-2xl border border-white/10 bg-[#1f2c34]">
                    {details.image && (
                        <img src={details.image} alt="" className="aspect-[1200/630] w-full bg-black object-cover" />
                    )}
                    <div className="space-y-1 px-4 py-3">
                        <p className="line-clamp-2 text-[15px] font-semibold leading-snug text-white">{details.title}</p>
                        {facts && <p className="text-[13px] text-neutral-300">{facts}</p>}
                        {details.location && (
                            <p className="flex items-center gap-1.5 truncate text-[13px] text-neutral-400">
                                <FaMapMarkerAlt className="shrink-0 text-[11px]" aria-hidden="true" />
                                <span className="truncate">{details.location}</span>
                            </p>
                        )}
                        <p className="pt-0.5 text-xs text-neutral-500">livingtheadventure.in</p>
                    </div>
                </div>
                <p className="mt-2 text-center text-xs text-neutral-500">This is how the link looks in WhatsApp</p>

                {canNativeShare && (
                    <button
                        type="button"
                        onClick={nativeShare}
                        className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-3.5 text-sm font-semibold text-black transition hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-950"
                    >
                        <FaShareAlt aria-hidden="true" />
                        Share
                    </button>
                )}

                <div className="mt-5 grid grid-cols-5 gap-2">
                    {apps.map((app) => (
                        <a
                            key={app.name}
                            href={app.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group flex flex-col items-center gap-1.5 rounded-2xl py-2 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                        >
                            <span className={`flex h-12 w-12 items-center justify-center rounded-full transition group-hover:scale-105 ${app.color}`}>{app.icon}</span>
                            <span className="text-[11px] text-neutral-300">{app.name}</span>
                        </a>
                    ))}
                    <button
                        type="button"
                        onClick={copyLink}
                        className="group flex flex-col items-center gap-1.5 rounded-2xl py-2 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    >
                        <span className={`flex h-12 w-12 items-center justify-center rounded-full transition group-hover:scale-105 ${copied ? "bg-emerald-500 text-white" : "bg-white/10 text-white"}`}>
                            {copied ? <FaCheck className="h-5 w-5" /> : <FaLink className="h-5 w-5" />}
                        </span>
                        <span className="text-[11px] text-neutral-300" aria-live="polite">{copied ? "Copied!" : "Copy link"}</span>
                    </button>
                </div>

                {details.image && (
                    <button
                        type="button"
                        onClick={downloadPoster}
                        disabled={downloading}
                        className="mt-4 flex w-full items-center justify-center gap-2 rounded-full border border-white/15 px-5 py-3 text-sm font-medium text-neutral-200 transition hover:bg-white/5 disabled:opacity-60"
                    >
                        <FaDownload aria-hidden="true" className="text-xs" />
                        {downloading ? "Preparing poster…" : "Download poster (for Instagram stories)"}
                    </button>
                )}
            </div>
        </div>
    );
}
