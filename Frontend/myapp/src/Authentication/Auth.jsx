import { useState, useEffect, useRef } from "react";
import axios from "axios";
import { signInWithPhoneNumber } from "firebase/auth";
import { auth } from "./firebase";
import { freshRecaptcha } from "./recaptcha.js";
import { apiUrl } from "../api/config.js";
import { rememberPartner } from "../utils/partner.js";
import { FaCheckCircle, FaChevronDown, FaExclamationCircle, FaSpinner } from "react-icons/fa";
import logo from "../assets/livinglogowhite.png";
import { Link, useLocation, useNavigate } from "react-router-dom";

const normalizePhone = (phone) => {
    const digits = phone.replace(/\D/g, "");
    if (digits.length === 10) return `+91${digits}`;
    if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
    throw new Error("Enter valid Indian phone number");
};

// Pasted or auto-filled numbers often come with the country code.
const tenDigits = (value) => {
    const digits = value.replace(/\D/g, "");
    return (digits.length >= 12 && digits.startsWith("91") ? digits.slice(2) : digits).slice(0, 10);
};

const labelClass = "mb-2 block text-sm font-medium text-white/85";
// 16px text: anything smaller makes iPhones zoom in when the field is tapped.
const fieldClass =
    "h-14 w-full rounded-xl border border-white/25 bg-white/[0.06] px-4 text-base text-white outline-none transition-colors placeholder:text-white/50 hover:border-white/40 focus:border-amber-300 focus:ring-2 focus:ring-amber-300/40 aria-invalid:border-red-400";
const linkClass =
    "rounded font-medium text-white underline decoration-white/40 underline-offset-4 transition-colors hover:decoration-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300";

/** One line under the fields. Its space is always kept, so nothing moves when a message appears. */
function Message({ error, success, hint }) {
    return (
        <div className="min-h-14 pb-2 pt-2 text-sm leading-5">
            {error ? (
                <p id="auth-error" role="alert" className="flex gap-2 text-red-300">
                    <FaExclamationCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                </p>
            ) : success ? (
                <p role="status" className="flex gap-2 text-emerald-300">
                    <FaCheckCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{success}</span>
                </p>
            ) : (
                hint && <p className="text-white/70">{hint}</p>
            )}
        </div>
    );
}

/** Six boxes drawn under one real input, so pasting and the phone's code auto-fill keep working. */
function CodeInput({ value, onChange, readOnly, invalid }) {
    return (
        <div className="group relative grid grid-cols-6 gap-2">
            {Array.from({ length: 6 }, (_, i) => (
                <span
                    key={i}
                    aria-hidden="true"
                    className={`flex h-14 items-center justify-center rounded-xl border bg-white/[0.06] text-xl font-semibold tabular-nums text-white transition-colors ${invalid ? "border-red-400" : value[i] ? "border-white/50" : "border-white/25"} ${i === Math.min(value.length, 5) ? "group-focus-within:border-amber-300 group-focus-within:ring-2 group-focus-within:ring-amber-300/40" : ""}`}
                >
                    {value[i]}
                </span>
            ))}
            <input
                id="otp-input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={value}
                onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, 6))}
                readOnly={readOnly}
                aria-invalid={invalid}
                aria-describedby={invalid ? "auth-error" : undefined}
                className="absolute inset-0 h-full w-full cursor-text text-base opacity-0"
            />
        </div>
    );
}

