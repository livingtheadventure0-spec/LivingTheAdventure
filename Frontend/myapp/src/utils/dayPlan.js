// Names for the days of a plan. Most treks start with the pickup the night before,
// so the first part is "Night before the trek" and the trek day itself is Day 1.
// The same rule is in AdminFrontend/my-project/src/utils/dayPlan.js and Backend/seo/body.py.

const WORDS = { trek: "trek", adventure: "adventure", peak: "expedition" };

/**
 * The team's own choice (night_before on the first day) counts first. Without it:
 * a plan with one part more than the event's number of days starts the night before.
 * Tours and peak expeditions always start on Day 1 unless the team says otherwise.
 */
export function startsNightBefore(days, event, mainDays = days) {
    if (!days || days.length < 2) return false;
    const chosen = days[0]?.night_before ?? mainDays?.[0]?.night_before;
    if (typeof chosen === "boolean") return chosen;
    const count = Number(event?.duration_days);
    return !["trip", "peak"].includes(event?.event_type) && count > 0 && days.length === count + 1;
}

export const nightLabel = (event) => `Night before the ${WORDS[event?.event_type] || "trip"}`;

export const dayLabel = (index, nightBefore, event) =>
    nightBefore ? (index === 0 ? nightLabel(event) : `Day ${index}`) : `Day ${index + 1}`;

/** "Day 0: Night Departure" -> "Night Departure": the label already says which day it is. */
export const dayTitle = (title) =>
    String(title || "").trim().replace(/^day\s*\d+\s*(?:[:\-–]\s*|(?=\()|$)/i, "").replace(/^\((.*)\)$/, "$1");
