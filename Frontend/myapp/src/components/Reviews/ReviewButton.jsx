import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FaCamera, FaCheckCircle, FaClock, FaPen, FaStar, FaTimes } from "react-icons/fa";
import { useAuth } from "../../context/AuthContext";
import { getApiErrorMessage } from "../../api/errors.js";
import { fetchMyReviews, saveReview, uploadReviewPhoto } from "./reviewsApi.js";

/**
 * On a past, paid booking in Profile: "Rate this trip" (or the review's state),
 * opening a form for stars, a few words and up to 6 photos.
 */

const MAX_PHOTOS = 6;
const WORDS = ["", "Not good", "Could be better", "Good", "Very good", "Amazing"];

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
    const fileRef = useRef(null);
    const [rating, setRating] = useState(review?.rating || 0);
    const [hover, setHover] = useState(0);
    const [text, setText] = useState(review?.text || "");
    // { id, key, webp_key, url, uploading, error }
    const [photos, setPhotos] = useState(() => (review?.photos || []).map((p, i) => ({
        id: `old-${i}`, url: p.webp || p.url, ...(review.photo_keys?.[i] || {}),
    })));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const busyUploading = photos.some((p) => p.uploading);

    useEffect(() => {
        const onKey = (e) => { if (e.key === "Escape" && !saving) onClose(); };
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        window.addEventListener("keydown", onKey);
        return () => { document.body.style.overflow = overflow; window.removeEventListener("keydown", onKey); };
    }, [onClose, saving]);

    const addFiles = (files) => {
        const room = MAX_PHOTOS - photos.length;
        const chosen = [...files].filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name)).slice(0, room);
        if (files.length > room) setError(`You can add up to ${MAX_PHOTOS} photos.`);
        chosen.forEach((file) => {
            const id = `${Date.now()}-${Math.random()}`;
            const preview = URL.createObjectURL(file);
            setPhotos((list) => [...list, { id, url: preview, uploading: true }]);
            uploadReviewPhoto(user, file)
                .then((up) => setPhotos((list) => list.map((p) => (p.id === id ? { ...p, key: up.key, webp_key: up.webp_key, uploading: false } : p))))
                .catch((err) => setPhotos((list) => list.map((p) => (p.id === id ? { ...p, uploading: false, error: getApiErrorMessage(err, err.message || "Couldn't add this photo.") } : p))));
        });
    };

    const remove = (id) => setPhotos((list) => list.filter((p) => p.id !== id));

    const submit = async () => {
        setSaving(true);
        setError("");
        try {
            const saved = await saveReview(user, {
                booking_id: booking.booking_id,
                rating,
                text: text.trim() || null,
                photos: photos.filter((p) => p.key && !p.error).map((p) => ({ key: p.key, webp_key: p.webp_key || null })),
            });
            onSaved(saved);
        } catch (err) {
            setError(getApiErrorMessage(err, "Couldn't send your review. Please try again."));
            setSaving(false);
        }
    };

    const shown = hover || rating;
    const failed = photos.filter((p) => p.error);

    return createPortal(
        <div
            className="fixed inset-0 z-[100] flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-6"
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
                    <div>
                        <p className="text-sm text-gray-300">Your rating</p>
                        <div className="mt-2 flex items-center gap-1" role="radiogroup" aria-label="Stars" onMouseLeave={() => setHover(0)}>
                            {[1, 2, 3, 4, 5].map((n) => (
                                <button
                                    key={n}
                                    type="button"
                                    role="radio"
                                    aria-checked={rating === n}
                                    aria-label={`${n} ${n === 1 ? "star" : "stars"}`}
                                    onClick={() => setRating(n)}
                                    onMouseEnter={() => setHover(n)}
                                    className="flex h-11 w-11 items-center justify-center rounded-full transition-transform active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                                >
                                    <FaStar className={`text-[28px] transition-colors ${n <= shown ? "text-amber-300" : "text-white/15"}`} />
                                </button>
                            ))}
                            <span className="ml-2 text-sm font-medium text-amber-200" aria-live="polite">{WORDS[shown]}</span>
                        </div>
                    </div>

                    <label className="block">
                        <span className="text-sm text-gray-300">Tell others about it <span className="text-gray-500">(optional)</span></span>
                        <textarea
                            value={text}
                            onChange={(e) => setText(e.target.value)}
                            maxLength={2000}
                            rows={4}
                            placeholder="What did you love? How were the guides, the food, the views?"
                            className="mt-2 w-full resize-y rounded-xl border border-white/15 bg-black px-4 py-3 text-base text-white outline-none placeholder:text-gray-600 focus:border-white/50"
                        />
                    </label>

                    <div>
                        <p className="text-sm text-gray-300">Trip photos <span className="text-gray-500">(optional, up to {MAX_PHOTOS})</span></p>
                        <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
                            {photos.map((p) => (
                                <div key={p.id} className={`relative aspect-square overflow-hidden rounded-xl bg-white/5 ${p.error ? "ring-2 ring-red-400" : ""}`}>
                                    <img src={p.url} alt="" className={`h-full w-full object-cover ${p.uploading ? "opacity-50" : ""}`} />
                                    {p.uploading && (
                                        <span className="absolute inset-0 flex items-center justify-center">
                                            <span className="h-6 w-6 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-label="Adding photo" />
                                        </span>
                                    )}
                                    <button type="button" onClick={() => remove(p.id)} aria-label="Remove photo" className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-xs text-white">
                                        <FaTimes />
                                    </button>
                                </div>
                            ))}
                            {photos.length < MAX_PHOTOS && (
                                <button
                                    type="button"
                                    onClick={() => fileRef.current?.click()}
                                    className="flex aspect-square flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/20 text-xs text-gray-400 transition-colors hover:border-white/40 hover:text-white"
                                >
                                    <FaCamera className="text-lg" />
                                    Add photos
                                </button>
                            )}
                        </div>
                        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { addFiles(e.target.files || []); e.target.value = ""; }} />
                        {failed.length > 0 && <p className="mt-2 text-xs text-red-300">{failed[0].error} Remove it to continue.</p>}
                    </div>

                    <p className="text-xs leading-relaxed text-gray-500">
                        Your first name and the first letter of your surname are shown with your review. Our team checks each review before it appears on the trip page.
                    </p>
                    {error && <p className="rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-300" role="alert">{error}</p>}
                </div>

                <div className="grid grid-cols-2 gap-2 border-t border-white/10 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4 sm:flex sm:justify-end sm:px-6 sm:pb-5">
                    <button type="button" onClick={onClose} disabled={saving} className="rounded-full border border-white/20 px-5 py-3 text-sm font-semibold text-white hover:bg-white/10">
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={submit}
                        disabled={!rating || saving || busyUploading || failed.length > 0}
                        className="rounded-full bg-white px-6 py-3 text-sm font-semibold text-black transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                        {saving ? "Sending…" : busyUploading ? "Adding photos…" : review ? "Save changes" : "Send review"}
                    </button>
                </div>
            </div>
        </div>,
        document.body,
    );
}
