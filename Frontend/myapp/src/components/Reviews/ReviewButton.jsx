import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import { FaCheckCircle, FaClock, FaPen, FaStar, FaTimes } from "react-icons/fa";
import { useAuth } from "../../context/AuthContext";
import { fetchMyReviews, saveReview, uploadReviewPhoto } from "./reviewsApi.js";
import ReviewFields from "./ReviewFields.jsx";
import useReviewForm, { sendLabel } from "./useReviewForm.js";

/**
 * On a past, paid booking in Profile: "Rate this trip" (or the review's state),
 * opening a form for stars, a few words and up to 6 photos.
 */

const actionClass =
    "inline-flex items-center justify-center gap-2 rounded-full border border-white/15 px-3.5 py-2 text-xs font-medium text-gray-200 transition-colors hover:border-white/40 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60";

export default function ReviewButton({ booking }) {
    const { user } = useAuth();
    const [review, setReview] = useState(undefined); // undefined = loading, null = none yet
    const [open, setOpen] = useState(false);

    useEffect(() => {
        if (!user) return undefined;
        let active = true;
        fetchMyReviews(user)
            .then((map) => { if (active) setReview(map.get(booking.booking_id) || null); })
            .catch(() => { if (active) setReview(null); });
        return () => { active = false; };
    }, [user, booking.booking_id]);

    if (!user || review === undefined) return null;

    return (
        <>
            {review ? (
                <button type="button" onClick={() => setOpen(true)} className={actionClass}>
                    {review.status === "APPROVED"
                        ? <><FaCheckCircle className="text-[11px] text-emerald-400" /> Your review is live</>
                        : review.status === "HIDDEN"
                            ? <><FaPen className="text-[10px]" /> Edit your review</>
                            : <><FaClock className="text-[11px] text-amber-300" /> Review sent · edit</>}
                </button>
            ) : (
                <button
                    type="button"
                    onClick={() => setOpen(true)}
                    className="inline-flex items-center justify-center gap-2 rounded-full bg-amber-300 px-4 py-2 text-xs font-semibold text-black transition-colors hover:bg-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"
                >
                    <FaStar className="text-[11px]" /> Rate this trip
                </button>
            )}
            {open && (
                <ReviewDialog
                    booking={booking}
                    review={review}
                    user={user}
                    onClose={() => setOpen(false)}
                    onSaved={(saved) => { setReview(saved); setOpen(false); fetchMyReviews(user, true).catch(() => {}); }}
                />
            )}
        </>
    );
}

function ReviewDialog({ booking, review, user, onClose, onSaved }) {
    const titleId = useId();
    const form = useReviewForm({
        review,
        save: (body) => saveReview(user, { booking_id: booking.booking_id, ...body }),
        upload: (file) => uploadReviewPhoto(user, file),
        onSaved,
    });
    const { saving } = form;

    useEffect(() => {
        const onKey = (e) => { if (e.key === "Escape" && !saving) onClose(); };
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        window.addEventListener("keydown", onKey);
        return () => { document.body.style.overflow = overflow; window.removeEventListener("keydown", onKey); };
    }, [onClose, saving]);

    return createPortal(
        <div
            className="ui-fade fixed inset-0 z-[100] flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-6"
            onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) onClose(); }}
        >
            <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-neutral-950 text-white sm:max-w-lg sm:rounded-3xl">
                <div className="flex items-start justify-between gap-4 border-b border-white/10 px-5 pb-4 pt-5 sm:px-6">
                    <div className="min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-300">{review ? "Edit your review" : "How was your trip?"}</p>
                        <h2 id={titleId} className="mt-1 text-lg font-semibold leading-snug">{booking.event_title || "Your trip"}</h2>
                    </div>
                    <button type="button" onClick={onClose} disabled={saving} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/5 text-gray-300 hover:bg-white/10">
                        <FaTimes />
                    </button>
                </div>

                <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-6">
                    <ReviewFields form={form} />
                </div>

                <div className="grid grid-cols-2 gap-2 border-t border-white/10 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4 sm:flex sm:justify-end sm:px-6 sm:pb-5">
                    <button type="button" onClick={onClose} disabled={saving} className="rounded-full border border-white/20 px-5 py-3 text-sm font-semibold text-white hover:bg-white/10">
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={form.submit}
                        disabled={!form.canSend}
                        className="rounded-full bg-white px-6 py-3 text-sm font-semibold text-black transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                        {sendLabel(form, review)}
                    </button>
                </div>
            </div>
        </div>,
        document.body,
    );
}
