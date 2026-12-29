/** Words and colours for an event's type, state and visibility, the same on every admin page. */

const TYPE_LABELS = { trek: "Trek", adventure: "Adventure", trip: "Tour", peak: "Peak", "special event": "Special event", unknown: "Other" };

/** Saved types vary a little ("adventure ", "peek"), so they are tidied before filtering or grouping. */
export function normalizeType(rawType) {
  const type = (rawType || "").trim().toLowerCase();
  if (type === "peek") return "peak";
  if (type === "special_event") return "special event";
  return type || "unknown";
}

export const typeLabel = (type, addedTabs = []) => TYPE_LABELS[normalizeType(type)] || addedTabs.find((tab) => tab.key === type)?.name || type;

export const difficultyOf = (event) => event.adventure_difficulty_level || event.trek_difficulty_level || event.peak_difficulty_level || null;

export const durationText = (event) => (event.duration_days ? `${event.duration_days}D / ${event.duration_nights || 0}N` : "");

/** What customers see on the card: open for booking, running, finished or coming soon. */
export function stateTone(state) {
  const s = (state || "").toLowerCase();
  if (s.includes("launch")) return "green";
  if (s.includes("progress")) return "blue";
  if (s.includes("sold")) return "red";
  return "grey";
}

export const STATUS = { published: { label: "Published", tone: "green" }, draft: { label: "Draft", tone: "amber" }, archived: { label: "Archived", tone: "grey" } };
