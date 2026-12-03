import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, Check, Eye, EyeOff, Mail, MessageSquareText, ShieldCheck } from "lucide-react";
import { PublicAPI as API } from "../api";
import Logo from "../assets/brand-mark.svg";

/**
 * Forgot password / forgot login email.
 * 1. Send a 6-digit code to the recovery email (or admin phone by SMS).
 * 2. Type the code -> see the admin login email.
 * 3. Set a new password.
 * Codes only go to the email / phone saved on the server (shown masked here).
 */

const EASE = [0.16, 1, 0.3, 1];
const MIN_LENGTH = 8;
const RESEND_SECONDS = 60;

const inputClass =
    "w-full rounded-2xl border border-[#E3E8F0] bg-white px-4 py-3.5 text-[#0F172A] shadow-sm outline-none transition-colors placeholder:text-[#5B6475]/50 focus:border-[#1E4FB4] focus:ring-4 focus:ring-[#1E4FB4]/10";

const apiError = (err, fallback) => err.response?.data?.detail || err.readableMessage || fallback;

function StepDots({ step }) {
    return (
        <div className="mb-6 flex items-center gap-2" aria-label={`Step ${step} of 3`}>
            {[1, 2, 3].map((n) => (
                <span key={n} className={`h-1.5 rounded-full transition-all ${n <= step ? "w-8 bg-[#0F3D91]" : "w-4 bg-[#E3E8F0]"}`} />
            ))}
        </div>
    );
}

function Notice({ tone = "error", children }) {
    const style = tone === "ok"
        ? "border-[#15803D]/20 bg-[#15803D]/[0.06] text-[#15803D]"
        : "border-[#C2362F]/20 bg-[#C2362F]/[0.06] text-[#C2362F]";
    return <div className={`rounded-xl border px-4 py-3 text-sm ${style}`}>{children}</div>;
}

function ChannelButton({ icon: Icon, title, to, enabled, selected, onSelect, offText }) {
    return (
        <button
            type="button"
            disabled={!enabled}
            onClick={onSelect}
            aria-pressed={selected}
            className={`flex w-full items-center gap-3 rounded-2xl border px-4 py-3.5 text-left transition ${selected
                ? "border-[#1E4FB4] bg-[#EAF0FB] ring-2 ring-[#1E4FB4]/15"
                : "border-[#E3E8F0] bg-white hover:border-[#1E4FB4]/40"} disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:border-[#E3E8F0]`}
        >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF0FB] text-[#0F3D91]">
                <Icon size={19} aria-hidden="true" />
            </span>
            <span>
                <span className="block text-sm font-semibold text-[#0F172A]">{title}</span>
                <span className="block text-xs text-[#5B6475]">{enabled ? `Code goes to ${to}` : offText}</span>
            </span>
        </button>
    );
}

function Rule({ ok, children }) {
    return (
        <li className={`flex items-center gap-2 text-xs ${ok ? "text-[#15803D]" : "text-[#5B6475]"}`}>
            <span className={`flex h-4 w-4 items-center justify-center rounded-full ${ok ? "bg-[#15803D]/10" : "bg-[#F3F6FB]"}`}>
                {ok && <Check size={11} strokeWidth={3} />}
            </span>
            {children}
        </li>
    );
}

