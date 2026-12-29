import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";

import Spinner from "../Spinner/Spinner.jsx";

import Hero from "./components/Hero/Hero.jsx";
import StarCard from "./components/Widgets/StarCard.jsx";
import Itinerary from "./components/Widgets/ItineraryFlow.jsx";
import InclusionsExclusions from "./components/Widgets/InclusionsExclusions.jsx";
import { downloadEventPdf } from "../../utils/eventPdf.js";

const PDF_RETRY_KEY = "lta-pdf-after-reload";
const isOldFilesError = (error) =>
    /dynamically imported module|importing a module script failed|error loading dynamically imported|loading chunk|chunkloaderror|module script/i
        .test(String(error?.message || error));
import Policy from "./components/Widgets/Policy.jsx";

import fetchEventByID, { peekEvent } from "./components/FetchEventByID.jsx";
import FirstPhoto from "../../first/FirstPhoto.jsx";
import { firstPhoto } from "../../first/firstPhoto.js";
import { setCanonical } from "../../seo/canonical.js";
import { apiUrl } from "../../api/config.js";
import ShareSheet from "./components/ShareSheet.jsx";
import fetchScheduleByID, { fetchSeatsLeft } from "./components/FetchScheduleByID.jsx";

import ScheduleHeader from "./components/EventSchedule/ScheduleHeader.jsx";
import BookingSection from "./components/EventSchedule/BookingSection.jsx";

import Highlights from "./components/EventSchedule/Highlighter.jsx";
import InterestButton from "./InterestButton.jsx";
import Footer from "../Footer/Footer.jsx";

import {
    getApiErrorMessage,
    getStatus,
} from "../../api/errors.js";

import { useAuth } from "../../context/AuthContext.jsx";
import { preferWebp } from "../Common/webp.js";
import { formatDuration } from "../Common/EventCard/eventCardData.js";
import { bookingClosed } from "../../utils/bookingWindow.js";
import { readDraft } from "../../utils/bookingDraft.js";
import TripReviews from "../Reviews/TripReviews.jsx";


