import { useAuth } from '../../context/AuthContext';
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useEffect, useState } from "react";
import {
    FaUserCircle, FaEdit, FaHeart, FaCheckCircle,
    FaExclamationTriangle, FaPhone, FaEnvelope, FaUser,
    FaSignOutAlt, FaSave, FaTimes, FaCalendarAlt, FaHistory,
    FaMapMarkerAlt, FaLock, FaCopy, FaCheck, FaArrowRight, FaUsers,
    FaDirections, FaWhatsapp, FaExternalLinkAlt, FaClock, FaFileInvoice, FaTicketAlt
} from "react-icons/fa";
import axios from "axios";
import { API_BASE_URL, apiUrl } from "../../api/config.js";
import { getApiErrorMessage, getStatus } from "../../api/errors.js";
import { fetchMe, updateProfile } from "./Profileapi.js";
import { fetchFavourites } from "../../api/favourites.js";
import ReviewButton from "../Reviews/ReviewButton.jsx";
import CancelRequest from "../CancelRequest/CancelRequest.jsx";
import BalancePanel from "../PartPayment/BalancePanel.jsx";
import { rememberPartner, usePartnerName } from "../../utils/partner.js";
import MyCoupons from "./MyCoupons.jsx";
import BookingTicketPopup from "../BookingTicket/BookingTicketPopup.jsx";
import { isConfirmedBooking, money, WHATSAPP_NUMBER } from "../../utils/bookingTicket.js";
import { downloadReceipt, hasReceipt } from "../../utils/bookingReceipt.js";

const inputClass =
    "w-full rounded-lg border border-white/15 bg-black px-4 py-2.5 text-sm text-white outline-none transition-colors placeholder:text-gray-600 focus:border-white/50";

