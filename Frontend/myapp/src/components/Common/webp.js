// Lighter WebP copies of event photos (same size, far fewer bytes).
// Remembers each copy's original upload so a photo can switch back to it.
const originals = new Map();

/** The WebP copy if there is one (remembering the original as its backup). */
export function preferWebp(original, webp) {
    if (webp && original) {
        originals.set(webp, original);
        return webp;
    }
    return original || webp || null;
}

/** The original upload behind a WebP link, if this link is a copy. */
export function originalOf(url) {
    return originals.get(url) || null;
}
