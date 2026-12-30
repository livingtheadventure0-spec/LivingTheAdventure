import { dayLabel, nightLabel, startsNightBefore } from "../utils/dayPlan";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import API from "../api";
import { forgetEvents } from "../utils/sharedData";
import { errorText } from "../components/adminUi";
import { Loading, Page, Problem } from "../components/page";
import { useFieldId } from "../components/fieldId";
import ImageUploadField from "./Imageuploadfield";
import GalleryUploadField from "./Galleryuploadfield";
import TagListInput from "./Taglistinput";
import NoteInput from "./NoteInput";
import TitleArtPicker from "./TitleArtPicker";
import { EMPTY_TITLE_ART, titleArtToSave } from "./titleArt";
import WebsiteFiltersPicker from "./WebsiteFiltersPicker";
import GroupsPicker from "./GroupsPicker";
import { useAddedTabs } from "../Tabs/tabOptions";

const DIFFICULTY_OPTIONS = ["Easy", "Moderate", "Difficult", "Strenuous", "Extreme"];
const STATE_SUGGESTIONS = ["Upcoming", "Launched Now!", "In Progress", "Completed", "Sold Out"];
const LABEL_SUGGESTIONS = [
    "Trek",
    "Adventure Activity",
    // UI copy change: show "Tour" to admins; keep the underlying event type as "trip".
    "Tour",
    "Special Event",
    "Best Of The Year",
    "Popular",
    "Peak Expedition",
];

const createEmptyItineraryDay = (day = 1) => ({ day, title: "", description: "", note: "" });

function parseItinerary(value) {
    if (!value || typeof value !== "string") return [createEmptyItineraryDay()];
    try {
        const parsed = JSON.parse(value);
        if (Array.isArray(parsed)) return parsed.map((item, index) => ({ ...createEmptyItineraryDay(index + 1), ...item, day: index + 1 }));
    } catch {
        // Preserve older plain-text itinerary content for editing.
    }
    return value.split(/[;\n]+/).map((title) => title.trim()).filter(Boolean).map((title, index) => ({ ...createEmptyItineraryDay(index + 1), title }));
}
const EMPTY_FORM = {
    title: "",
    event_type: "",
    adventure_activity_category: "",
    activity_types: [],
    filter_tags: [],
    adventure_difficulty_level: "",
    trek_difficulty_level: "",
    peak_difficulty_level: "",
    peak_group_type: "",
    age_requirement: "",
    fitness_requirement: "",
    location: "",
    duration_days: "",
    duration_nights: "",
    short_description: "",
    itinerary: [createEmptyItineraryDay()],
    highlights: [],
    cover_image_url: "",
    poster_horizontal_1_url: "",
    poster_horizontal_2_url: "",
    poster_vertical_3_url: "",
    gallery_image_urls: [],
    promo_video_url: "",
    title_art: EMPTY_TITLE_ART,
    max_participants_allowed: "",
    included_services: [],
    excluded_services: [],
    safety_guidelines_text: "",
    cancellation_policy_text: "",
    things_to_carry_text: "",
    general_note: "",
    seo_tags: [],
    seo_title: "",
    seo_description: "",
    status: "draft",
    state: "",
    label: "",
};

function getAuthHeaders() {
    const token = localStorage.getItem("admin_token");
    return token ? { token } : {};
}

// Backend URL fields (HttpUrl-typed) reject "" as invalid — they need to be
// either a real URL or absent entirely, so blanks get converted to null.
const NULLABLE_IF_BLANK_FIELDS = [
    "adventure_activity_category",
    "adventure_difficulty_level",
    "trek_difficulty_level",
    "peak_difficulty_level",
    "peak_group_type",
    "state",
    "label",
    "cover_image_url",
    "poster_horizontal_1_url",
    "poster_horizontal_2_url",
    "poster_vertical_3_url",
    "promo_video_url",
];

// ---- Plain-language guide: what each choice does on the website ----------

// Event type decides which website page lists the event (stored values unchanged).
const EVENT_TYPE_CHOICES = [
    { value: "trek", label: "Trek", where: "Treks page", defaultLabel: "Trek" },
    { value: "trip", label: "Tour", where: "Tours page", defaultLabel: "Tour" },
    { value: "adventure", label: "Adventure activity", where: "Adventure page", defaultLabel: "Adventure Activity" },
    { value: "peak", label: "Peak expedition", where: "Peak Expedition page", defaultLabel: "Peak Expedition" },
    { value: "special_event", label: "Special event", where: "Special events page", defaultLabel: "Special Event" },
];

