import { useState } from "react";
import { getApiErrorMessage } from "../../api/errors.js";

export const MAX_PHOTOS = 6;
export const WORDS = ["", "Not good", "Could be better", "Good", "Very good", "Amazing"];

/**
 * State for the review form (stars, words, photos), shared by the Profile
 * pop-up and the /rate/:token page from the "Rate your trip" email.
 * `save(body)` and `upload(file)` talk to the server.
 */
export default function useReviewForm({ review, initialRating = 0, save, upload, onSaved }) {
    const [rating, setRating] = useState(review?.rating || initialRating || 0);
    const [text, setText] = useState(review?.text || "");
    // { id, key, webp_key, url, uploading, error }
    const [photos, setPhotos] = useState(() => (review?.photos || []).map((p, i) => ({
        id: `old-${i}`, url: p.webp || p.url, ...(review.photo_keys?.[i] || {}),
    })));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const busyUploading = photos.some((p) => p.uploading);
    const failed = photos.filter((p) => p.error);

    const addFiles = (files) => {
        const room = MAX_PHOTOS - photos.length;
        const chosen = [...files].filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name)).slice(0, room);
        if (files.length > room) setError(`You can add up to ${MAX_PHOTOS} photos.`);
        chosen.forEach((file) => {
            const id = `${Date.now()}-${Math.random()}`;
            const preview = URL.createObjectURL(file);
            setPhotos((list) => [...list, { id, url: preview, uploading: true }]);
            upload(file)
                .then((up) => setPhotos((list) => list.map((p) => (p.id === id ? { ...p, key: up.key, webp_key: up.webp_key, uploading: false } : p))))
                .catch((err) => setPhotos((list) => list.map((p) => (p.id === id ? { ...p, uploading: false, error: getApiErrorMessage(err, err.message || "Couldn't add this photo.") } : p))));
        });
    };

    const remove = (id) => setPhotos((list) => list.filter((p) => p.id !== id));

    const submit = async () => {
        setSaving(true);
        setError("");
        try {
            const saved = await save({
                rating,
                text: text.trim() || null,
                photos: photos.filter((p) => p.key && !p.error).map((p) => ({ key: p.key, webp_key: p.webp_key || null })),
            });
            setSaving(false);
            onSaved(saved);
        } catch (err) {
            setError(getApiErrorMessage(err, "Couldn't send your review. Please try again."));
            setSaving(false);
        }
    };

    return {
        rating, setRating, text, setText, photos, addFiles, remove, submit,
        saving, error, busyUploading, failed,
        canSend: Boolean(rating) && !saving && !busyUploading && failed.length === 0,
    };
}

export function sendLabel(form, review) {
    return form.saving ? "Sending…" : form.busyUploading ? "Adding photos…" : review ? "Save changes" : "Send review";
}