export default function ForgotPassword() {
    const [step, setStep] = useState(1);
    const [options, setOptions] = useState(null);
    const [channel, setChannel] = useState("email");
    const [sentTo, setSentTo] = useState("");
    const [code, setCode] = useState("");
    const [resetToken, setResetToken] = useState("");
    const [emails, setEmails] = useState([]);
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirm, setConfirm] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [done, setDone] = useState(false);
    const [waitUntil, setWaitUntil] = useState(0);
    const [tick, setTick] = useState(() => Date.now());

    useEffect(() => {
        API.get("/admin/recovery/options")
            .then(({ data }) => {
                setOptions(data);
                if (!data?.email?.enabled && data?.sms?.enabled) setChannel("sms");
            })
            .catch(() => setOptions({ email: { enabled: false }, sms: { enabled: false } }));
    }, []);

    useEffect(() => {
        if (!waitUntil) return undefined;
        const timer = setInterval(() => setTick(Date.now()), 1000);
        return () => clearInterval(timer);
    }, [waitUntil]);
    const secondsLeft = Math.max(0, Math.ceil((waitUntil - tick) / 1000));

    const sendCode = async () => {
        setBusy(true);
        setError("");
        try {
            const { data } = await API.post("/admin/recovery/start", { channel });
            setSentTo(data.sent_to);
            setCode("");
            setStep(2);
            setWaitUntil(Date.now() + RESEND_SECONDS * 1000);
            setTick(Date.now());
        } catch (err) {
            setError(apiError(err, "Couldn't send the code. Please try again."));
        } finally {
            setBusy(false);
        }
    };

    const checkCode = async (e) => {
        e.preventDefault();
        if (code.length !== 6) return;
        setBusy(true);
        setError("");
        try {
            const { data } = await API.post("/admin/recovery/verify", { code });
            setResetToken(data.reset_token);
            setEmails(data.admin_emails || []);
            setEmail((data.admin_emails || [])[0] || "");
            setStep(3);
        } catch (err) {
            setError(apiError(err, "Couldn't check the code. Please try again."));
        } finally {
            setBusy(false);
        }
    };

    const longEnough = password.length >= MIN_LENGTH;
    const noEdgeSpaces = password.length > 0 && password.trim() === password;
    const matches = password.length > 0 && password === confirm;
    const ready = email && longEnough && noEdgeSpaces && matches;

    const resetPassword = async (e) => {
        e.preventDefault();
        if (!ready) return;
        setBusy(true);
        setError("");
        try {
            await API.post("/admin/recovery/reset", { reset_token: resetToken, email, new_password: password });
            setPassword("");
            setConfirm("");
            setResetToken("");
            setDone(true);
        } catch (err) {
            setError(apiError(err, "Couldn't reset the password. Please try again."));
        } finally {
            setBusy(false);
        }
    };

    const noChannels = options && !options.email?.enabled && !options.sms?.enabled;

    return (
        <div className="flex min-h-screen items-center justify-center bg-[#F3F6FB] px-5 py-12">
            <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease: EASE }}
                className="w-full max-w-md rounded-[28px] border border-[#E3E8F0] bg-white p-7 shadow-sm sm:p-9"
            >
                <div className="mb-6 flex items-center justify-between">
                    <img src={Logo} alt="Living The Adventure" className="h-10 w-10" />
                    <Link to="/" className="flex items-center gap-1.5 text-sm font-medium text-[#1E4FB4] hover:underline">
                        <ArrowLeft size={15} /> Back to sign in
                    </Link>
                </div>

                {done ? (
                    <div className="text-center">
                        <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#15803D]/10 text-[#15803D]">
                            <ShieldCheck size={26} />
                        </span>
                        <h1 className="text-2xl font-serif text-[#0F172A]">Password reset</h1>
                        <p className="mt-2 text-sm text-[#5B6475]">
                            Sign in with <span className="font-medium text-[#0F172A]">{email}</span> and your new password.
                            A notice was sent to the recovery email.
                        </p>
                        <Link to="/" className="mt-6 flex w-full items-center justify-center rounded-xl bg-[#0F3D91] py-3.5 font-medium text-white hover:bg-[#1E4FB4]">
                            Go to sign in
                        </Link>
                    </div>
                ) : (
                    <>
                        <StepDots step={step} />
                        <h1 className="text-2xl font-serif text-[#0F172A]">
                            {step === 1 ? "Forgot password or email?" : step === 2 ? "Enter the code" : "Set a new password"}
                        </h1>
                        <p className="mb-6 mt-2 text-sm leading-6 text-[#5B6475]">
                            {step === 1 && "We'll send a 6-digit code to the admin's saved recovery email or phone. Codes never go anywhere else."}
                            {step === 2 && <>We sent a code to <span className="font-medium text-[#0F172A]">{sentTo}</span>. It works for 10 minutes.</>}
                            {step === 3 && "Code accepted. Here is your admin login email. Choose a new password."}
                        </p>

                        {error && <div className="mb-4"><Notice>{error}</Notice></div>}

                        {step === 1 && (
                            <div className="space-y-3">
                                {!options && <p className="text-sm text-[#5B6475]">Loading…</p>}
                                {options && (
                                    <>
                                        <ChannelButton
                                            icon={Mail}
                                            title="Email me a code"
                                            to={options.email?.to}
                                            enabled={options.email?.enabled}
                                            selected={channel === "email"}
                                            onSelect={() => setChannel("email")}
                                            offText="Email isn't set up on the server yet"
                                        />
                                        <ChannelButton
                                            icon={MessageSquareText}
                                            title="Text me a code (SMS)"
                                            to={options.sms?.to}
                                            enabled={options.sms?.enabled}
                                            selected={channel === "sms"}
                                            onSelect={() => setChannel("sms")}
                                            offText="Coming soon: SMS isn't set up yet"
                                        />
                                    </>
                                )}
                                {noChannels && <Notice>Recovery isn't set up on the server yet. Please contact the site developer.</Notice>}
                                <button
                                    type="button"
                                    onClick={sendCode}
                                    disabled={busy || !options || noChannels || !options?.[channel]?.enabled}
                                    className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F3D91] py-3.5 font-medium text-white transition-colors hover:bg-[#1E4FB4] disabled:cursor-not-allowed disabled:bg-[#0F3D91]/40"
                                >
                                    {busy && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
                                    {busy ? "Sending…" : "Send code"}
                                </button>
                            </div>
                        )}

                        {step === 2 && (
                            <form onSubmit={checkCode} className="space-y-4">
                                <label htmlFor="recovery-code" className="block text-sm font-medium text-[#0F172A]">6-digit code</label>
                                <input
                                    id="recovery-code"
                                    inputMode="numeric"
                                    autoComplete="one-time-code"
                                    autoFocus
                                    maxLength={6}
                                    value={code}
                                    onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                                    placeholder="••••••"
                                    className={`${inputClass} text-center text-2xl tracking-[0.5em]`}
                                />
                                <button
                                    type="submit"
                                    disabled={busy || code.length !== 6}
                                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F3D91] py-3.5 font-medium text-white transition-colors hover:bg-[#1E4FB4] disabled:cursor-not-allowed disabled:bg-[#0F3D91]/40"
                                >
                                    {busy && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
                                    {busy ? "Checking…" : "Check code"}
                                </button>
                                <div className="flex items-center justify-between text-sm">
                                    <button type="button" onClick={() => { setStep(1); setError(""); }} className="text-[#5B6475] hover:text-[#0F172A]">
                                        Use another way
                                    </button>
                                    <button type="button" onClick={sendCode} disabled={busy || secondsLeft > 0} className="font-medium text-[#1E4FB4] hover:underline disabled:cursor-not-allowed disabled:text-[#5B6475] disabled:no-underline">
                                        {secondsLeft > 0 ? `Send again in ${secondsLeft}s` : "Send a new code"}
                                    </button>
                                </div>
                                <p className="text-xs text-[#5B6475]">Can't find it? Check the spam folder. After 5 wrong tries you'll need a new code.</p>
                            </form>
                        )}

                        {step === 3 && (
                            <form onSubmit={resetPassword} className="space-y-4">
                                <div>
                                    <p className="mb-2 text-sm font-medium text-[#0F172A]">Your admin login email</p>
                                    <div className="space-y-2">
                                        {emails.map((em) => (
                                            <label key={em} className={`flex cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-sm ${email === em ? "border-[#1E4FB4] bg-[#EAF0FB]" : "border-[#E3E8F0]"}`}>
                                                <input type="radio" name="admin-email" value={em} checked={email === em} onChange={() => setEmail(em)} className="accent-[#0F3D91]" />
                                                <span className="break-all font-medium text-[#0F172A]">{em}</span>
                                            </label>
                                        ))}
                                    </div>
                                    {emails.length > 1 && <p className="mt-1.5 text-xs text-[#5B6475]">Choose the account to reset.</p>}
                                </div>
                                <div>
                                    <label htmlFor="new-password" className="mb-2 block text-sm font-medium text-[#0F172A]">New password</label>
                                    <div className="relative">
                                        <input id="new-password" type={showPassword ? "text" : "password"} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={`${inputClass} pr-12`} />
                                        <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-[#5B6475] hover:text-[#0F172A]" aria-label={showPassword ? "Hide password" : "Show password"}>
                                            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                        </button>
                                    </div>
                                </div>
                                <div>
                                    <label htmlFor="confirm-password" className="mb-2 block text-sm font-medium text-[#0F172A]">Type it again</label>
                                    <input id="confirm-password" type={showPassword ? "text" : "password"} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={inputClass} />
                                </div>
                                <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                    <Rule ok={longEnough}>At least {MIN_LENGTH} characters</Rule>
                                    <Rule ok={noEdgeSpaces}>No space at the start or end</Rule>
                                    <Rule ok={matches}>Both passwords match</Rule>
                                </ul>
                                <button
                                    type="submit"
                                    disabled={busy || !ready}
                                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F3D91] py-3.5 font-medium text-white transition-colors hover:bg-[#1E4FB4] disabled:cursor-not-allowed disabled:bg-[#0F3D91]/40"
                                >
                                    {busy && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
                                    {busy ? "Saving…" : "Save new password"}
                                </button>
                                <p className="text-xs text-[#5B6475]">This page works for 10 minutes after the code was accepted.</p>
                            </form>
                        )}
                    </>
                )}
            </motion.div>
        </div>
    );
}
