import { describePermissions } from "../access";

/** Turns a saved log entry into a plain sentence. Groups match LOG_GROUPS in Backend/logs/api/api.py. */

export function groupOf(action = "") {
  if (action.startsWith("ADMIN_")) return "admins";
  if (action.startsWith("PAYMENT_")) return "payments";
  if (action.startsWith("MAILBOX_")) return "mailbox";
  if (/^(USER|FAVOURITE)_/.test(action)) return "customers";
  if (/^(VENDOR_|PARTNER_DEAL|B2B_)/.test(action)) return "partners";
  if (/^(TAB|GROUP|FILTER_|HERO_|HOME_ARRANGED|PAGE_ARRANGED|SERVICE_|ATTRACTION_)/.test(action)) return "website";
  return "events";
}

export const isFailure = ({ action = "", description = "" }) =>
  action.endsWith("_FAILED") || /^failed to /i.test(description || "") || description === "Payment verification failed";

const q = (name) => (name ? `“${name.trim()}”` : "");
const lower = (text) => text.charAt(0).toLowerCase() + text.slice(1);

/** What happened, as a short phrase that follows the person's name. */
export function whatHappened(log) {
  const t = log.target_name;
  const desc = log.description || "";
  const after = (prefix) => (desc.startsWith(prefix) ? desc.slice(prefix.length).trim() : "");
  const event = q(t) || "an event";

  switch (log.action.replace(/_FAILED$/, "")) {
    case "ADMIN_LOGIN": return "signed in to the admin";
    case "ADMIN_PASSWORD_CHANGED": return "changed their password";
    case "ADMIN_PASSWORD_RESET": return t && t !== log.actor?.name
      ? `reset the password of ${t} with a recovery code`
      : "reset their password with a recovery code (Forgot password)";
    case "ADMIN_CREATED": return `added a new admin: ${t || after("Added admin")}`;
    case "ADMIN_UPDATED": return `changed access for ${t || after("Changed access for") || "an admin"}`;
    case "ADMIN_PASSWORD_SET": return `set a new password for ${t || after("Set a new password for") || "an admin"}`;
    case "ADMIN_DELETED": return `removed the admin ${after("Removed admin") || t || ""}`.trim();

    case "EVENT_CREATED": return `created ${t ? `the event ${q(t)}` : "an event"}`;
    case "EVENT_UPDATED": return `edited ${t ? `the event ${q(t)}` : "an event"}`;
    case "EVENT_DELETED": return `deleted ${t ? `the event ${q(t)}` : "an event"}`;
    case "EVENT_SCHEDULE_CREATED": return `added dates and prices for ${event}`;
    case "EVENT_SCHEDULE_UPDATED": return `changed dates and prices for ${event}`;
    case "EVENT_SCHEDULE_DELETED": return `removed dates and prices${t ? ` for ${q(t)}` : ""}`;
    case "TRIP_SHEET_UPDATED": return `updated the trip details (coordinator, vehicle, pickups) for ${event}`;
    case "BEST_OF_THE_YEAR_CREATED": return `added ${event} to Best of the Year`;
    case "BEST_OF_THE_YEAR_DELETED": return `removed ${event} from Best of the Year`;
    case "UPCOMING_EVENT_CREATED": return `added ${event} to Upcoming Events`;
    case "UPCOMING_EVENT_DELETED": return `removed ${event} from Upcoming Events`;

    case "HERO_CREATED": return `added the banner ${q(t)}`.trim();
    case "HERO_UPDATED": return `edited the banner ${q(t)}`.trim();
    case "HERO_DELETED": return "removed a banner";

    case "PAYMENT_ORDER_CREATED": return "started a payment for a booking";
    case "PAYMENT_VERIFIED": return "completed a payment";

    case "USER_SIGNUP": return "signed up on the website";
    case "USER_LOGIN": return "signed in on the website";
    case "USER_PROFILE_UPDATED": return "updated their profile";
    case "FAVOURITE_ADD":
    case "FAVOURITE_ADDED": return `saved ${event} to favourites`;
    case "FAVOURITE_REMOVE":
    case "FAVOURITE_REMOVED": return `removed ${event} from favourites`;
    case "VENDOR_TRIP_SET": return `saved that ${desc}`; // starts with the vendor's name
    default: return desc ? lower(desc) : log.action.toLowerCase().replaceAll("_", " ");
  }
}

const DO = {
  created: "create", edited: "edit", deleted: "delete", added: "add", removed: "remove", changed: "change", started: "start",
  completed: "complete", saved: "save", updated: "update", set: "set",
};
/** The same for something that didn't work: "edited the event" -> "edit the event". */
export const triedTo = (log) => whatHappened(log).replace(/^failed to /, "").replace(/^\w+/, (word) => DO[word] || word);

/** Extra lines worth showing, e.g. which areas an admin was given. */
export function extraLines(log) {
  const x = log.extra_data || {};
  const lines = [];
  if (Array.isArray(x.permissions)) lines.push(`Can use: ${describePermissions(x.permissions) || "nothing (Settings only)"}`);
  if (x.is_active === false) lines.push("Account turned off");
  if (x.is_active === true) lines.push("Account turned on");
  if (x.name) lines.push(`Name: ${x.name}`);
  return lines;
}
