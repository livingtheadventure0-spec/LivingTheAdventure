// Lighter WebP copies of event photos (same size, far fewer bytes).
// Remembers the photo behind each copy, so it can switch back to that one.
const originals = new Map();

/** The WebP copy if there is one (remembering the original as its backup). */
export function preferWebp(original, webp) {
    if (webp && original) {
        originals.set(webp, original);
        return webp;
    }
    return original || webp || null;
}

/** The small copy made for posters if there is one, with `photo` (the full-size one) as its backup. */
export function preferSmall(photo, small) {
    if (small && photo) {
        originals.set(small, photo);
        return small;
    }
    return photo;
}

/** The larger photo behind a link, if this link is a copy. */
export function originalOf(url) {
    return originals.get(url) || null;
}
