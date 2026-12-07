import { useRef, useState } from "react";
import { FaCamera, FaStar, FaTimes } from "react-icons/fa";
import { MAX_PHOTOS, WORDS } from "./useReviewForm.js";

/** Stars, a few words and photos. `form` comes from useReviewForm(). */
export default function ReviewFields({ form }) {
    const fileRef = useRef(null);
    const [hover, setHover] = useState(0);
    const { rating, setRating, text, setText, photos, addFiles, remove, failed, error } = form;
    const shown = hover || rating;

    return (
        <>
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
                    placeholder="What did you love? How were the coordinators, the food, the views?"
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
        </>
    );
}