function EventDetail() {

    const { id } = useParams();

    const navigate = useNavigate();

    const { user } = useAuth();

    const [shareOpen, setShareOpen] = useState(false);
    const closeShare = useCallback(() => setShareOpen(false), []);
    const [pdfState, setPdfState] = useState("idle");
    const handleDownloadPdf = async () => {
        if (pdfState === "loading") return;
        setPdfState("loading");
        try {
            await downloadEventPdf(event, openDates.length ? openDates : eventSchedule);
            sessionStorage.removeItem(PDF_RETRY_KEY);
            setPdfState("idle");
        } catch (error) {
            // Page opened before a website update: the PDF maker's old files are gone.
            // Reload once and make the PDF straight after (see the effect below).
            if (isOldFilesError(error) && !sessionStorage.getItem(PDF_RETRY_KEY)) {
                sessionStorage.setItem(PDF_RETRY_KEY, JSON.stringify({ id: String(id), at: Date.now() }));
                window.location.reload();
                return;
            }
            sessionStorage.removeItem(PDF_RETRY_KEY);
            console.error("PDF download failed:", error);
            setPdfState("error");
        }
    };


    // =========================================================
    // EVENT / SCHEDULE STATE
    // =========================================================

    const [event, setEvent] = useState(() => peekEvent(id) || null);

    const [eventSchedule, setEventSchedule] = useState(null);
    const [eventSchedules, setEventSchedules] = useState([]);

    // Booking closes 1 hour before departure, also while the page is open.
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 20_000);
        return () => clearInterval(timer);
    }, []);
    const isClosed = (item) => bookingClosed(item?.schedule_data, now);
    const openDates = eventSchedules.filter((item) => !isClosed(item));
    // Closed dates stay visible (marked closed) until the trip starts; running trips only when nothing else is left.
    const notStarted = eventSchedules.filter((item) => !isClosed(item) || new Date(item.schedule_data.basic_details.start_datetime).getTime() > now);
    const shownDates = notStarted.length ? notStarted : eventSchedules;

    // After the reload above: make the PDF the customer asked for.
    const pdfRetryDone = useRef(false);
    useEffect(() => {
        if (!event || pdfRetryDone.current) return undefined;
        let wanted = null;
        try { wanted = JSON.parse(sessionStorage.getItem(PDF_RETRY_KEY) || "null"); } catch { /* ignore */ }
        if (!wanted || wanted.used || wanted.id !== String(id) || Date.now() - wanted.at > 60000) return undefined;
        const timer = setTimeout(() => { // let the dates load first
            if (pdfRetryDone.current) return;
            pdfRetryDone.current = true;
            sessionStorage.setItem(PDF_RETRY_KEY, JSON.stringify({ ...wanted, used: true }));
            handleDownloadPdf();
        }, 1200);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [event, id]);

    // ?date=<schedule id> (from "Upcoming dates" or a "Seats are open" email) picks that date.
    const [searchParams] = useSearchParams();
    const wantedDate = searchParams.get("date");
    const scrolledToDate = useRef(false);

    useEffect(() => {
        if (!wantedDate || scrolledToDate.current || eventSchedule?.schedule_id !== wantedDate) return undefined;
        scrolledToDate.current = true;
        const timer = setTimeout(() => {
            // Just signed in to pay: go to the payment step, not the top of the booking form.
            const payStep = readDraft(wantedDate) && document.getElementById("booking-pay");
            if (payStep) payStep.scrollIntoView({ behavior: "smooth", block: "center" });
            else document.getElementById("event-booking-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 350);
        return () => clearTimeout(timer);
    }, [wantedDate, eventSchedule?.schedule_id]);

    const [loadingEvent, setLoadingEvent] =
        useState(() => !peekEvent(id));

    const [loadingSchedule, setLoadingSchedule] =
        useState(false);

    const [error, setError] =
        useState(null);


    // =========================================================
    // FETCH EVENT
    // =========================================================

    useEffect(() => {

        let mounted = true;


        const loadEvent = async () => {

            try {

                setLoadingEvent(!peekEvent(id));
                setError(null);


                const data =
                    await fetchEventByID(id);


                if (!mounted) return;


                setEvent(data);


            } catch (err) {

                if (!mounted) return;


                const status =
                    getStatus(err);


                if (status === 404) {

                    setError(
                        "Event not found."
                    );

                } else {

                    setError(
                        getApiErrorMessage(
                            err,
                            "Failed to load event."
                        )
                    );
                }


            } finally {

                if (mounted) {

                    setLoadingEvent(false);

                }
            }
        };


        loadEvent();


        return () => {

            mounted = false;

        };

    }, [id]);


    // Browser tab (and Google) show this event's search title and description.
    useEffect(() => {
        if (!event) return undefined;
        const site = "Living The Adventure";
        // Keyword lists ("x trek, x fort, trek to x…") make poor titles: use the event name then.
        const isKeywordList = (text) => (text.match(/[,/|]/g) || []).length >= 3;
        const seoTitle = String(event.seo_title || "").trim();
        const name = seoTitle && seoTitle.length <= 70 && !isKeywordList(seoTitle) ? seoTitle : String(event.title || "").trim();
        const previousTitle = document.title;
        document.title = name ? (name.toLowerCase().includes(site.toLowerCase()) ? name : `${name} | ${site}`) : previousTitle;
        const meta = document.querySelector('meta[name="description"]');
        const previousDescription = meta?.getAttribute("content");
        const seoDescription = String(event.seo_description || "").trim();
        const description = seoDescription.length >= 50 && !isKeywordList(seoDescription) ? seoDescription : String(event.short_description || "").trim();
        if (meta && description) meta.setAttribute("content", description);
        // Banner links open a trip by its long id; its main address is the short one.
        if (event.id) setCanonical(`/eventDetails/${event.id}`);
        return () => {
            document.title = previousTitle;
            if (meta && previousDescription) meta.setAttribute("content", previousDescription);
        };
    }, [event]);

    // The dates come from a saved copy: put today's seats on them.
    const eventUuid = event?.event_id;
    const refreshSeats = useCallback(async () => {
        if (!eventUuid) return;
        try {
            const seats = await fetchSeatsLeft(eventUuid);
            const update = (item) => {
                const left = seats?.[item?.schedule_id];
                const capacity = item?.schedule_data?.capacity_pricing;
                if (left === undefined || left === null || Number(capacity?.seats_available) === left) return item;
                return { ...item, schedule_data: { ...item.schedule_data, capacity_pricing: { ...capacity, seats_available: left } } };
            };
            setEventSchedules((items) => items.map(update));
            setEventSchedule((item) => item && update(item));
        } catch { /* keep the saved numbers; the server checks seats again at payment */ }
    }, [eventUuid]);


    // =========================================================
    // FETCH SCHEDULE
    // =========================================================

    useEffect(() => {

        if (!event?.event_id) {
            return;
        }


        let mounted = true;


        const loadSchedule = async () => {

            try {

                setLoadingSchedule(true);

                setError(null);


                const data =
                    await fetchScheduleByID(
                        event.event_id
                    );


                if (!mounted) return;


                /*
                 * API can return either:
                 *
                 * [
                 *     {...}
                 * ]
                 *
                 * OR:
                 *
                 * {
                 *     ...
                 * }
                 */

                // Keep every valid, active future departure so customers can book different dates.
                // Each EventSchedule keeps its own capacity, pickup times, prices and itinerary.
                const now = Date.now();
                const schedules = (Array.isArray(data) ? data : [data])
                    .filter((item) => {
                        const scheduleData = item?.schedule_data || {};
                        const basic = scheduleData.basic_details || {};
                        const start = new Date(basic.start_datetime).getTime();
                        const end = new Date(basic.end_datetime).getTime();
                        const active = !item?.status || item.status.toLowerCase() === "active";
                        return active && Number.isFinite(start) && Number.isFinite(end) && end >= now;
                    })
                    .sort((a, b) => new Date(a.schedule_data.basic_details.start_datetime) - new Date(b.schedule_data.basic_details.start_datetime));

                setEventSchedules(schedules);
                setEventSchedule((current) =>
                    schedules.find((item) => item.schedule_id === current?.schedule_id)
                    || schedules.find((item) => item.schedule_id === wantedDate)
                    || schedules.find((item) => !bookingClosed(item.schedule_data))
                    || schedules[0]
                    || null
                );
                refreshSeats();


            } catch (err) {

                if (!mounted) return;


                setError(
                    getApiErrorMessage(
                        err,
                        "Failed to load schedule."
                    )
                );


            } finally {

                if (mounted) {

                    setLoadingSchedule(false);

                }
            }
        };


        loadSchedule();


        return () => {

            mounted = false;

        };

    // eslint-disable-next-line react-hooks/exhaustive-deps -- ?date= only picks the first date shown
    }, [event?.event_id]);


    // =========================================================
    // EVENT LOADING
    // =========================================================

    if (loadingEvent) {

        if (firstPhoto()) return <FirstPhoto />;

        return (
            <div className="
                text-white
                text-center
                mt-20
            ">
                <Spinner />
            </div>
        );
    }


    // =========================================================
    // EVENT ERROR
    // =========================================================

    if (error && !event) {

        return (
            <div className="
                text-red-500
                text-center
                mt-20
                px-6
            ">
                {error}
            </div>
        );
    }


    // =========================================================
    // SAFETY CHECK
    // =========================================================

    if (!event) {

        return (
            <div className="
                text-gray-400
                text-center
                mt-20
            ">
                Event not available.
            </div>
        );
    }


    // =========================================================
    // SAFE EVENT DATA
    // =========================================================

    const eventType =
        event.event_type?.toLowerCase();


    // =========================================================
    // SAFE SCHEDULE DATA
    // =========================================================

    const scheduleData =
        eventSchedule?.schedule_data || {};


    const basicDetails =
        scheduleData.basic_details || {};


    const capacityPricing =
        scheduleData.capacity_pricing || {};

    // The team sets seats in admin; 0 = this date is full (booking form becomes "Notify me").
    const selectedSeats = capacityPricing?.seats_available;
    const selectedFull = selectedSeats !== null && selectedSeats !== undefined && selectedSeats !== "" && Number(selectedSeats) <= 0;
    const selectedClosed = isClosed(eventSchedule);


    // =========================================================
    // RENDER
    // =========================================================

    return (

        <div className={event.status?.toLowerCase() === "published" ? "pb-24 sm:pb-20" : ""}>


            {/* ================================================= */}
            {/* HERO */}
            {/* ================================================= */}

            <Hero
                promo_video={
                    // The original upload at full quality; the poster shows until it is ready.
                    event.promo_video_url
                }

                event_type={
                    event.event_type?.replace(/[-_]+/g, " ")
                }

                event_title={
                    event.title
                }

                title_art={
                    event.title_art
                }

                event_description={
                    event.short_description
                }

                event_poster={
                    // A trip with no horizontal poster shows its cover photo.
                    preferWebp(event.poster_horizontal_1_url, event.webp_urls?.poster_horizontal_1_url)
                    || preferWebp(event.cover_image_url, event.webp_urls?.cover_image_url)
                }
                event_poster_phone={
                    event.photo_phone_url ? apiUrl(event.photo_phone_url) : null
                }
            />


            <InterestButton event={event} />

            {/* ================================================= */}
            {/* HIGHLIGHTS */}
            {/* ================================================= */}

            <section className="bg-neutral-950 py-10 sm:py-14 lg:py-16">

                <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">

                    <div className="
                        text-center
                        mb-10
                    ">

                        <h2 className="
                            text-2xl
                            md:text-3xl
                            font-semibold
                            text-white
                        ">
                            Event Highlights
                        </h2>


                        <p className="
                            text-gray-400
                            mt-2
                        ">
                            Everything you need to know
                            at a glance
                        </p>

                        {/* UI refinement: keep every highlight inside one polished panel instead of separate cards. */}
                        {Array.isArray(event.highlights) && event.highlights.some((highlight) => typeof highlight === "string" && highlight.trim()) && (
                            <div
                                aria-label="Event highlights"
                                className="mx-auto mt-7 w-full max-w-5xl rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.07] to-white/[0.025] px-5 py-6 text-left shadow-lg shadow-black/10 sm:px-8 sm:py-8"
                            >
                                <ul className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
                                    {event.highlights
                                        .filter((highlight) => typeof highlight === "string" && highlight.trim())
                                        .map((highlight) => {
                                            const [title, ...descriptionParts] = highlight.trim().split(/:\\s*/);
                                            const description = descriptionParts.join(": ").trim();
                                            const hasDescription = description.length > 0;

                                            return (
                                                <li key={highlight} className="flex min-w-0 items-start gap-3">
                                                    <span
                                                        aria-hidden="true"
                                                        className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-300/10 text-amber-200"
                                                    >
                                                        <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="1.8">
                                                            <path d="m12 3 2.2 5.1L20 10l-4.4 3.5.2 5.8L12 16.4 6.2 19.3l.9-5.8L3 10l5.8-1.9L12 3Z" strokeLinecap="round" strokeLinejoin="round" />
                                                        </svg>
                                                    </span>
                                                    <span className="min-w-0 flex-1">
                                                        <span className="block break-words text-sm font-normal leading-6 text-neutral-100 sm:text-[15px]">
                                                            {hasDescription ? title : highlight.trim()}
                                                        </span>
                                                        {hasDescription && (
                                                            <span className="mt-0.5 block break-words text-sm leading-6 text-neutral-400">
                                                                {description}
                                                            </span>
                                                        )}
                                                    </span>
                                                </li>
                                            );
                                        })}
                                </ul>
                            </div>
                        )}

                    </div>


                    <div className="
                        grid items-start sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5 lg:gap-6
                    ">


                        {/* ===================================== */}
                        {/* ADVENTURE */}
                        {/* ===================================== */}

                        {eventType === "adventure" && (

                            <>

                                <StarCard
                                    title="Location"
                                    value={
                                        event.location
                                    }
                                />


                                <StarCard
                                    title="Category"
                                    value={
                                        event.adventure_activity_category
                                    }
                                />


                                <StarCard
                                    title="Duration"
                                    value={`${event.duration_days} day${Number(event.duration_days) !== 1 ? "s" : ""} • ${event.duration_nights} night${Number(event.duration_nights) !== 1 ? "s" : ""}`}
                                />


                                <StarCard
                                    title="Fitness"
                                    value={
                                        event.fitness_requirement
                                    }
                                />


                                <StarCard
                                    title="Age"
                                    value={`
                                        ${event.age_requirement}+
                                    `}
                                />


                                <StarCard
                                    title="Difficulty"
                                    value={
                                        event.adventure_difficulty_level
                                    }
                                />

                            </>
                        )}


                        {/* ===================================== */}
                        {/* TREK */}
                        {/* ===================================== */}

                        {eventType === "trek" && (

                            <>

                                <StarCard
                                    title="Location"
                                    value={
                                        event.location
                                    }
                                />


                                <StarCard
                                    title="Duration"
                                    value={`${event.duration_days} day${Number(event.duration_days) !== 1 ? "s" : ""} • ${event.duration_nights} night${Number(event.duration_nights) !== 1 ? "s" : ""}`}
                                />


                                <StarCard
                                    title="Fitness"
                                    value={
                                        event.fitness_requirement
                                    }
                                />


                                <StarCard
                                    title="Age"
                                    value={`
                                        ${event.age_requirement}+
                                    `}
                                />


                                <StarCard
                                    title="Difficulty"
                                    value={
                                        event.trek_difficulty_level
                                    }
                                />

                            </>
                        )}


                        {/* ===================================== */}
                        {/* TRIP */}
                        {/* ===================================== */}

                        {eventType === "trip" && (

                            <>

                                <StarCard
                                    title="Location"
                                    value={
                                        event.location
                                    }
                                />


                                <StarCard
                                    title="Duration"
                                    value={`${event.duration_days} day${Number(event.duration_days) !== 1 ? "s" : ""} • ${event.duration_nights} night${Number(event.duration_nights) !== 1 ? "s" : ""}`}
                                />


                                <StarCard
                                    title="Fitness"
                                    value={
                                        event.fitness_requirement
                                    }
                                />


                                <StarCard
                                    title="Age"
                                    value={`
                                        ${event.age_requirement}+
                                    `}
                                />

                            </>
                        )}


                        {/* ===================================== */}
                        {/* PEAK */}
                        {/* ===================================== */}

                        {eventType === "peak" && (

                            <>

                                <StarCard
                                    title="Location"
                                    value={
                                        event.location
                                    }
                                />


                                <StarCard
                                    title="Duration"
                                    value={`${event.duration_days} day${Number(event.duration_days) !== 1 ? "s" : ""} • ${event.duration_nights} night${Number(event.duration_nights) !== 1 ? "s" : ""}`}
                                />


                                <StarCard
                                    title="Fitness"
                                    value={
                                        event.fitness_requirement
                                    }
                                />


                                <StarCard
                                    title="Age"
                                    value={`
                                        ${event.age_requirement}+
                                    `}
                                />


                                <StarCard
                                    title="Difficulty"
                                    value={
                                        event.peak_difficulty_level
                                    }
                                />


                                <StarCard
                                    title="Group Type"
                                    value={
                                        event.peak_group_type
                                    }
                                />

                            </>
                        )}


                        {/* ===================================== */}
                        {/* TABS ADDED IN THE ADMIN (CAMPING…): only what was filled in */}
                        {/* ===================================== */}

                        {!["adventure", "trek", "trip", "peak"].includes(eventType) && [
                            ["Location", event.location],
                            ["Duration", formatDuration(event.duration_days, event.duration_nights)],
                            ["Fitness", event.fitness_requirement],
                            ["Age", event.age_requirement ? `${event.age_requirement}+` : ""],
                            ["Difficulty", event.adventure_difficulty_level],
                        ].filter(([, value]) => value).map(([title, value]) => (
                            <StarCard key={title} title={title} value={value} />
                        ))}

                    </div>

                </div>

            </section>





            {/* ================================================= */}
            {/* INCLUSIONS / EXCLUSIONS */}
            {/* ================================================= */}

            <InclusionsExclusions
                event={event}
            />


            {/* ================================================= */}
            {/* SCHEDULE + BOOKING */}
            {/* ================================================= */}

            <section id="event-booking-section" className="scroll-mt-24 bg-neutral-950">

                <div className="
                    space-y-10
                    py-20
                    px-6
                    max-w-7xl
                    mx-auto
                ">


                    {/* ========================================= */}
                    {/* SCHEDULE LOADING */}
                    {/* ========================================= */}

                    {loadingSchedule && (

                        <div className="
                            text-center
                            text-gray-400
                        ">
                            Loading schedule...
                        </div>

                    )}


                    {/* ========================================= */}
                    {/* SCHEDULE */}
                    {/* ========================================= */}

                    {!loadingSchedule &&
                        eventSchedule && (

                            <>

                                {!selectedFull && !selectedClosed && <div className="rounded-xl border border-neutral-700 bg-neutral-900 p-4 sm:flex sm:items-start sm:gap-3">
                                    <div className="mb-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-neutral-600 bg-neutral-800 text-white sm:mb-0" aria-hidden="true">
                                        <span className="text-lg font-bold">!</span>
                                    </div>
                                    <div>
                                        <h3 className="font-semibold text-white">Secure online booking</h3>
                                        <p className="mt-1 text-sm leading-6 text-neutral-300">
                                            Select your pickup point and participants below, then complete payment securely through Razorpay.
                                            Your booking is confirmed only after the backend verifies the payment and its captured status.
                                        </p>
                                    </div>
                                </div>}

                                <ScheduleHeader

                                    start={
                                        basicDetails
                                            .start_datetime
                                    }

                                    end={
                                        basicDetails
                                            .end_datetime
                                    }

                                    duration={
                                        basicDetails
                                            .duration_days
                                    }

                                    seats={
                                        capacityPricing
                                            .seats_available
                                    }

                                />

                                {(shownDates.length > 1 || (selectedClosed && openDates.length > 0)) && (
                                    <section
                                        aria-label="Choose departure date"
                                        className="rounded-2xl border border-white/10 bg-neutral-900/60 px-4 py-4 sm:px-5"
                                    >
                                        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                                            <div>
                                                <h3 className="text-base font-semibold text-white">Upcoming departures</h3>
                                                <p className="mt-1 text-sm text-neutral-400">Choose the date that suits you.</p>
                                            </div>
                                            <span className="text-xs text-neutral-500">{openDates.length} available {openDates.length === 1 ? "date" : "dates"}</span>
                                        </div>

                                        <div className="flex flex-wrap gap-2.5">
                                            {shownDates.map((item) => {
                                                const details = item.schedule_data?.basic_details || {};
                                                const start = new Date(details.start_datetime);
                                                const end = new Date(details.end_datetime);
                                                const selected = item.schedule_id === eventSchedule?.schedule_id;
                                                const seatsRaw = item.schedule_data?.capacity_pricing?.seats_available;
                                                const dateFull = seatsRaw !== null && seatsRaw !== undefined && seatsRaw !== "" && Number(seatsRaw) <= 0;

                                                return (
                                                    <button
                                                        key={item.schedule_id || item.id}
                                                        type="button"
                                                        onClick={() => setEventSchedule(item)}
                                                        aria-pressed={selected}
                                                        className={`flex min-w-[148px] items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 sm:min-w-[170px] ${selected
                                                            ? "border-amber-300/70 bg-amber-300/[0.08]"
                                                            : "border-white/10 bg-black/20 hover:border-white/25 hover:bg-white/[0.04]"
                                                            }`}
                                                    >
                                                        <span className={`flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg ${selected ? "bg-amber-300/10 text-amber-200" : "bg-white/[0.05] text-neutral-300"}`}>
                                                            <span className="text-[10px] font-medium uppercase tracking-wide">{start.toLocaleDateString("en-IN", { month: "short" })}</span>
                                                            <span className="text-lg font-semibold leading-5">{start.toLocaleDateString("en-IN", { day: "2-digit" })}</span>
                                                        </span>
                                                        <span className="min-w-0">
                                                            <span className="block text-sm font-medium text-white">{start.toLocaleDateString("en-IN", { weekday: "long" })}</span>
                                                            <span className="mt-0.5 block text-xs text-neutral-400">
                                                                {isClosed(item)
                                                                    ? <span className="font-medium text-neutral-300">Booking closed</span>
                                                                    : dateFull
                                                                    ? <span className="font-medium text-neutral-300">Full · get notified</span>
                                                                    : <>{Math.max(1, Math.round((end - start) / 86400000))} day{Math.max(1, Math.round((end - start) / 86400000)) === 1 ? "" : "s"}</>}
                                                            </span>
                                                        </span>
                                                        {selected && <span className="ui-pop-in ml-auto h-2 w-2 shrink-0 rounded-full bg-amber-300" aria-hidden="true" />}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </section>
                                )}


                                {/* ================================= */}
                                {/* BOOKING SECTION */}
                                {/* ================================= */}

                                <BookingSection

                                    event={
                                        event
                                    }

                                    schedule={
                                        eventSchedule
                                    }

                                    user={
                                        user
                                    }

                                    navigate={
                                        navigate
                                    }

                                    closed={selectedClosed}

                                    otherDates={openDates.some((item) => item.schedule_id !== eventSchedule.schedule_id)}

                                    onSeatsChanged={refreshSeats}

                                />

                            </>
                        )}


                    {/* ========================================= */}
                    {/* NO SCHEDULE */}
                    {/* ========================================= */}

                    {!loadingSchedule &&
                        !eventSchedule && (

                            <div className="
                                text-center
                                text-gray-400
                                mt-10
                            ">

                                Schedule is not available
                                for this event yet.

                            </div>

                        )}

                </div>

            </section>

            {/* ================================================= */}
            {/* ITINERARY */}
            {/* ================================================= */}

            <Itinerary
                mainItinerary={event.itinerary}
                note={event.general_note}
                itinerary={
                    eventSchedule?.schedule_data?.extra_options?.itinerary || eventSchedule?.schedule_data?.itinerary || event.itinerary
                }

                gallery_image_urls={
                    (event.gallery_image_urls || []).map((url, i) => preferWebp(url, event.gallery_webp_urls?.[i]))
                }
            />

            {/* Policies are intentionally placed after booking so guests can
                review the essentials after seeing the booking options. */}
            <Policy event={event} />

            {/* Approved traveller reviews and photos (hidden until there is one). */}
            <TripReviews eventId={event.event_id} />


            {/* ================================================= */}
            {/* ERROR AFTER EVENT LOADED */}
            {/* ================================================= */}

            {error && (

                <div className="
                    text-red-400
                    text-center
                    py-4
                ">
                    {error}
                </div>

            )}


            {/* ================================================= */}
            {/* EVENT STATE */}
            {/* ================================================= */}

            <section className="w-full">
                <Highlights highlights={event.state} />
            </section>

            <Footer />

            {event.status?.toLowerCase() === "published" && (
                <div className="fixed inset-x-0 bottom-0 z-50 border-t border-white/15 bg-black/95 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-8px_30px_rgba(0,0,0,0.35)] backdrop-blur-md sm:px-6 sm:py-4">
                    <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3">
                        <div className="min-w-0">
                            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-white sm:text-sm">
                                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
                                Event is live
                            </p>
                            <p className="mt-1 hidden text-sm text-neutral-400 sm:block">Explore the schedule and booking details.</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                            <button
                                type="button"
                                onClick={() => setShareOpen(true)}
                                className="inline-flex items-center justify-center gap-2 rounded-full border border-white/35 bg-transparent px-3 py-3 text-xs font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:px-5 sm:text-sm"
                                aria-label="Share this event"
                                title="Share this event"
                            >
                                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
                                    <circle cx="18" cy="5" r="3" />
                                    <circle cx="6" cy="12" r="3" />
                                    <circle cx="18" cy="19" r="3" />
                                    <path d="m8.7 10.6 6.6-4.2M8.7 13.4l6.6 4.2" strokeLinecap="round" />
                                </svg>
                                <span>Share</span>
                            </button>
                            <button
                                type="button"
                                onClick={handleDownloadPdf}
                                disabled={pdfState === "loading"}
                                aria-busy={pdfState === "loading"}
                                className="inline-flex items-center gap-2 rounded-full border border-white/35 bg-transparent px-3 py-3 text-xs font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-wait disabled:opacity-70 sm:px-5 sm:text-sm"
                                aria-label={pdfState === "loading" ? "Preparing PDF" : "Download event guide as PDF"}
                                title={pdfState === "error" ? "Could not create the PDF. Please try again." : "Download event guide (PDF)"}
                            >
                                {pdfState === "loading" ? (
                                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-hidden="true" />
                                ) : (
                                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="hidden h-4 w-4 sm:block">
                                        <path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14" />
                                    </svg>
                                )}
                                <span className="hidden sm:inline" aria-live="polite">
                                    {pdfState === "loading" ? "Preparing PDF…" : pdfState === "error" ? "Try again" : "Download PDF"}
                                </span>
                                <span className="sm:hidden">{pdfState === "loading" ? "…" : "PDF"}</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => document.getElementById("event-booking-section")?.scrollIntoView({ behavior: "smooth", block: "start" })}
                                className="shrink-0 rounded-full bg-white px-5 py-3 text-sm font-semibold text-black transition-colors hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black sm:min-w-40 sm:px-8"
                            >
                                {selectedClosed ? (openDates.length ? "Other dates" : "Booking closed") : selectedFull ? <><span className="sm:hidden">Notify me</span><span className="hidden sm:inline">Get notified</span></> : "Book Now"}
                            </button>
                        </div>
                    </div>
                </div>
            )}


            {shareOpen && (
                <ShareSheet event={event} schedules={openDates} onClose={closeShare} />
            )}

        </div>
    );
}


export default EventDetail;