// Which difficulty field the website shows for each event type.
const DIFFICULTY_FIELD_BY_TYPE = {
    trek: "trek_difficulty_level",
    adventure: "adventure_difficulty_level",
    peak: "peak_difficulty_level",
};

const STATUS_CHOICES = [
    { value: "draft", label: "Draft", hint: "Hidden. Only admins can see it." },
    { value: "published", label: "Published", hint: "Live on the website." },
    { value: "archived", label: "Archived", hint: "Hidden. Kept for records." },
];

const STEPS = ["Basics", "Where it shows", "Details", "Photos", "Day plan", "Included", "Rules", "Google"];
const jump = (step) => (event) => {
    event.preventDefault();
    const box = document.getElementById(`step-${step}`);
    if (box?.tagName === "DETAILS") box.open = true;
    box?.scrollIntoView({ behavior: "smooth", block: "start" });
};

function Section({ step, title, description, children, optional }) {
    return (
        <section id={`step-${step}`} className="mb-5 scroll-mt-20 rounded-2xl border border-[#E3E8F0] bg-white p-4 sm:p-6">
            <div className="mb-5 flex items-start gap-3">
                {step && (
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EAF0FB] text-sm font-semibold text-[#0F3D91]">
                        {step}
                    </span>
                )}
                <div>
                    <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold tracking-tight text-[#0F172A]">
                        {title}
                        {optional && (
                            <span className="rounded-full bg-[#F3F6FB] px-2 py-0.5 text-[11px] font-medium text-[#5B6475]">Optional</span>
                        )}
                    </h2>
                    {description && <p className="mt-0.5 text-sm text-[#5B6475]">{description}</p>}
                </div>
            </div>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">{children}</div>
        </section>
    );
}

function Field({ label, hint, required, full, children }) {
    const [id, inside] = useFieldId(children);
    return (
        <div className={full ? "md:col-span-2" : ""}>
            {label && (
                <label htmlFor={id} className="mb-2 block text-sm font-medium text-[#0F172A]">
                    {label}
                    {required && <span className="ml-0.5 text-[#B42318]">*</span>}
                </label>
            )}
            {inside}
            {hint && <p className="mt-1.5 text-xs leading-5 text-[#5B6475]">{hint}</p>}
        </div>
    );
}

// Quick-pick buttons under a text box: one tap fills the box, typing still works.
function QuickPicks({ options, value, onPick }) {
    // Keep a saved value visible even when it isn't one of the usual options.
    const current = (value || "").trim();
    const all = current && !options.some((option) => option.toLowerCase() === current.toLowerCase())
        ? [...options, current]
        : options;
    return (
        <div className="mt-2 flex flex-wrap gap-1.5">
            {all.map((option) => {
                const active = (value || "").trim().toLowerCase() === option.toLowerCase();
                return (
                    <button
                        key={option}
                        type="button"
                        onClick={() => onPick(option)}
                        className={`rounded-full border px-3 py-2 text-xs font-medium transition-colors ${active
                            ? "border-[#0F3D91] bg-[#0F3D91] text-white"
                            : "border-[#E3E8F0] bg-white text-[#334155] hover:border-[#1E4FB4] hover:text-[#0F3D91]"}`}
                    >
                        {option}
                    </button>
                );
            })}
        </div>
    );
}

// Upload box with a line saying where the picture is used on the website.
function MediaField({ hint, ...props }) {
    return (
        <div className="min-w-0">
            <ImageUploadField {...props} />
            {hint && <p className="mt-1.5 text-xs leading-5 text-[#5B6475]">{hint}</p>}
        </div>
    );
}

const inputClass =
    "w-full rounded-xl border border-[#E3E8F0] bg-white px-3.5 py-2.5 text-base text-[#0F172A] sm:text-sm placeholder:text-[#5B6475] outline-none transition focus:border-[#1E4FB4] focus:ring-4 focus:ring-[#1E4FB4]/10";
const textareaClass = inputClass + " resize-y min-h-[96px]";

export default function CreateEventPage() {
    const { eventId } = useParams();
    const isEditing = Boolean(eventId);
    const [form, setForm] = useState(EMPTY_FORM);
    const [eventRecordId, setEventRecordId] = useState(null);
    const [groupChanges, setGroupChanges] = useState({}); // ticks changed under "Your groups"
    const [loadingEvent, setLoadingEvent] = useState(Boolean(eventId));
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const addedTabs = useAddedTabs();
    const [params] = useSearchParams();
    const startType = params.get("type"); // from "Add an event" in the Tab manager
    const navigate = useNavigate();

    useEffect(() => {
        if (!eventId) return undefined;

        let cancelled = false;

        async function loadEvent() {
            setLoadingEvent(true);
            setError("");

            try {
                const response = await API.get(`/events/admin/by-uuid/${eventId}`);
                const event = response.data;

                if (cancelled) return;

                setEventRecordId(event.id);
                setForm({
                    ...EMPTY_FORM,
                    ...event,
                    itinerary: parseItinerary(event.itinerary),
                    age_requirement: event.age_requirement ?? "",
                    duration_days: event.duration_days ?? "",
                    duration_nights: event.duration_nights ?? "",
                    max_participants_allowed: event.max_participants_allowed ?? "",
                    highlights: event.highlights || [],
                    gallery_image_urls: event.gallery_image_urls || [],
                    included_services: event.included_services || [],
                    excluded_services: event.excluded_services || [],
                    seo_tags: event.seo_tags || [],
                    activity_types: event.activity_types || [],
                    filter_tags: event.filter_tags || [],
                    cover_image_url: event.cover_image_url || "",
                    poster_horizontal_1_url: event.poster_horizontal_1_url || "",
                    poster_horizontal_2_url: event.poster_horizontal_2_url || "",
                    poster_vertical_3_url: event.poster_vertical_3_url || "",
                    promo_video_url: event.promo_video_url || "",
                    title_art: { ...EMPTY_TITLE_ART, ...event.title_art, url: event.title_art?.url || "" },
                });
            } catch (loadError) {
                if (!cancelled) {
                    setError(
                        loadError.response?.data?.detail ||
                        loadError.response?.data?.message ||
                        "Couldn't load this event for editing."
                    );
                }
            } finally {
                if (!cancelled) setLoadingEvent(false);
            }
        }

        loadEvent();

        return () => {
            cancelled = true;
        };
    }, [eventId]);

    useEffect(() => {
        const tab = addedTabs.find((item) => item.key === startType);
        if (eventId || !tab) return;
        setForm((current) => (current.event_type ? current : { ...current, event_type: tab.key, label: current.label || tab.name }));
    }, [eventId, addedTabs, startType]);

    const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
    const setList = (key) => (values) => setForm((f) => ({ ...f, [key]: values }));
    const setUrl = (key) => (url) => setForm((f) => ({ ...f, [key]: url }));
    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");
        if (!form.event_type) {
            setError("Choose an event type in step 1, so the website knows which page to list it on.");
            document.getElementById("step-1")?.scrollIntoView({ behavior: "smooth", block: "start" });
            return;
        }
        if (form.title_art.show === "image" && !form.title_art.url) {
            setError("You chose to show the name as a PNG picture. Upload the PNG in step 4, or choose Text.");
            document.getElementById("step-4")?.scrollIntoView({ behavior: "smooth", block: "start" });
            return;
        }
        setSubmitting(true);

        const payload = {
            ...form,
            title_art: titleArtToSave(form.title_art),
            itinerary: JSON.stringify(form.itinerary.map((day, index) => ({ day: index + 1, title: day.title.trim(), description: day.description.trim(), note: String(day.note || "").trim(), ...(index === 0 && typeof day.night_before === "boolean" ? { night_before: day.night_before } : {}) })).filter((day) => day.title || day.description || day.note)),
            age_requirement: Number(form.age_requirement) || 0,
            duration_days: Number(form.duration_days) || 0,
            duration_nights: Number(form.duration_nights) || 0,
            max_participants_allowed: Number(form.max_participants_allowed) || 0,
            gallery_image_urls: (form.gallery_image_urls || []).filter(
                (u) => typeof u === "string" && u.trim().length > 0
            ),
        };

        NULLABLE_IF_BLANK_FIELDS.forEach((key) => {
            if (!payload[key] || (typeof payload[key] === "string" && payload[key].trim() === "")) {
                payload[key] = null;
            }
        });
        try {
            const config = { headers: getAuthHeaders() };
            const res = isEditing
                ? await API.put(`/events/${eventRecordId}`, payload, config)
                : await API.post("/events/", payload, config);
            const saved = res.data;
            forgetEvents(); // the event list must show this change

            const savedId = saved?.id ?? eventRecordId;
            const ticks = await Promise.allSettled(Object.entries(groupChanges).map(([id, inside]) => API.put(`/groups/${id}/events/${savedId}`, { inside })));
            if (ticks.some((tick) => tick.status === "rejected")) window.alert("The event is saved, but its groups couldn't be changed. Please tick them again in the Tabs & banners.");

            navigate(
                saved?.event_id
                    ? `/admin/events/${saved.event_id}`
                    : "/admin/home",
                { replace: true }
            );
        } catch (err) {
            setError(errorText(err, "Couldn't save the event. Check the boxes marked * and try again."));
            setSubmitting(false);
        }
    };

    const typeChoices = [
        ...EVENT_TYPE_CHOICES,
        ...addedTabs.map((tab) => ({ value: tab.key, label: tab.name, where: `${tab.name} page`, defaultLabel: tab.name })),
    ];
    const typeChoice = typeChoices.find((choice) => choice.value === form.event_type);
    // Events of an added tab keep their difficulty in the adventure field.
    const difficultyField = DIFFICULTY_FIELD_BY_TYPE[form.event_type]
        || (addedTabs.some((tab) => tab.key === form.event_type) ? "adventure_difficulty_level" : undefined);
    const homeRowSuggestions = LABEL_SUGGESTIONS.includes(typeChoice?.defaultLabel) || !typeChoice
        ? LABEL_SUGGESTIONS
        : [typeChoice.defaultLabel, ...LABEL_SUGGESTIONS];

    // Choosing a type also fills the home page row name.
    // Changing the type moves it to that type's row too, unless another row name was typed.
    const chooseType = (value) => setForm((current) => {
        const choice = typeChoices.find((item) => item.value === value);
        const usual = typeChoices.find((item) => item.value === current.event_type)?.defaultLabel;
        const label = current.label?.trim();
        return {
            ...current,
            event_type: value,
            label: label && label !== usual ? current.label : (choice?.defaultLabel || current.label),
        };
    });
    const pick = (key) => (value) => setForm((current) => ({ ...current, [key]: value }));

    const nightBefore = startsNightBefore(form.itinerary, form);
    const updateDay = (index, key, value) => setForm((current) => ({
        ...current,
        itinerary: current.itinerary.map((item, i) => (i === index ? { ...item, [key]: value } : item)),
    }));

    const backTo = isEditing ? `/admin/events/${eventId}` : "/admin/home";
    const back = <Link to={backTo} className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-[#1E4FB4] hover:underline"><ArrowLeft size={16} aria-hidden="true" /> {isEditing ? "Back to the event" : "All events"}</Link>;

    return (
        <Page title={isEditing ? "Edit event" : "New event"} narrow back={back}
            text={isEditing ? form.title || "Loading…" : "Fill the steps from top to bottom. You add dates and prices after saving, on the event's own page."}>
                {loadingEvent || (isEditing && !eventRecordId) ? <Problem>{error}</Problem> : (
                    <nav aria-label="Steps" className="mb-5 flex flex-wrap gap-2">
                        {STEPS.map((name, i) => <a key={name} href={`#step-${i + 1}`} onClick={jump(i + 1)} className="inline-flex h-9 items-center rounded-xl border border-[#E3E8F0] bg-white px-3 text-sm font-medium text-[#334155] hover:bg-[#F8FAFD]">{i + 1}. {name}</a>)}
                    </nav>
                )}

                {loadingEvent ? <Loading /> : isEditing && !eventRecordId ? null : (
                <form onSubmit={handleSubmit}>
                    {/* 1. Basics */}
                    <Section step="1" title="Basics" description="What the event is. This decides which website page lists it.">
                        <Field label="Event type" required full hint={typeChoice ? `Will be listed on the ${typeChoice.where}.` : "Choose one. The event is listed on that page of the website."}>
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" role="radiogroup" aria-label="Event type">
                                {typeChoices.map((choice) => {
                                    const active = form.event_type === choice.value;
                                    return (
                                        <button
                                            key={choice.value}
                                            type="button"
                                            role="radio"
                                            aria-checked={active}
                                            onClick={() => chooseType(choice.value)}
                                            className={`rounded-2xl border px-3 py-3 text-left transition-colors ${active
                                                ? "border-[#0F3D91] bg-[#0F3D91] text-white shadow-sm"
                                                : "border-[#E3E8F0] bg-white text-[#0F172A] hover:border-[#1E4FB4]"}`}
                                        >
                                            <span className="block text-sm font-semibold">{choice.label}</span>
                                            <span className={`block text-[11px] ${active ? "text-white/75" : "text-[#5B6475]"}`}>{choice.where}</span>
                                        </button>
                                    );
                                })}
                            </div>
                            {form.event_type && !typeChoice && (
                                <p className="mt-2 text-xs text-[#B42318]">
                                    Saved type "{form.event_type}" isn't one of these tabs, so the website may not list it. Pick one above.
                                </p>
                            )}
                        </Field>

                        <Field label="Event name" required full hint="Shown as the big title on the event page and on cards.">
                            <input
                                required
                                value={form.title}
                                onChange={set("title")}
                                placeholder="Kudremukh Trek – The Green Paradise"
                                className={inputClass}
                            />
                        </Field>

                        <Field label="Location" required full hint="Village or base, district, state. Shown on cards, the event page and tickets.">
                            <input
                                required
                                value={form.location}
                                onChange={set("location")}
                                placeholder="Kudremukh National Park, Chikmagalur, Karnataka"
                                className={inputClass}
                            />
                        </Field>

                        <Field label="Short description" full hint="2–3 lines under the title on the event page and in link previews (WhatsApp, Google).">
                            <textarea
                                value={form.short_description}
                                onChange={set("short_description")}
                                placeholder="A one-day monsoon trek through green meadows to the 3rd highest peak in Karnataka."
                                className={textareaClass}
                            />
                        </Field>
                    </Section>

                    {/* 2. Where it appears */}
                    <Section step="2" title="Where it appears" description="Whether people can see it, and which row it sits in.">
                        <Field label="Visibility" full>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Visibility">
                                {STATUS_CHOICES.map((choice) => {
                                    const active = form.status === choice.value;
                                    return (
                                        <button
                                            key={choice.value}
                                            type="button"
                                            role="radio"
                                            aria-checked={active}
                                            onClick={() => pick("status")(choice.value)}
                                            className={`rounded-2xl border px-3.5 py-3 text-left transition-colors ${active
                                                ? "border-[#0F3D91] bg-[#EAF0FB]"
                                                : "border-[#E3E8F0] bg-white hover:border-[#1E4FB4]"}`}
                                        >
                                            <span className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
                                                <span className={`h-2.5 w-2.5 rounded-full ${choice.value === "published" ? "bg-[#15803D]" : "bg-[#94A3B8]"}`} />
                                                {choice.label}
                                            </span>
                                            <span className="mt-0.5 block text-xs text-[#5B6475]">{choice.hint}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </Field>

                        <Field label="Home page row" hint="The row title on the home page. Events with the same name are shown together.">
                            <input
                                value={form.label}
                                onChange={set("label")}
                                placeholder="Trek"
                                className={inputClass}
                            />
                            <QuickPicks options={homeRowSuggestions} value={form.label} onPick={pick("label")} />
                        </Field>

                        <Field label="Status badge & page row" hint="Shown as the badge on cards, and the row title on the event's category page.">
                            <input
                                value={form.state}
                                onChange={set("state")}
                                placeholder="Upcoming"
                                className={inputClass}
                            />
                            <QuickPicks options={STATE_SUGGESTIONS} value={form.state} onPick={pick("state")} />
                        </Field>
                    </Section>

                    {/* 3. Trip details */}
                    <Section step="3" title="Trip details" description="The quick facts shown at the top of the event page.">
                        <Field label="Days">
                            <input type="number" min="0" value={form.duration_days} onChange={set("duration_days")} placeholder="1" className={inputClass} />
                        </Field>
                        <Field label="Nights">
                            <input type="number" min="0" value={form.duration_nights} onChange={set("duration_nights")} placeholder="0" className={inputClass} />
                        </Field>
                        <Field label="Maximum people" hint="Total seats for one batch.">
                            <input type="number" min="0" value={form.max_participants_allowed} onChange={set("max_participants_allowed")} placeholder="25" className={inputClass} />
                        </Field>
                        <Field label="Minimum age" hint="Shown as “12+” on the event page.">
                            <input type="number" min="0" value={form.age_requirement} onChange={set("age_requirement")} placeholder="12" className={inputClass} />
                        </Field>

                        {difficultyField && (
                            <Field label="Difficulty" full hint="Shown on cards and the event page.">
                                <QuickPicks
                                    options={DIFFICULTY_OPTIONS}
                                    value={form[difficultyField]}
                                    onPick={pick(difficultyField)}
                                />
                            </Field>
                        )}

                        {form.event_type === "adventure" && (
                            <>
                                <Field label="Activity category" full hint="Shown as “Category” on the event page.">
                                    <input
                                        value={form.adventure_activity_category}
                                        onChange={set("adventure_activity_category")}
                                        placeholder="Waterfall Rappelling"
                                        className={inputClass}
                                    />
                                </Field>
                            </>
                        )}

                        {form.event_type && (
                            <Field label="Website filters" full hint="Tick where this event should appear when visitors filter the page.">
                                <WebsiteFiltersPicker
                                    eventType={form.event_type}
                                    filterTags={form.filter_tags}
                                    activityTypes={form.activity_types}
                                    onChange={(next) => setForm((f) => ({ ...f, ...next }))}
                                />
                            </Field>
                        )}

                        <Field label="Your groups" full hint="Where else to show it on the website, e.g. Near Pune.">
                            <GroupsPicker eventId={eventRecordId} changes={groupChanges} onChange={setGroupChanges} />
                        </Field>

                        {form.event_type === "peak" && (
                            <Field label="Peak group type" full hint="Shown as “Group Type” on the event page.">
                                <input value={form.peak_group_type} onChange={set("peak_group_type")} placeholder="Single Peak" className={inputClass} />
                                <QuickPicks options={["Single Peak", "Multi Peak"]} value={form.peak_group_type} onPick={pick("peak_group_type")} />
                            </Field>
                        )}

                        <Field label="Fitness needed" full hint="Shown as “Fitness” on the event page.">
                            <textarea
                                value={form.fitness_requirement}
                                onChange={set("fitness_requirement")}
                                placeholder="Good cardio endurance required. Able to walk 6–8 hours."
                                className={textareaClass}
                            />
                        </Field>
                    </Section>

                    {/* 4. Photos & video */}
                    <Section step="4" title="Photos & video" description="Pictures upload as soon as you pick them. Each box says where it is used.">
                        <MediaField
                            label="Card photo"
                            folder="cover"
                            value={form.cover_image_url}
                            onChange={setUrl("cover_image_url")}
                            hint="Main photo on home page and list cards. Tall or square photos look best."
                        />
                        <MediaField
                            label="Event page banner"
                            folder="poster"
                            value={form.poster_horizontal_1_url}
                            onChange={setUrl("poster_horizontal_1_url")}
                            hint="Wide photo at the top of the event page, and on the home page in tabs with horizontal posters. Use a landscape photo."
                        />
                        <MediaField
                            label="Promo video"
                            folder="promo_video"
                            accept="video/*"
                            kind="video"
                            value={form.promo_video_url}
                            onChange={setUrl("promo_video_url")}
                            hint="Plays behind the title on the event page and in the home page hero."
                        />
                        <MediaField
                            label="Tall poster (backup)"
                            folder="poster"
                            value={form.poster_vertical_3_url}
                            onChange={setUrl("poster_vertical_3_url")}
                            hint="Used on cards only when there is no card photo."
                        />
                        <Field full>
                            <GalleryUploadField
                                label="Gallery"
                                folder="gallery_image"
                                values={form.gallery_image_urls}
                                onChange={setList("gallery_image_urls")}
                            />
                            <p className="mt-1.5 text-xs text-[#5B6475]">Photo gallery on the event page.</p>
                        </Field>
                        <MediaField
                            label="Extra wide poster (rarely used)"
                            folder="poster"
                            value={form.poster_horizontal_2_url}
                            onChange={setUrl("poster_horizontal_2_url")}
                            hint="Only a last backup picture in website search. Safe to leave empty."
                        />
                        <Field label="Show the event name as" full>
                            <TitleArtPicker
                                value={form.title_art}
                                onChange={(change) => setForm((f) => ({ ...f, title_art: change(f.title_art) }))}
                                name={form.title}
                                verticalPhoto={form.poster_vertical_3_url || form.cover_image_url || form.poster_horizontal_1_url}
                                horizontalPhoto={form.poster_horizontal_1_url || form.cover_image_url}
                            />
                        </Field>
                    </Section>

                    {/* 5. Plan */}
                    <Section step="5" title="Day-by-day plan" description="The itinerary and highlights on the event page.">
                        <Field full>
                            <div className="space-y-3">
                                {form.itinerary.map((day, index) => (
                                    <div key={index} className="rounded-2xl border border-[#E3E8F0] bg-[#F8FAFD] p-4 md:p-5">
                                        <div className="mb-3 flex items-center justify-between">
                                            <h3 className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
                                                <span className="rounded-full bg-[#0F3D91] px-2.5 py-0.5 text-xs text-white">{dayLabel(index, nightBefore, form)}</span>
                                            </h3>
                                            <button
                                                type="button"
                                                disabled={form.itinerary.length === 1}
                                                onClick={() => setForm((current) => ({ ...current, itinerary: current.itinerary.filter((_, i) => i !== index).map((item, i) => ({ ...item, day: i + 1 })) }))}
                                                className="text-xs font-medium text-[#B42318] disabled:opacity-40"
                                            >
                                                Remove day
                                            </button>
                                        </div>
                                        <div className="space-y-3">
                                            {index === 0 && form.itinerary.length > 1 && (
                                                <label className="flex items-start gap-3 rounded-xl border border-[#E3E8F0] bg-white px-4 py-3">
                                                    <input type="checkbox" checked={nightBefore} onChange={(event) => updateDay(0, "night_before", event.target.checked)} className="mt-1 h-4 w-4 accent-[#1E4FB4]" />
                                                    <span>
                                                        <span className="block text-sm font-medium text-[#0F172A]">This part is the night before</span>
                                                        <span className="mt-0.5 block text-xs leading-5 text-[#5B6475]">For the night pickup and travel. Customers see “{nightLabel(form)}”, and the next part is Day 1.</span>
                                                    </span>
                                                </label>
                                            )}
                                            <input value={day.title} onChange={(event) => updateDay(index, "title", event.target.value)} aria-label="Day title"
                                                    placeholder="Day title, e.g. Base village to summit" className={inputClass} />
                                            <textarea value={day.description} onChange={(event) => updateDay(index, "description", event.target.value)} aria-label="Day details"
                                                    placeholder="Times, activities, meals and travel for this day…" className={textareaClass} />
                                            <NoteInput label={`Note for ${dayLabel(index, nightBefore, form).replace(/^[DN]/, (letter) => letter.toLowerCase())}`} placeholder="Carry a torch, the trek starts in the dark." value={day.note} onChange={(note) => updateDay(index, "note", note)} />
                                        </div>
                                    </div>
                                ))}
                                <button
                                    type="button"
                                    onClick={() => setForm((current) => ({ ...current, itinerary: [...current.itinerary, createEmptyItineraryDay(current.itinerary.length + 1)] }))}
                                    className="w-full rounded-2xl border border-dashed border-[#1E4FB4]/50 px-4 py-3 text-sm font-medium text-[#0F3D91] hover:bg-[#EAF0FB]"
                                >
                                    + Add another day
                                </button>
                                <NoteInput
                                    label="General note for the whole event (shown first in “Good to know”)"
                                    placeholder="Carry your ID card. Timings can change with weather and traffic."
                                    rows={3}
                                    value={form.general_note}
                                    onChange={(general_note) => setForm((current) => ({ ...current, general_note }))}
                                />
                            </div>
                        </Field>
                        <Field full hint="Short selling points. Type one and press Enter.">
                            <TagListInput
                                label="Highlights"
                                values={form.highlights}
                                onChange={setList("highlights")}
                                placeholder="Trek to the 3rd highest peak in Karnataka"
                            />
                        </Field>
                    </Section>

                    {/* 6. What's included */}
                    <Section step="6" title="What's included" description="Shown in the Inclusions and Exclusions boxes on the event page.">
                        <Field full hint="Type one item and press Enter.">
                            <TagListInput
                                label="Included"
                                values={form.included_services}
                                onChange={setList("included_services")}
                                placeholder="Transport from Pune (non-AC)"
                            />
                        </Field>
                        <Field full hint="Type one item and press Enter.">
                            <TagListInput
                                label="Not included"
                                values={form.excluded_services}
                                onChange={setList("excluded_services")}
                                placeholder="Personal expenses"
                            />
                        </Field>
                        <Field label="Things to carry" full hint="One item per line.">
                            <textarea
                                value={form.things_to_carry_text}
                                onChange={set("things_to_carry_text")}
                                placeholder={"Trekking shoes\nWater bottle\nRain jacket\nPersonal medication"}
                                className={textareaClass}
                            />
                        </Field>
                    </Section>

                    {/* 7. Rules */}
                    <Section step="7" title="Safety & cancellation" description="Shown in the policy section of the event page and in the event PDF.">
                        <Field label="Safety guidelines" full>
                            <textarea value={form.safety_guidelines_text} onChange={set("safety_guidelines_text")} className={textareaClass} />
                        </Field>
                        <Field label="Cancellation policy" full>
                            <textarea value={form.cancellation_policy_text} onChange={set("cancellation_policy_text")} className={textareaClass} />
                        </Field>
                    </Section>

                    {/* 8. Search (optional) */}
                    <details id="step-8" className="group mb-5 scroll-mt-20 rounded-2xl border border-[#E3E8F0] bg-white">
                        <summary className="flex cursor-pointer list-none items-center gap-3 p-4 sm:p-6 [&::-webkit-details-marker]:hidden">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EAF0FB] text-sm font-semibold text-[#0F3D91]">8</span>
                            <span className="flex-1">
                                <span className="flex flex-wrap items-center gap-2 text-lg font-semibold tracking-tight text-[#0F172A]">
                                    Google &amp; search
                                    <span className="rounded-full bg-[#F3F6FB] px-2 py-0.5 text-[11px] font-medium text-[#5B6475]">Optional</span>
                                </span>
                                <span className="mt-0.5 block text-sm text-[#5B6475]">How this event appears in Google, plus extra words for the website search.</span>
                            </span>
                            <span className="text-sm font-medium text-[#0F3D91] group-open:hidden">Show</span>
                            <span className="hidden text-sm font-medium text-[#0F3D91] group-open:inline">Hide</span>
                        </summary>
                        <div className="grid grid-cols-1 gap-5 px-4 pb-4 sm:px-6 sm:pb-6 md:grid-cols-2">
                            <Field label="Google title" full hint={`Shown as the blue link in Google. Write it like a headline, up to 60 characters (now ${(form.seo_title || "").length}). Example: Gorakhgad Trek from Mumbai & Pune. A comma list of keywords is ignored and the event name is used instead.`}>
                                <input value={form.seo_title} onChange={set("seo_title")} maxLength={90} placeholder="Gorakhgad Trek from Mumbai & Pune" className={inputClass} />
                            </Field>
                            <Field label="Google description" full hint={`The grey text under the title in Google. One or two normal sentences, about 120–160 characters (now ${(form.seo_description || "").length}). Also used in link previews if the short description is empty.`}>
                                <textarea value={form.seo_description} onChange={set("seo_description")} placeholder="One-day Gorakhgad trek with rock climbing and rappelling, with pickups from Mumbai and Pune. Meals and trip coordinator included." className={textareaClass} />
                            </Field>
                            <Field full hint="Only for the search box on your website (Google ignores hidden tags). Type one word or phrase and press Enter, e.g. gorakhgad fort, murbad.">
                                <TagListInput
                                    label="Search tags"
                                    values={form.seo_tags}
                                    onChange={setList("seo_tags")}
                                    placeholder="Trekking in Karnataka"
                                />
                            </Field>
                        </div>
                    </details>

                    {/* Save bar */}
                    <div className="sticky bottom-0 z-20 -mx-4 mb-10 mt-6 border-t border-[#E3E8F0] bg-white/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border">
                        {error && <p role="alert" className="mb-2 text-sm text-[#B42318]">{error}</p>}
                        <div className="flex items-center justify-between gap-3">
                            <p className="hidden text-sm text-[#5B6475] sm:block">
                                {form.status === "published" ? "Will be live on the website after saving." : "Will stay hidden from the website after saving."}
                            </p>
                            <div className="ml-auto flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => navigate(backTo)}
                                    className="rounded-xl px-5 py-2.5 text-sm font-medium text-[#0F172A] transition-colors hover:bg-[#F3F6FB]"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={submitting}
                                    className="flex items-center gap-2 rounded-xl bg-[#0F3D91] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1E4FB4] disabled:cursor-not-allowed disabled:bg-[#0F3D91]/40"
                                >
                                    {submitting && (
                                        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                                    )}
                                    {submitting ? (isEditing ? "Saving changes" : "Creating") : (isEditing ? "Save changes" : "Create event")}
                                </button>
                            </div>
                        </div>
                    </div>
                </form>
                )}
        </Page>
    );
}
