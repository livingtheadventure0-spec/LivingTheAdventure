// Share one request between the parts of a page that need the same data.
// The page starts every request at once; later callers reuse the same answer
// for a short time instead of asking the server again.
const cache = new Map();

export function shared(key, load, maxAgeMs = 60_000) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < maxAgeMs) return hit.promise;
    const entry = { at: Date.now(), promise: null, value: undefined, done: false };
    entry.promise = load();
    cache.set(key, entry);
    entry.promise.then(
        (value) => { entry.value = value; entry.done = true; },
        // A failed request is not kept, so the next caller tries again.
        () => { if (cache.get(key) === entry) cache.delete(key); },
    );
    return entry.promise;
}

/** The answer already received for this request (so a page can show it at once), or undefined. */
export function peek(key, maxAgeMs = 5 * 60_000) {
    const hit = cache.get(key);
    if (hit?.done && Date.now() - hit.at < maxAgeMs) return hit.value;
    return undefined;
}