/** Sign in (/auth) and create an account (/signup): the same steps, worded for each. */
export default function Auth({ signup = false }) {
    const location = useLocation();
    const navigate = useNavigate();
    const partnerName = useRef(null); // set when this number belongs to a travel partner
    const [phone, setPhone] = useState("");
    const [otp, setOtp] = useState("");
    const [confirmation, setConfirmation] = useState(null);
    const [otpSent, setOtpSent] = useState(false);
    const [otpVerified, setOtpVerified] = useState(false);
    const [profileRequired, setProfileRequired] = useState(false);
    const [profile, setProfile] = useState({
        first_name: "",
        last_name: "",
        email: "",
        gender: "",
    });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [timer, setTimer] = useState(0);

    useEffect(() => {
        if (!timer) return undefined;
        const interval = setInterval(() => setTimer((value) => value - 1), 1000);
        return () => clearInterval(interval);
    }, [timer]);

    useEffect(() => {
        if (otpVerified) document.getElementById("first-name")?.focus();
        else if (otpSent) document.getElementById("otp-input")?.focus();
    }, [otpSent, otpVerified]);

    // Straight back to the field that needs fixing.
    useEffect(() => {
        if (error) document.getElementById(otpSent ? "otp-input" : "phone-input")?.focus();
    }, [error, otpSent]);

    const sendOtp = async () => {
        setError("");
        setSuccess("");
        const digits = phone.replace(/\D/g, "");
        if (digits.length !== 10) {
            setError("Enter a valid 10-digit Indian mobile number.");
            return;
        }

        setLoading(true);
        try {
            const result = await signInWithPhoneNumber(
                auth,
                normalizePhone(phone),
                freshRecaptcha()
            );
            setConfirmation(result);
            setOtpSent(true);
            setTimer(60);
            setSuccess("Code sent. It can take a few seconds to arrive.");
        } catch (err) {
            console.error(err);
            if (err.code === "auth/invalid-phone-number") setError("That phone number is invalid.");
            else if (err.code === "auth/too-many-requests") setError("Too many attempts. Please try again later.");
            else setError(err.message?.includes("valid Indian") ? err.message : "Couldn't send the code. Please try again.");
        } finally {
            setLoading(false);
        }
    };

    const verifyOtp = async () => {
        setError("");
        setSuccess("");
        if (otp.length !== 6) {
            setError("Enter the 6-digit verification code.");
            return;
        }
        if (!confirmation) {
            setError("Your verification session expired. Please request a new code.");
            return;
        }

        setLoading(true);
        try {
            const result = await confirmation.confirm(otp);
            await checkUser(await result.user.getIdToken());
        } catch (err) {
            console.error(err);
            if (err.code === "auth/invalid-verification-code") setError("That code doesn't match. Please try again.");
            else if (err.code === "auth/code-expired") setError("That code has expired. Request a new one.");
            else setError("Verification failed. Please try again.");
        } finally {
            setLoading(false);
        }
    };

    // Back to the page they came from (a trip, say). Otherwise travel partners start on their dashboard.
    const goOn = () => {
        const home = partnerName.current ? "/partner" : "/";
        navigate(location.state?.returnTo || location.state?.from || home, { replace: true });
    };

    const checkUser = async (token) => {
        try {
            const res = await axios.post(apiUrl("/auth/firebase/verify"), {}, {
                headers: { Authorization: `Bearer ${token}` },
            });

            partnerName.current = res.data.partner_name || null;
            if (auth.currentUser) rememberPartner(auth.currentUser.uid, partnerName.current);

            if (res.data.status === "LOGIN") {
                goOn();
            } else if (res.data.status === "SIGNUP_REQUIRED") {
                setOtpVerified(true);
                setProfileRequired(true);
                setSuccess("");
            } else {
                setError("We couldn't determine your account status. Please try again.");
            }
        } catch (err) {
            console.error(err);
            setError("We couldn't verify your account right now. Please try again.");
        }
    };

    const completeSignup = async () => {
        setError("");
        setSuccess("");
        if (!profile.first_name.trim() || !profile.last_name.trim() || !profile.email.trim() || !profile.gender) {
            setError("Please complete all profile fields.");
            return;
        }
        const email = profile.email.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            setError("Enter a valid email address.");
            return;
        }
        if (!auth.currentUser) {
            setError("Your verification session expired. Please verify your phone again.");
            setOtpSent(false);
            setOtpVerified(false);
            setProfileRequired(false);
            return;
        }

        setLoading(true);
        try {
            const token = await auth.currentUser.getIdToken();
            await axios.post(apiUrl("/auth/signup/complete"), {
                first_name: profile.first_name.trim(),
                last_name: profile.last_name.trim(),
                email,
                gender: profile.gender,
            }, { headers: { Authorization: `Bearer ${token}` } });
            setSuccess("Your account is ready. Continuing...");
            goOn();
        } catch (err) {
            console.error(err);
            if (err.response?.status === 409) setError(err.response?.data?.detail || "This phone number or email is already registered.");
            else if (err.response?.status === 422) setError("Please check your details and try again.");
            else setError("We couldn't create your account. Please try again.");
        } finally {
            setLoading(false);
        }
    };

    const handleResend = () => {
        setOtp("");
        setConfirmation(null);
        sendOtp();
    };

    const changeNumber = () => {
        setOtp("");
        setOtpSent(false);
        setConfirmation(null);
        setTimer(0);
        setError("");
        setSuccess("");
        setTimeout(() => document.getElementById("phone-input")?.focus());
    };

    const submit = (event) => {
        event.preventDefault();
        if (loading) return;
        if (profileRequired) completeSignup();
        else if (otpSent) verifyOtp();
        else sendOtp();
    };

    const updateProfile = (field, value) => {
        setProfile((current) => ({ ...current, [field]: value }));
        setError("");
    };

    const step = profileRequired ? "details" : otpSent ? "code" : "phone";
    const { title, text, button, busy } = {
        phone: {
            title: signup ? "Create your account" : "Welcome back",
            text: location.state?.booking ? `${signup ? "Create your account" : "Sign in"} to finish booking. Your trip choices are saved.` : signup ? "Start with your mobile number. Your name and email come next." : "Sign in with your mobile number.",
            button: "Send verification code",
            busy: "Sending code…",
        },
        code: {
            title: "Enter your code",
            text: <>We sent a 6-digit code to <span className="whitespace-nowrap font-medium text-white">+91 {phone.slice(0, 5)} {phone.slice(5)}</span></>,
            button: "Verify and continue",
            busy: confirmation ? "Checking code…" : "Sending code…",
        },
        details: {
            title: "Your details",
            text: "Your number is verified. Add these to finish your account.",
            button: "Create account",
            busy: "Creating account…",
        },
    }[step];

    return (
        <main className="relative min-h-dvh bg-black text-white lg:grid lg:grid-cols-2">
            <div className="relative h-48 overflow-hidden sm:h-64 lg:sticky lg:top-0 lg:h-dvh">
                <img
                    src="/service-photos/company-trek.webp"
                    alt=""
                    fetchPriority="high"
                    className="h-full w-full object-cover object-[50%_53%]"
                />
                <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-transparent via-60% to-black lg:to-black/80" />
                <p className="absolute inset-x-10 bottom-10 hidden max-w-md text-lg leading-7 lg:block">
                    Fort treks, waterfall rappelling and group tours with Living The Adventure, Pune
                </p>
            </div>

            {/* Level with the round back button (Nav/BackButton.jsx) */}
            <Link
                to="/"
                aria-label="Living the Adventure home"
                className="absolute left-[52px] top-[calc(env(safe-area-inset-top)+0.25rem)] z-20 flex h-14 items-center rounded-xl px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:left-16 sm:top-2"
            >
                <img src={logo} alt="" className="h-14 w-auto max-w-none" />
            </Link>

            <section className="mx-auto w-full max-w-[448px] px-4 pb-12 pt-6 sm:pt-10 lg:pb-16 lg:pt-[max(4rem,calc(50vh-17rem))]">
                <h1 className="font-bebas text-[clamp(1.75rem,9.6vw,2.25rem)] leading-none sm:text-5xl">{title}</h1>
                <p className="mb-6 mt-3 min-h-12 text-base leading-6 text-white/75">{text}</p>

                <form onSubmit={submit} noValidate aria-busy={loading}>
                    {step === "phone" && (
                        <>
                            <label htmlFor="phone-input" className={labelClass}>Mobile number</label>
                            <div className="relative">
                                <span className="pointer-events-none absolute inset-y-4 left-4 flex items-center border-r border-white/25 pr-3 text-base text-white/85">+91</span>
                                <input
                                    id="phone-input"
                                    type="tel"
                                    inputMode="numeric"
                                    autoComplete="tel-national"
                                    placeholder="10-digit number"
                                    value={phone}
                                    onChange={(event) => { setPhone(tenDigits(event.target.value)); setError(""); }}
                                    readOnly={loading}
                                    aria-invalid={Boolean(error)}
                                    aria-describedby={error ? "auth-error" : undefined}
                                    className={`${fieldClass} pl-[68px]`}
                                />
                            </div>
                        </>
                    )}

                    {step === "code" && (
                        <>
                            <label htmlFor="otp-input" className={labelClass}>Verification code</label>
                            <CodeInput value={otp} onChange={(code) => { setOtp(code); setError(""); }} readOnly={loading} invalid={Boolean(error)} />
                        </>
                    )}

                    {step === "details" && (
                        <div className="space-y-4">
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label htmlFor="first-name" className={labelClass}>First name</label>
                                    <input id="first-name" autoComplete="given-name" value={profile.first_name} onChange={(e) => updateProfile("first_name", e.target.value)} className={fieldClass} />
                                </div>
                                <div>
                                    <label htmlFor="last-name" className={labelClass}>Last name</label>
                                    <input id="last-name" autoComplete="family-name" value={profile.last_name} onChange={(e) => updateProfile("last_name", e.target.value)} className={fieldClass} />
                                </div>
                            </div>
                            <div>
                                <label htmlFor="email" className={labelClass}>Email address</label>
                                <input id="email" type="email" autoComplete="email" placeholder="you@example.com" value={profile.email} onChange={(e) => updateProfile("email", e.target.value)} className={fieldClass} />
                            </div>
                            <div>
                                <label htmlFor="gender" className={labelClass}>Gender</label>
                                <div className="relative">
                                    <select id="gender" value={profile.gender} onChange={(e) => updateProfile("gender", e.target.value)} className={`${fieldClass} appearance-none pr-11 ${profile.gender ? "" : "text-white/70"}`}>
                                        <option value="" className="bg-neutral-900">Select gender</option>
                                        <option value="Male" className="bg-neutral-900 text-white">Male</option>
                                        <option value="Female" className="bg-neutral-900 text-white">Female</option>
                                        <option value="Other" className="bg-neutral-900 text-white">Other</option>
                                        <option value="Prefer not to say" className="bg-neutral-900 text-white">Prefer not to say</option>
                                    </select>
                                    <FaChevronDown className="pointer-events-none absolute right-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/70" aria-hidden="true" />
                                </div>
                            </div>
                        </div>
                    )}

                    <Message error={error} success={success} hint={step === "phone" && "We'll text you a 6-digit code."} />

                    <button
                        type="submit"
                        disabled={loading}
                        className="flex h-14 w-full items-center justify-center gap-3 rounded-xl bg-white px-4 text-base font-semibold text-black hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-black disabled:cursor-wait disabled:bg-neutral-300"
                    >
                        {loading && <FaSpinner className="animate-spin" aria-hidden="true" />}
                        {loading ? busy : button}
                    </button>
                </form>

                {step === "phone" && (
                    <>
                        <p className="mt-4 min-h-12 text-sm leading-6 text-white/70">
                            By continuing, you agree to our{" "}
                            <Link to="/terms-conditions" className={linkClass}>Terms of Service</Link> and{" "}
                            <Link to="/privacy-policy" className={linkClass}>Privacy Policy</Link>.
                        </p>
                        <p className="mt-4 border-t border-white/15 pt-5 text-base leading-6 text-white/75">
                            {signup ? "Already have an account?" : "New here?"}{" "}
                            <Link to={signup ? "/auth" : "/signup"} state={location.state} className={linkClass}>
                                {signup ? "Sign in" : "Create an account"}
                            </Link>
                        </p>
                    </>
                )}

                {step === "code" && (
                    <>
                        <p className="mt-4 min-h-12 text-sm leading-6 text-white/70">
                            Didn't get the code?{" "}
                            {timer > 0 ? (
                                <span className="tabular-nums text-white">Resend in {timer}s</span>
                            ) : (
                                <button type="button" onClick={handleResend} disabled={loading} className={`${linkClass} disabled:opacity-60`}>Resend code</button>
                            )}
                        </p>
                        <p className="mt-4 border-t border-white/15 pt-5 text-base leading-6 text-white/75">
                            Wrong number?{" "}
                            <button type="button" onClick={changeNumber} disabled={loading} className={`${linkClass} disabled:opacity-60`}>Change it</button>
                        </p>
                    </>
                )}

                <div id="recaptcha-container" />
            </section>
        </main>
    );
}
