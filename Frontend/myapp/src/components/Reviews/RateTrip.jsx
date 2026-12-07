import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { FaCheckCircle, FaExclamationCircle, FaGoogle, FaStar } from "react-icons/fa";
import { getApiErrorMessage } from "../../api/errors.js";
import { fetchLinkReview, saveLinkReview, uploadLinkPhoto } from "./reviewsApi.js";
import ReviewFields from "./ReviewFields.jsx";
import useReviewForm, { sendLabel } from "./useReviewForm.js";

// Opens the "write a review" box on our Google Maps listing ("LIVING THE ADVENTURE", Dhayari, Pune).
const GOOGLE_REVIEW_URL = "https://search.google.com/local/writereview?placeid=ChIJmxsI_o_zwjsRqScnWcm6afA";

/**
 * /rate/:token — opened from the "Rate your trip" email. Works without signing
 * in: the link itself says which booking it is. ?stars=N pre-picks the stars
 * the traveller tapped in the email. Backend: Backend/reviews/api.py (/reviews/link)
 */

function tripDates(start, end) {
    const fmt = (v, opts) => {
        const d = new Date(v);
        return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", opts);
    };
    if (!start) return "";
    const a = fmt(start, { day: "numeric", month: "short" });
    const b = end ? fmt(end, { day: "numeric", month: "short", year: "numeric" }) : "";
    return b && b !== fmt(start, { day: "numeric", month: "short", year: "numeric" }) ? `${a} to ${b}` : fmt(start, { day: "numeric", month: "short", year: "numeric" });
}

export default function RateTrip() {
    const { token } = useParams();
    const [params] = useSearchParams();
    const stars = Math.min(5, Math.max(0, Number.parseInt(params.get("stars") || "0", 10) || 0));
    const [info, setInfo] = useState(null);
    const [error, setError] = useState("");
    const [saved, setSaved] = useState(null);

    useEffect(() => {
        const previous = document.title;
        document.title = "Rate your trip | Living The Adventure";
        const meta = document.createElement("meta");
        meta.name = "robots";
        meta.content = "noindex";
        document.head.appendChild(meta);
        return () => { document.title = previous; meta.remove(); };
    }, []);

    useEffect(() => {
        let active = true;
        fetchLinkReview(token)
            .then((data) => { if (active) setInfo(data); })
            .catch((err) => { if (active) setError(getApiErrorMessage(err, "This review link isn't working. Please try again later.")); });
        return () => { active = false; };
    }, [token]);

    return (
        <main className="min-h-screen bg-black px-4 pb-16 pt-24 text-white sm:pt-28">
            <div className="mx-auto w-full max-w-lg">
                {!info && !error && (
                    <div className="flex justify-center py-24" aria-label="Loading">
                        <span className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-white" />
                    </div>
                )}
                {error && <Notice title="We couldn't open this link" text={error} />}
                {info && info.problem && <Notice title={info.event_title} text={info.problem} />}
                {info && !info.problem && !saved && (
                    <RateForm info={info} stars={stars} token={token} onSaved={setSaved} />
                )}
                {saved && <Thanks info={info} saved={saved} />}
            </div>
        </main>
    );
}

function Header({ info }) {
    const dates = tripDates(info.start_datetime, info.end_datetime);
    return (
        <div className="overflow-hidden rounded-3xl border border-white/10 bg-neutral-950">
            {info.event_image && (
                <div className="relative h-36 sm:h-44">
                    <img src={info.event_image} alt="" className="h-full w-full object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-t from-neutral-950 to-transparent" />
                </div>
            )}
            <div className={`px-5 pb-5 sm:px-6 ${info.event_image ? "-mt-8 relative" : "pt-5"}`}>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-300">
                    {info.first_name ? `Hi ${info.first_name}, how was it?` : "How was your trip?"}
                </p>
                <h1 className="mt-1 text-xl font-semibold leading-snug sm:text-2xl">{info.event_title}</h1>
                {dates && <p className="mt-1 text-sm text-gray-400">{dates}</p>}
            </div>
        </div>
    );
}

