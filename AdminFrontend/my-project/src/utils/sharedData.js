import API from "../api";

/*
 * Lists that several admin pages show (events, heroes). The last copy is kept
 * in memory, so going back to a page shows it at once while a fresh copy loads
 * behind it. Pages that change these lists call forget...() after saving.
 */
const store = new Map(); // key -> { data, pending }

function remembered(key) {
    return store.get(key)?.data;
}

function refresh(key, url, params) {
    const entry = store.get(key) || {};
    if (entry.pending) return entry.pending;
    const pending = API.get(url, { params })
        .then(({ data }) => {
            const list = Array.isArray(data) ? data : [];
            store.set(key, { data: list, pending: null });
            return list;
        })
        .catch((error) => {
            store.set(key, { ...store.get(key), pending: null });
            throw error;
        });
    store.set(key, { ...entry, pending });
    return pending;
}

/** Events already loaded in this tab, or undefined. */
export const rememberedEvents = () => remembered("events");
/** A fresh event list (one request even if several pages ask at once). */
export const loadEvents = () => refresh("events", "/events/", { skip: 0, limit: 500 });
/** Every event for the admin Events page, drafts and archived included. */
export const rememberedAllEvents = () => remembered("all-events");
export const loadAllEvents = () => refresh("all-events", "/events/admin/all", { skip: 0, limit: 1000 });
/** Call after creating, editing or deleting an event. */
export const forgetEvents = () => {
    store.delete("events");
    store.delete("all-events");
};

export const rememberedHeroes = () => remembered("heroes");
export const loadHeroes = () => refresh("heroes", "/heroes/", { skip: 0, limit: 200 });
