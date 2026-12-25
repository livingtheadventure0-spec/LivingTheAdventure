// What a guest picked before signing in to pay, so they come back to the same step.
// Kept only in this browser tab, for as long as signing in could take.
const KEY = "lta-booking-draft";
const KEEP_MS = 30 * 60 * 1000;

export function saveDraft(draft) {
    try { sessionStorage.setItem(KEY, JSON.stringify({ ...draft, at: Date.now() })); } catch { /* private mode: they pick again */ }
}

/** The saved choices for this departure date, or null. */
export function readDraft(scheduleId) {
    try {
        const draft = JSON.parse(sessionStorage.getItem(KEY) || "null");
        return draft && scheduleId && draft.schedule_id === scheduleId && Date.now() - draft.at < KEEP_MS ? draft : null;
    } catch {
        return null;
    }
}

export function clearDraft() {
    try { sessionStorage.removeItem(KEY); } catch { /* nothing saved */ }
}

/** This trip page's address with the chosen date in it: the page opens on that date's booking. */
export function addressWithDate(scheduleId) {
    const params = new URLSearchParams(window.location.search);
    if (scheduleId) params.set("date", scheduleId);
    const query = params.toString();
    return window.location.pathname + (query ? `?${query}` : "");
}