function RateForm({ info, stars, token, onSaved }) {
    const review = info.review ? { ...info.review, rating: stars || info.review.rating } : null;
    const form = useReviewForm({
        review,
        initialRating: stars,
        save: (body) => saveLinkReview(token, body),
        upload: (file) => uploadLinkPhoto(token, file),
        onSaved,
    });

    return (
        <>
            <Header info={info} />
            {info.review && (
                <p className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-gray-300">
                    You've already reviewed this trip. You can change it below.
                </p>
            )}
            <div className="mt-4 space-y-6 rounded-3xl border border-white/10 bg-neutral-950 px-5 py-6 sm:px-6">
                <ReviewFields form={form} />
                <button
                    type="button"
                    onClick={form.submit}
                    disabled={!form.canSend}
                    className="w-full rounded-full bg-white px-6 py-3.5 text-sm font-semibold text-black transition-colors hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200 disabled:cursor-not-allowed disabled:opacity-40"
                >
                    {form.rating ? sendLabel(form, info.review) : "Pick your stars to send"}
                </button>
            </div>
        </>
    );
}

function Thanks({ info, saved }) {
    const happy = Number(saved?.rating) >= 4;
    return (
        <div className="rounded-3xl border border-white/10 bg-neutral-950 px-6 py-10 text-center">
            <FaCheckCircle className="mx-auto text-4xl text-emerald-400" aria-hidden="true" />
            <h1 className="mt-4 text-2xl font-semibold">Thank you{info.first_name ? `, ${info.first_name}` : ""}!</h1>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-gray-400">
                We've got your review. Our team checks it, and then it shows on the trip page to help other travellers.
            </p>
            {happy && <GoogleReview text={saved?.text} />}
            <div className="mt-7 grid gap-2 sm:flex sm:justify-center">
                <Link to="/" className="rounded-full bg-white px-6 py-3 text-sm font-semibold text-black hover:bg-gray-200">
                    Find your next adventure
                </Link>
                {info.event_page_id && (
                    <Link to={`/eventDetails/${info.event_page_id}`} className="rounded-full border border-white/20 px-6 py-3 text-sm font-semibold text-white hover:bg-white/10">
                        See the trip page
                    </Link>
                )}
            </div>
        </div>
    );
}

/** Shown after a 4 or 5 star review: ask the traveller to post it on Google too. */
function GoogleReview({ text }) {
    const [copied, setCopied] = useState(false);
    const open = () => {
        // Copy their words first, so they can paste them on Google in one tap.
        if (text && navigator.clipboard) {
            navigator.clipboard.writeText(text).then(() => setCopied(true)).catch(() => {});
        }
    };
    return (
        <div className="mx-auto mt-7 max-w-sm rounded-2xl border border-amber-300/30 bg-amber-300/[0.06] px-5 py-5 text-left">
            <p className="flex items-center gap-1 text-amber-300" aria-hidden="true">
                {[0, 1, 2, 3, 4].map((i) => <FaStar key={i} className="text-sm" />)}
            </p>
            <p className="mt-2 text-sm font-semibold text-white">Glad you loved it! Could you share it on Google too?</p>
            <p className="mt-1 text-xs leading-5 text-gray-400">
                It takes a minute and helps other travellers find us.
                {text ? " We'll copy your review so you can paste it there." : ""}
            </p>
            <a
                href={GOOGLE_REVIEW_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={open}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-amber-300 px-5 py-3 text-sm font-semibold text-black hover:bg-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-100"
            >
                <FaGoogle aria-hidden="true" /> Review us on Google
            </a>
            {copied && <p className="mt-2 text-center text-xs text-emerald-400" role="status">Your review is copied. Paste it on Google.</p>}
        </div>
    );
}

function Notice({ title, text }) {
    return (
        <div className="rounded-3xl border border-white/10 bg-neutral-950 px-6 py-10 text-center">
            <FaExclamationCircle className="mx-auto text-3xl text-amber-300" aria-hidden="true" />
            <h1 className="mt-4 text-xl font-semibold">{title}</h1>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-gray-400">{text}</p>
            <div className="mt-7 grid gap-2 sm:flex sm:justify-center">
                <Link to="/profile" className="rounded-full bg-white px-6 py-3 text-sm font-semibold text-black hover:bg-gray-200">Go to my Profile</Link>
                <Link to="/" className="rounded-full border border-white/20 px-6 py-3 text-sm font-semibold text-white hover:bg-white/10">Home</Link>
            </div>
        </div>
    );
}