function Profile() {

    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const partner = usePartnerName(user);

    const [editMode, setEditMode] = useState(false);
    const [saving, setSaving] = useState(false);
    const [statusMsg, setStatusMsg] = useState("");
    const [errorMsg, setErrorMsg] = useState("");
    const [saveError, setSaveError] = useState("");

    const [profile, setProfile] = useState({
        first_name: "",
        last_name: "",
        email: "",
    });
    const [savedProfile, setSavedProfile] = useState(profile);

    // Tab state
    // null = not picked yet: show Upcoming (or Completed) first, the thing people come here for.
    const [pickedTab, setActiveTab] = useState(null);

    // Favourites
    const [favLoading, setFavLoading] = useState(false);
    const [favouriteIds, setFavouriteIds] = useState([]);
    const [favouriteEvents, setFavouriteEvents] = useState([]);

    // Bookings
    const [allBookings, setAllBookings] = useState(() => readCachedBookings(user?.uid) || []);
    const [bookingsLoading, setBookingsLoading] = useState(() => !readCachedBookings(user?.uid));
    const { current: currentBookings, previous: previousEvents } = splitBookings(allBookings);
    const previousLoading = bookingsLoading;

    // "?ticket=<booking>" shows that booking's ticket (a tapped notification, or "View ticket").
    const [searchParams, setSearchParams] = useSearchParams();
    const ticketId = searchParams.get("ticket");
    const ticketBooking = ticketId
        ? allBookings.find((b) => String(b.booking_id) === ticketId && String(b.booking_status).toUpperCase() !== "CANCELLED" && isConfirmedBooking(b))
        : null;

    useEffect(() => {
        if (!user) navigate("/");
    }, [user]);

    // Hide the success message after a few seconds.
    useEffect(() => {
        if (!statusMsg) return undefined;
        const timer = window.setTimeout(() => setStatusMsg(""), 4000);
        return () => window.clearTimeout(timer);
    }, [statusMsg]);

    // Load profile
    useEffect(() => {
        let mounted = true;
        const load = async () => {
            if (!user) return;
            setErrorMsg(""); setStatusMsg("");
            try {
                const token = await user.getIdToken();
                const me = await fetchMe(token);
                if (!mounted) return;
                rememberPartner(user.uid, me?.partner_name);
                const loaded = {
                    first_name: me?.first_name ?? "",
                    last_name: me?.last_name ?? "",
                    email: me?.email ?? "",
                };
                setProfile(loaded);
                setSavedProfile(loaded);
            } catch (err) {
                if (mounted) setErrorMsg(getApiErrorMessage(err, "Failed to load profile"));
            }
        };
        load();
        return () => { mounted = false; };
    }, [user]);

    // Load favourites
    useEffect(() => {
        let mounted = true;
        const loadFavs = async () => {
            if (!user) return;
            setFavLoading(true);
            try {
                const token = await user.getIdToken();
                const ids = await fetchFavourites(token);
                if (!mounted) return;
                setFavouriteIds(Array.isArray(ids) ? ids : []);
                const events = await Promise.all(
                    (ids || []).map(async (id) => {
                        try {
                            const res = await axios.get(apiUrl(`/events/by-uuid/${id}`));
                            return res.data;
                        } catch { return null; }
                    })
                );
                if (!mounted) return;
                setFavouriteEvents(events.filter(Boolean));
            } catch (err) {
                if (mounted) setErrorMsg(getApiErrorMessage(err, "Failed to load favourites"));
            } finally {
                if (mounted) setFavLoading(false);
            }
        };
        loadFavs();
        return () => { mounted = false; };
    }, [user]);

    // Load the signed-in user's bookings from the authenticated API.
    useEffect(() => {
        let mounted = true;
        const loadBookings = async () => {
            if (!user) return;
            try {
                const token = await user.getIdToken();
                const response = await axios.get(API_BASE_URL + "/payments/my-bookings", {
                    headers: { Authorization: "Bearer " + token },
                });
                if (!mounted) return;
                const bookings = Array.isArray(response.data?.bookings) ? response.data.bookings : [];
                setAllBookings(bookings);
                writeCachedBookings(user.uid, bookings);
            } catch (err) {
                if (mounted) setErrorMsg(getApiErrorMessage(err, "Failed to load your bookings"));
            } finally {
                if (mounted) setBookingsLoading(false);
            }
        };
        loadBookings();
        return () => { mounted = false; };
    }, [user]);

    const handleLogout = async () => { await logout(); navigate("/"); };

    const handleChange = (e) => setProfile({ ...profile, [e.target.name]: e.target.value });

    const handleCancel = () => {
        setProfile(savedProfile);
        setEditMode(false);
        setSaveError("");
    };

    const handleSave = async (e) => {
        e?.preventDefault();
        if (!user) return;

        setSaving(true);
        setSaveError("");
        setStatusMsg("");

        try {
            const token = await user.getIdToken();

            const updated = await updateProfile(token, {
                first_name: profile.first_name,
                last_name: profile.last_name,
                // An empty email isn't accepted; null leaves it unset.
                email: profile.email.trim() || null,
            });

            const next = {
                first_name: updated?.first_name ?? profile.first_name,
                last_name: updated?.last_name ?? profile.last_name,
                email: updated?.email ?? profile.email,
            };
            setProfile(next);
            setSavedProfile(next);

            setEditMode(false);
            setStatusMsg("Profile updated successfully.");

        } catch (err) {
            setSaveError(getStatus(err) === 422
                ? "Please check your details. The email address doesn't look right."
                : getStatus(err) === 409
                    ? "This email is already used by another account. Please use a different email, or sign in with that account's phone number."
                    : getApiErrorMessage(err, "Couldn't save your details. Please try again."));
        } finally {
            setSaving(false);
        }
    };

    if (!user) return null;

    const displayName = (savedProfile.first_name || savedProfile.last_name)
        ? `${savedProfile.first_name} ${savedProfile.last_name}`.trim()
        : "Explorer";
    const initials = `${savedProfile.first_name?.[0] ?? ""}${savedProfile.last_name?.[0] ?? ""}`.toUpperCase();
    const profileIncomplete = !savedProfile.first_name || !savedProfile.email;

    const tabs = [
        { key: "bookings", label: "Upcoming", icon: <FaCalendarAlt className="text-[11px]" />, count: currentBookings.length, loading: bookingsLoading },
        { key: "previous", label: "Completed", icon: <FaHistory className="text-[11px]" />, count: previousEvents.length, loading: previousLoading },
        { key: "favourites", label: "Favourites", icon: <FaHeart className="text-[11px]" />, count: favouriteIds.length, loading: favLoading },
    ];
    const activeTab = pickedTab
        || (!bookingsLoading && !currentBookings.length && previousEvents.length ? "previous"
            : !bookingsLoading && !currentBookings.length && !previousEvents.length && favouriteIds.length ? "favourites"
                : "bookings");

    return (
        <div className="min-h-screen w-full min-w-0 max-w-full overflow-x-clip bg-black text-white">

            {ticketBooking && (
                <BookingTicketPopup booking={ticketBooking} user={user} onClose={() => setSearchParams({}, { replace: true })} />
            )}

            {/* ── Hero Banner ── */}
            <div className="relative h-40 overflow-hidden sm:h-64">
                <img
                    src="https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1800&q=70"
                    alt=""
                    aria-hidden="true"
                    className="h-full w-full object-cover"
                    style={{ filter: "brightness(0.4) grayscale(0.2)" }}
                />
                <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-black/20 to-black" />
            </div>

            {/* ── Page body ── */}
            <div className="w-full min-w-0 max-w-full px-4 pb-24 sm:px-6 lg:px-8">
                <div className="mx-auto w-full min-w-0 max-w-5xl">

                    {partner && (
                        <nav aria-label="Your pages" className="relative z-10 mb-16 flex w-fit rounded-full border border-white/15 bg-black/60 p-1 text-sm font-medium sm:mb-20">
                            <Link to="/partner" className="inline-flex min-h-9 items-center rounded-full px-4 text-gray-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60">Dashboard</Link>
                            <span aria-current="page" className="inline-flex min-h-9 items-center rounded-full bg-white px-4 text-black">My profile</span>
                        </nav>
                    )}

                    {/* ── Avatar row ── */}
                    <div className="relative z-10 -mt-12 flex flex-col gap-4 sm:-mt-16 sm:flex-row sm:items-end sm:gap-5">

                        <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-full border-4 border-black bg-neutral-900 shadow-2xl ring-1 ring-white/15 sm:h-32 sm:w-32">
                            {initials
                                ? <span className="select-none font-bebas text-4xl tracking-wider text-white sm:text-5xl">{initials}</span>
                                : <FaUserCircle className="text-6xl text-gray-500" />
                            }
                        </div>

                        <div className="min-w-0 flex-1 pb-1">
                            <p className="text-[11px] uppercase tracking-[0.2em] text-gray-500">My profile</p>
                            <h1 className="mt-0.5 break-words font-bebas text-3xl leading-tight tracking-wider text-white sm:text-5xl">
                                {displayName}
                            </h1>
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-400">
                                {user.phoneNumber && (
                                    <span className="inline-flex items-center gap-2">
                                        <FaPhone className="-scale-x-100 rotate-45 text-[11px] text-gray-500" />
                                        {user.phoneNumber}
                                    </span>
                                )}
                                {savedProfile.email && (
                                    <span className="inline-flex min-w-0 items-center gap-2">
                                        <FaEnvelope className="shrink-0 text-[11px] text-gray-500" />
                                        <span className="truncate">{savedProfile.email}</span>
                                    </span>
                                )}
                            </div>
                        </div>

                        <div className="flex w-full shrink-0 items-center gap-2.5 pb-1 sm:w-auto">
                            {!editMode && (
                                <button
                                    type="button"
                                    onClick={() => setEditMode(true)}
                                    className="flex flex-1 items-center justify-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black transition-colors hover:bg-gray-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 sm:flex-none"
                                >
                                    <FaEdit className="text-xs" /> Edit profile
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={handleLogout}
                                className="flex flex-1 items-center justify-center gap-2 rounded-full border border-white/15 px-5 py-2.5 text-sm font-medium text-gray-300 transition-colors hover:border-red-400/50 hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 sm:flex-none"
                            >
                                <FaSignOutAlt className="text-xs" /> Log out
                            </button>
                        </div>
                    </div>

                    {/* ── Quick stats (also act as tab shortcuts) ── */}
                    <div className="mt-7 grid grid-cols-3 gap-2.5 sm:gap-4">
                        {tabs.map((tab) => (
                            <button
                                key={tab.key}
                                type="button"
                                onClick={() => {
                                    setActiveTab(tab.key);
                                    document.getElementById("profile-activity")?.scrollIntoView({ behavior: "smooth", block: "start" });
                                }}
                                className="group rounded-xl border border-white/10 bg-white/[0.02] p-3 text-left transition-colors hover:border-white/30 hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 sm:p-5"
                            >
                                <span className="flex items-center gap-2 text-[10px] uppercase tracking-wider text-gray-500 sm:text-xs">
                                    <span className="hidden sm:inline">{tab.icon}</span>
                                    {tab.label}
                                </span>
                                <span className="mt-1 block font-bebas text-3xl leading-none tracking-wide text-white sm:text-4xl">
                                    {tab.loading ? <span className="inline-block h-7 w-8 animate-pulse rounded bg-white/10 align-middle" /> : tab.count}
                                </span>
                            </button>
                        ))}
                    </div>

                    {/* ── Messages ── */}
                    {errorMsg && (
                        <div className="mt-6" role="status" aria-live="polite">
                            <div className="flex items-center gap-2.5 rounded-lg border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                                <FaExclamationTriangle className="shrink-0" /> {errorMsg}
                            </div>
                        </div>
                    )}

                    {/* ── Coupon codes made for this customer ── */}
                    <MyCoupons user={user} />


                    {/* ── Activity tabs ── */}
                    <section id="profile-activity" className="mt-8 scroll-mt-6">
                        <div
                            role="tablist"
                            aria-label="Your activity"
                            className="mb-6 flex w-full min-w-0 max-w-full gap-2 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                        >
                            {tabs.map((tab) => {
                                const active = activeTab === tab.key;
                                return (
                                    <button
                                        key={tab.key}
                                        type="button"
                                        role="tab"
                                        aria-selected={active}
                                        onClick={() => setActiveTab(tab.key)}
                                        className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 py-2 text-xs font-medium transition-colors sm:text-sm ${active
                                            ? "border-white bg-white text-black"
                                            : "border-white/15 text-gray-400 hover:border-white/40 hover:text-white"
                                            }`}
                                    >
                                        {tab.icon}
                                        {tab.label}
                                        {tab.count > 0 && (
                                            <span className={`rounded-full px-1.5 text-[11px] ${active ? "bg-black/10" : "bg-white/10"}`}>
                                                {tab.count}
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>

                        <div className="w-full min-w-0 max-w-full">
                            {activeTab === "favourites" && (
                                <FavouritesTab loading={favLoading} favourites={favouriteEvents} />
                            )}
                            {activeTab === "bookings" && (
                                <BookingsTab
                                    loading={bookingsLoading}
                                    bookings={currentBookings}
                                    emptyIcon={<FaCalendarAlt />}
                                    emptyTitle="No upcoming bookings"
                                    emptyText="Once you book an adventure, your tickets and trip details will appear here."
                                    showExplore
                                />
                            )}
                            {activeTab === "previous" && (
                                <BookingsTab
                                    loading={previousLoading}
                                    bookings={previousEvents}
                                    emptyIcon={<FaHistory />}
                                    emptyTitle="No completed trips yet"
                                    emptyText="Adventures move here after their return date."
                                    past
                                />
                            )}
                        </div>
                    </section>

                    {/* ── Account details ── */}
                    <form
                        onSubmit={handleSave}
                        className="mt-10 w-full min-w-0 max-w-full overflow-hidden rounded-xl border border-white/10 bg-neutral-950"
                    >
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-4 sm:px-6">
                            <div className="flex items-center gap-3">
                                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-white">
                                    <FaUser className="text-xs" />
                                </span>
                                <div>
                                    <h2 className="text-sm font-semibold text-white">Account details</h2>
                                    <p className="text-xs text-gray-500">
                                        {editMode ? "Update your name and email, then save." : "Used for your bookings and tickets."}
                                    </p>
                                </div>
                            </div>
                            {!editMode && profileIncomplete && (
                                <button
                                    type="button"
                                    onClick={() => setEditMode(true)}
                                    className="text-xs font-medium text-white underline underline-offset-4 hover:text-gray-300"
                                >
                                    Complete your profile
                                </button>
                            )}
                        </div>

                        <dl className="grid grid-cols-1 gap-x-6 gap-y-5 p-4 sm:grid-cols-2 sm:p-6">
                            <Field label="First name" htmlFor="first_name">
                                {editMode ? (
                                    <input id="first_name" name="first_name" value={profile.first_name} onChange={handleChange} placeholder="Enter your first name" autoComplete="given-name" className={inputClass} />
                                ) : <Value text={savedProfile.first_name} />}
                            </Field>

                            <Field label="Last name" htmlFor="last_name">
                                {editMode ? (
                                    <input id="last_name" name="last_name" value={profile.last_name} onChange={handleChange} placeholder="Enter your last name" autoComplete="family-name" className={inputClass} />
                                ) : <Value text={savedProfile.last_name} />}
                            </Field>

                            <Field label="Email address" htmlFor="email">
                                {editMode ? (
                                    <>
                                        <input id="email" name="email" type="email" required={Boolean(savedProfile.email)} value={profile.email} onChange={handleChange} placeholder="your.email@example.com" autoComplete="email" className={inputClass} />
                                        <p className="mt-2 flex items-start gap-2 text-xs leading-relaxed text-gray-500">
                                            <FaEnvelope className="mt-0.5 shrink-0 text-[10px]" />
                                            Booking confirmations and important updates are sent here.
                                        </p>
                                    </>
                                ) : <Value text={savedProfile.email} breakAll />}
                            </Field>

                            <Field label="Phone number">
                                <div className="flex items-center gap-2 py-2.5 text-sm text-gray-300">
                                    {user.phoneNumber || "—"}
                                    <span className="inline-flex items-center gap-1 rounded-full border border-white/10 px-2 py-0.5 text-[10px] uppercase tracking-wider text-gray-500" title="Your phone number is used to sign in and can't be changed here.">
                                        <FaLock className="text-[8px]" /> Sign-in
                                    </span>
                                </div>
                            </Field>
                        </dl>

                        {/* Result of saving, next to the button so it is always seen. */}
                        <div role="status" aria-live="polite">
                            {(saveError || statusMsg) && (
                                <p className={`mx-4 mb-4 flex items-start gap-2.5 rounded-lg border px-4 py-3 text-sm sm:mx-6 ${saveError ? "border-red-500/25 bg-red-500/10 text-red-200" : "border-white/15 bg-white/[0.04] text-gray-100"}`}>
                                    {saveError
                                        ? <FaExclamationTriangle className="mt-0.5 shrink-0" />
                                        : <FaCheckCircle className="mt-0.5 shrink-0 text-emerald-400" />}
                                    {saveError || statusMsg}
                                </p>
                            )}
                        </div>

                        {editMode && (
                            <div className="flex flex-col-reverse gap-2.5 border-t border-white/10 px-4 py-4 sm:flex-row sm:justify-end sm:px-6">
                                <button
                                    type="button"
                                    onClick={handleCancel}
                                    disabled={saving}
                                    className="flex items-center justify-center gap-2 rounded-full border border-white/15 px-5 py-2.5 text-sm font-medium text-gray-300 transition-colors hover:border-white/40 hover:text-white disabled:opacity-50"
                                >
                                    <FaTimes className="text-xs" /> Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={saving}
                                    className="flex items-center justify-center gap-2 rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-black transition-colors hover:bg-gray-200 disabled:opacity-60"
                                >
                                    {saving
                                        ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-black/20 border-t-black" />
                                        : <FaSave className="text-xs" />}
                                    {saving ? "Saving…" : "Save changes"}
                                </button>
                            </div>
                        )}
                    </form>

                </div>
            </div>
        </div>
    );
}

/* ── Bookings kept on this device, so the list shows at once next time ── */

const CACHE_PREFIX = "lta_my_bookings_"; // cleared on log out (AuthContext)

function readCachedBookings(uid) {
    if (!uid) return null;
    try {
        const saved = JSON.parse(localStorage.getItem(CACHE_PREFIX + uid) || "null");
        return Array.isArray(saved) ? saved : null;
    } catch {
        return null;
    }
}

function writeCachedBookings(uid, bookings) {
    try { localStorage.setItem(CACHE_PREFIX + uid, JSON.stringify(bookings)); } catch { /* storage full or private mode */ }
}

/** Trips that are over go to "Completed"; the rest are "Upcoming". */
function splitBookings(bookings) {
    const current = [];
    const previous = [];
    const now = Date.now();
    bookings.forEach((booking) => {
        const endDate = booking.end_datetime ? new Date(booking.end_datetime).getTime() : NaN;
        if (Number.isFinite(endDate) && endDate < now) previous.push(booking);
        else current.push(booking);
    });
    return { current, previous };
}

/* ── Small building blocks ── */

function Field({ label, htmlFor, children }) {
    return (
        <div className="min-w-0">
            <dt>
                <label htmlFor={htmlFor} className="text-[11px] uppercase tracking-wider text-gray-500">{label}</label>
            </dt>
            <dd className="mt-1.5">{children}</dd>
        </div>
    );
}

function Value({ text, breakAll }) {
    return (
        <p className={`py-2.5 text-sm ${text ? "text-white" : "italic text-gray-600"} ${breakAll ? "[overflow-wrap:anywhere]" : "break-words"}`}>
            {text || "Not added yet"}
        </p>
    );
}

function EmptyState({ icon, title, text, showExplore }) {
    return (
        <div className="rounded-xl border border-dashed border-white/15 px-6 py-16 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-white/[0.06] text-xl text-gray-400">
                {icon}
            </span>
            <p className="mt-4 text-base font-medium text-white">{title}</p>
            <p className="mx-auto mt-1.5 max-w-sm text-sm text-gray-500">{text}</p>
            {showExplore && (
                <Link
                    to="/"
                    className="mt-6 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black transition-colors hover:bg-gray-200"
                >
                    Explore adventures <FaArrowRight className="text-xs" />
                </Link>
            )}
        </div>
    );
}

/* ── Tab Components ── */

function FavouritesTab({ loading, favourites }) {
    if (loading) {
        return (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3" aria-label="Loading favourites">
                {[0, 1, 2].map((key) => (
                    <div key={key} className="overflow-hidden rounded-xl border border-white/10">
                        <div className="aspect-[16/10] animate-pulse bg-white/[0.06]" />
                        <div className="space-y-2 p-4">
                            <div className="h-4 w-3/4 animate-pulse rounded bg-white/10" />
                            <div className="h-3 w-1/2 animate-pulse rounded bg-white/[0.06]" />
                        </div>
                    </div>
                ))}
            </div>
        );
    }

    if (!favourites.length) {
        return (
            <EmptyState
                icon={<FaHeart />}
                title="No favourites yet"
                text="Tap the + on any adventure to save it here for later."
                showExplore
            />
        );
    }

    return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
            {favourites.map((ev) => (
                <Link
                    key={ev.event_uuid ?? ev.id}
                    to={`/eventDetails/${ev.id}`}
                    className="group block overflow-hidden rounded-xl border border-white/10 bg-neutral-950 transition-colors hover:border-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                >
                    <div className="relative aspect-[16/10] overflow-hidden bg-neutral-900">
                        {ev.cover_image_url ? (
                            <img
                                src={ev.cover_image_url}
                                alt={ev.title}
                                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                                loading="lazy"
                            />
                        ) : (
                            <div className="flex h-full items-center justify-center text-xs text-gray-600">Photo coming soon</div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                        <span className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-white text-black shadow" aria-label="Saved">
                            <FaHeart className="text-xs" />
                        </span>
                    </div>
                    <div className="p-4">
                        <p className="line-clamp-1 text-sm font-semibold text-white">{ev.title}</p>
                        {ev.location ? (
                            <p className="mt-1 flex items-center gap-1.5 text-xs text-gray-400">
                                <FaMapMarkerAlt className="shrink-0 text-[10px] text-gray-500" />
                                <span className="line-clamp-1">{ev.location}</span>
                            </p>
                        ) : ev.short_description && (
                            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-gray-500">{ev.short_description}</p>
                        )}
                        <span className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-gray-300 group-hover:text-white">
                            View details <FaArrowRight className="text-[10px] transition-transform group-hover:translate-x-0.5" />
                        </span>
                    </div>
                </Link>
            ))}
        </div>
    );
}

const prettyStatus = (value, fallback) => {
    const text = String(value || fallback).replaceAll("_", " ").toLowerCase();
    return text.charAt(0).toUpperCase() + text.slice(1);
};

const formatDate = (value) => {
    if (!value) return "To be confirmed";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? value
        : date.toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
};

const formatAmount = (amount, currency) => money(amount, currency);

const PAYMENT_TONE = {
    PAID: "bg-emerald-400",
    SUCCESS: "bg-emerald-400",
    CAPTURED: "bg-emerald-400",
    COMPLETED: "bg-emerald-400",
    CONFIRMED: "bg-emerald-400",
    PENDING: "bg-amber-400",
    CREATED: "bg-amber-400",
    FAILED: "bg-red-400",
    CANCELLED: "bg-red-400",
    REFUNDED: "bg-sky-400",
    PARTIALLY_REFUNDED: "bg-sky-400",
};

const PAID = ["PAID", "SUCCESS", "CAPTURED", "COMPLETED", "CONFIRMED"];
const WAITING = ["PENDING", "CREATED"];

/** Same small pill as before, but paid is clearly green and pending is faded. */
function StatusPill({ status, fallback }) {
    const key = String(status || fallback).toUpperCase();
    const look = PAID.includes(key)
        ? "border-emerald-400/60 bg-emerald-500/90 text-white"
        : WAITING.includes(key)
            ? "border-white/10 bg-black/40 text-gray-400 opacity-70"
            : "border-white/15 bg-black/40 text-gray-200";
    return (
        <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${look}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${PAID.includes(key) ? "bg-white" : PAYMENT_TONE[key] || "bg-gray-400"}`} />
            {prettyStatus(status, fallback)}
        </span>
    );
}

function CopyReference({ id }) {
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(String(id));
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1800);
        } catch { /* clipboard not available */ }
    };
    return (
        <button
            type="button"
            onClick={copy}
            className="inline-flex min-w-0 max-w-full items-center gap-2 text-left text-xs text-gray-500 transition-colors hover:text-white"
            title="Copy booking reference"
        >
            <span className="shrink-0">Ref</span>
            <span className="min-w-0 truncate font-mono text-gray-400">{id}</span>
            {copied ? <FaCheck className="shrink-0 text-[10px] text-emerald-400" /> : <FaCopy className="shrink-0 text-[10px]" />}
        </button>
    );
}

function BookingCards({ bookings, past }) {
    return (
        <div className="space-y-4">
            {bookings.map((booking) => (
                <article key={booking.booking_id} className={`overflow-hidden rounded-xl border border-white/10 bg-neutral-950 sm:flex ${WAITING.includes(String(booking.payment_status || "").toUpperCase()) ? "opacity-60" : ""}`}>
                    <div className="relative h-40 shrink-0 bg-neutral-900 sm:h-auto sm:w-56">
                        {booking.event_cover_image_url && (
                            <img
                                src={booking.event_cover_image_url}
                                alt={booking.event_title || "Booked event"}
                                className={`h-full w-full object-cover ${past ? "grayscale-[60%]" : ""}`}
                                loading="lazy"
                            />
                        )}
                        <div className="absolute left-3 top-3">
                            <StatusPill status={booking.payment_status} fallback="Unknown" />
                        </div>
                    </div>

                    <div className="min-w-0 flex-1 p-4 sm:p-5">
                        <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                                <h3 className="break-words text-base font-semibold text-white sm:text-lg">{booking.event_title || "Adventure event"}</h3>
                                {booking.event_location && (
                                    <p className="mt-1 flex items-center gap-1.5 text-sm text-gray-400">
                                        <FaMapMarkerAlt className="shrink-0 text-[11px] text-gray-500" /> {booking.event_location}
                                    </p>
                                )}
                            </div>
                            <div className="shrink-0 text-right">
                                <p className="text-[10px] uppercase tracking-wider text-gray-500">{past ? "Paid" : "Total"}</p>
                                <p className="text-xl font-semibold text-white">{formatAmount(booking.final_amount, booking.currency)}</p>
                                {Number(booking.balance_due) > 0 && (
                                    <p className="mt-0.5 text-[11px] text-amber-200">{formatAmount(booking.amount_paid, booking.currency)} paid</p>
                                )}
                            </div>
                        </div>

                        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg border border-white/10 bg-white/[0.02] p-3 text-sm sm:grid-cols-4">
                            <Info label="Departure" value={formatDate(booking.start_datetime)} />
                            <Info label="Return" value={formatDate(booking.end_datetime)} />
                            <Info
                                label="Pickup"
                                value={
                                    <>
                                        {[booking.pickup_point, booking.pickup_city].filter(Boolean).join(", ") || "Not specified"}
                                        {booking.pickup_datetime && (
                                            <span className="mt-0.5 flex items-center gap-1.5 text-gray-400">
                                                <FaClock className="shrink-0 text-[10px]" /> {formatTime(booking.pickup_datetime)}
                                            </span>
                                        )}
                                    </>
                                }
                            />
                            <Info
                                label="Travellers"
                                value={
                                    <span className="inline-flex items-center gap-1.5">
                                        <FaUsers className="text-[11px] text-gray-500" />
                                        {booking.number_of_people || "—"}
                                    </span>
                                }
                            />
                        </dl>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                            <p className="text-xs text-gray-500">
                                Booking: <span className="text-gray-200">{prettyStatus(booking.booking_status, "Pending")}</span>
                            </p>
                            <CopyReference id={booking.booking_id} />
                        </div>

                        {!past && <BalancePanel booking={booking} />}

                        <BookingActions booking={booking} past={past} />
                    </div>
                </article>
            ))}
        </div>
    );
}

const formatTime = (value) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? value
        : date.toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
};

const actionClass =
    "inline-flex items-center justify-center gap-2 rounded-full border border-white/15 px-3.5 py-2 text-xs font-medium text-gray-200 transition-colors hover:border-white/40 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:opacity-60";

function BookingActions({ booking, past }) {
    const { user } = useAuth();
    const [, setSearchParams] = useSearchParams();
    const [receiptState, setReceiptState] = useState("idle");
    const [receiptError, setReceiptError] = useState("");
    const cancelled = String(booking.booking_status).toUpperCase() === "CANCELLED";
    const confirmed = !cancelled && isConfirmedBooking(booking);
    const pickup = [booking.pickup_point, booking.pickup_city].filter(Boolean).join(", ");
    const mapsUrl = pickup
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(pickup)}`
        : null;
    const tripDate = booking.start_datetime ? formatDate(booking.start_datetime) : "";
    const helpText = [
        `Hi Living The Adventure, I need help with my booking.`,
        `Event: ${booking.event_title || "Adventure event"}`,
        tripDate && `Date: ${tripDate}`,
        `Booking reference: ${booking.booking_id}`,
    ].filter(Boolean).join("\n");
    const whatsappUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(helpText)}`;

    const handleReceipt = async () => {
        setReceiptState("loading");
        setReceiptError("");
        try {
            await downloadReceipt(user, booking.booking_id);
            setReceiptState("idle");
        } catch (err) {
            setReceiptState("error");
            setReceiptError(err.message || "Couldn't get the receipt.");
        }
    };
    const showReceipt = hasReceipt(booking);

    return (
        <div className="mt-4 border-t border-white/10 pt-4">
            {!confirmed && !cancelled && !past && (
                <p className="mb-3 text-xs leading-relaxed text-gray-500">
                    Your ticket will be ready once the payment is confirmed. Paid but still pending? Message us on WhatsApp.
                </p>
            )}
            <div className="flex flex-wrap gap-2">
                {past && confirmed && <ReviewButton booking={booking} />}
                {confirmed && (
                    <button
                        type="button"
                        onClick={() => setSearchParams({ ticket: booking.booking_id }, { replace: true })}
                        className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-black transition-colors hover:bg-gray-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                    >
                        <FaTicketAlt className="text-[12px]" /> View ticket
                    </button>
                )}
                {showReceipt && (
                    <button type="button" onClick={handleReceipt} disabled={receiptState === "loading"} className={actionClass}>
                        {receiptState === "loading"
                            ? <span className="h-3 w-3 animate-spin rounded-full border-2 border-white/20 border-t-white" />
                            : <FaFileInvoice className="text-[11px]" />}
                        {receiptState === "loading" ? "Preparing…" : receiptState === "error" ? "Try again" : "Receipt"}
                    </button>
                )}
                {mapsUrl && !past && !cancelled && (
                    <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className={actionClass}>
                        <FaDirections className="text-[12px]" /> Pickup directions
                    </a>
                )}
                <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className={actionClass}>
                    <FaWhatsapp className="text-[13px]" /> {past ? "Contact us" : "Need help?"}
                </a>
                {booking.event_id && (
                    <Link to={`/eventDetails/${booking.event_id}`} className={actionClass}>
                        <FaExternalLinkAlt className="text-[10px]" /> {past ? "Book again" : "View event"}
                    </Link>
                )}
            </div>
            {receiptError && <p role="alert" className="mt-2 text-xs text-red-400">{receiptError}</p>}
            {!past && (
                <CancelRequest
                    booking={booking}
                    cancellable={String(booking.booking_status).toUpperCase() === "CONFIRMED"}
                />
            )}
        </div>
    );
}

