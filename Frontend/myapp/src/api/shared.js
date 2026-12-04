// Share one request between the parts of a page that need the same data.
// The page starts every request at once; later callers reuse the same answer
// for a short time instead of asking the server again.
const cache = new Map();

export function shared(key, load, maxAgeMs = 60_000) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < maxAgeMs) return hit.promise;
    const promise = load();
    cache.set(key, { at: Date.now(), promise });
    // A failed request is not kept, so the next caller tries again.
    promise.catch(() => cache.delete(key));
    return promise;
}