function Info({ label, value }) {
    return (
        <div className="min-w-0">
            <dt className="text-[10px] uppercase tracking-wider text-gray-500">{label}</dt>
            <dd className="mt-0.5 break-words text-[13px] leading-snug text-gray-200">{value}</dd>
        </div>
    );
}

function BookingsTab({ loading, bookings, emptyIcon, emptyTitle, emptyText, showExplore, past }) {
    if (loading) {
        return (
            <div className="space-y-4" aria-label="Loading bookings">
                {[0, 1].map((key) => (
                    <div key={key} className="overflow-hidden rounded-xl border border-white/10 sm:flex">
                        <div className="h-40 animate-pulse bg-white/[0.06] sm:h-44 sm:w-56" />
                        <div className="flex-1 space-y-3 p-5">
                            <div className="h-5 w-1/2 animate-pulse rounded bg-white/10" />
                            <div className="h-3 w-1/3 animate-pulse rounded bg-white/[0.06]" />
                            <div className="h-16 animate-pulse rounded-lg bg-white/[0.04]" />
                        </div>
                    </div>
                ))}
            </div>
        );
    }

    if (!bookings.length) {
        return <EmptyState icon={emptyIcon} title={emptyTitle} text={emptyText} showExplore={showExplore} />;
    }
    return <BookingCards bookings={bookings} past={past} />;
}

export default Profile;
