import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { jwtDecode } from "jwt-decode";
import { Check, ExternalLink, Eye, EyeOff, KeyRound, LogOut, ShieldCheck, UserRound } from "lucide-react";
import API from "../api";
import Navbar from "../components/Navbar/NavBar";
import { AREAS } from "../access";
import { clearSession } from "../session";
import WhatsAppCard from "./WhatsAppCard";
import ReceiptDetailsCard from "./ReceiptDetailsCard";

/**
 * Settings: the signed-in admin's account, change password, and quick links.
 * Backend: GET /admin/me and POST /admin/change-password.
 */

const EASE = [0.16, 1, 0.3, 1];
const MIN_LENGTH = 8;

const inputClass =
    "w-full rounded-xl border border-[#E3E8F0] bg-white px-3.5 py-2.5 pr-11 text-sm text-[#0F172A] placeholder:text-[#5B6475]/60 outline-none transition focus:border-[#1E4FB4] focus:ring-4 focus:ring-[#1E4FB4]/10";

const QUICK_LINKS = [
    { label: "Live website", href: "https://www.livingtheadventure.in", note: "What customers see" },
    { label: "Google Search Console", href: "https://search.google.com/search-console?resource_id=https%3A%2F%2Fwww.livingtheadventure.in%2F&authuser=livingtheadventure369%40gmail.com", note: "How the site shows on Google" },
    { label: "Razorpay dashboard", href: "https://dashboard.razorpay.com", note: "Payments and refunds" },
];

function fmtDate(value, withTime = false) {
    if (!value) return "—";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleString("en-IN", withTime
        ? { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }
        : { day: "numeric", month: "short", year: "numeric" });
}

function tokenExpiry() {
    try {
        const token = localStorage.getItem("admin_token");
        const { exp } = jwtDecode(token);
        return exp ? new Date(exp * 1000) : null;
    } catch {
        return null;
    }
}

function Card({ icon: Icon, title, description, children }) {
    return (
        <section className="rounded-3xl border border-[#E3E8F0] bg-white p-6 shadow-sm md:p-7">
            <div className="mb-5 flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF0FB] text-[#0F3D91]">
                    <Icon size={19} aria-hidden="true" />
                </span>
                <div>
                    <h2 className="text-lg font-serif text-[#0F172A]">{title}</h2>
                    {description && <p className="mt-0.5 text-sm text-[#5B6475]">{description}</p>}
                </div>
            </div>
            {children}
        </section>
    );
}

function Row({ label, children }) {
    return (
        <div className="flex flex-col gap-1 border-t border-[#E3E8F0] py-3 first:border-t-0 first:pt-0 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-sm text-[#5B6475]">{label}</span>
            <span className="text-sm font-medium text-[#0F172A] sm:text-right">{children}</span>
        </div>
    );
}

function PasswordInput({ id, label, value, onChange, autoComplete, hint }) {
    const [show, setShow] = useState(false);
    return (
        <div>
            <label htmlFor={id} className="mb-2 block text-sm font-medium text-[#0F172A]">{label}</label>
            <div className="relative">
                <input
                    id={id}
                    type={show ? "text" : "password"}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    autoComplete={autoComplete}
                    className={inputClass}
                />
                <button
                    type="button"
                    onClick={() => setShow((v) => !v)}
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-[#5B6475] hover:text-[#0F172A]"
                    aria-label={show ? "Hide password" : "Show password"}
                >
                    {show ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
            </div>
            {hint && <p className="mt-1.5 text-xs text-[#5B6475]">{hint}</p>}
        </div>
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

function ChangePassword() {
    const [current, setCurrent] = useState("");
    const [next, setNext] = useState("");
    const [confirm, setConfirm] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [done, setDone] = useState(false);

    const longEnough = next.length >= MIN_LENGTH;
    const noEdgeSpaces = next.length > 0 && next.trim() === next;
    const different = next.length > 0 && next !== current;
    const matches = next.length > 0 && next === confirm;
    const ready = current && longEnough && noEdgeSpaces && different && matches;

    const submit = async (e) => {
        e.preventDefault();
        if (!ready || saving) return;
        setSaving(true);
        setError("");
        setDone(false);
        try {
            await API.post("/admin/change-password", { current_password: current, new_password: next });
            setCurrent("");
            setNext("");
            setConfirm("");
            setDone(true);
        } catch (err) {
            setError(err.response?.data?.detail || err.readableMessage || "Couldn't change the password. Please try again.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <form onSubmit={submit} className="space-y-4">
            {done && (
                <div className="rounded-xl border border-[#15803D]/20 bg-[#15803D]/[0.06] px-4 py-3 text-sm text-[#15803D]">
                    Password changed. Use the new password the next time you sign in.
                </div>
            )}
            {error && (
                <div className="rounded-xl border border-[#C2362F]/20 bg-[#C2362F]/[0.06] px-4 py-3 text-sm text-[#C2362F]">{error}</div>
            )}
            <PasswordInput id="current-password" label="Current password" value={current} onChange={setCurrent} autoComplete="current-password" />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <PasswordInput id="new-password" label="New password" value={next} onChange={setNext} autoComplete="new-password" />
                <PasswordInput id="confirm-password" label="Type the new password again" value={confirm} onChange={setConfirm} autoComplete="new-password" />
            </div>
            <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                <Rule ok={longEnough}>At least {MIN_LENGTH} characters</Rule>
                <Rule ok={different}>Different from the current one</Rule>
                <Rule ok={noEdgeSpaces}>No space at the start or end</Rule>
                <Rule ok={matches}>Both new passwords match</Rule>
            </ul>
            <p className="text-xs text-[#5B6475]">Tip: mix words, numbers and a symbol. Don't reuse a password from another site.</p>
            <div className="flex justify-end">
                <button
                    type="submit"
                    disabled={!ready || saving}
                    className="flex items-center gap-2 rounded-xl bg-[#0F3D91] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1E4FB4] disabled:cursor-not-allowed disabled:bg-[#0F3D91]/40"
                >
                    {saving && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
                    {saving ? "Changing" : "Change password"}
                </button>
            </div>
        </form>
    );
}

export default function SettingsPage() {
    const [account, setAccount] = useState(null);
    const [accountError, setAccountError] = useState("");
    const [expires] = useState(tokenExpiry);

    useEffect(() => {
        let active = true;
        API.get("/admin/me")
            .then(({ data }) => { if (active) setAccount(data); })
            .catch(() => { if (active) setAccountError("Couldn't load your account details."); });
        return () => { active = false; };
    }, []);

    const email = account?.email || localStorage.getItem("admin_email") || "—";

    const logOut = () => {
        clearSession();
        sessionStorage.clear();
        window.location.replace("/");
    };

    return (
        <div className="min-h-screen bg-[#F3F6FB]">
            <Navbar />
            <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: EASE }} className="space-y-5">
                    <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-[#1E4FB4]">Account</p>
                        <h1 className="mt-1 text-3xl font-serif text-[#0F172A]">Settings</h1>
                        <p className="mt-1 text-sm text-[#5B6475]">Your admin account, password, WhatsApp confirmations and receipt details.</p>
                    </div>

                    <Card icon={UserRound} title="Your account">
                        {accountError && <p className="mb-3 text-sm text-[#C2362F]">{accountError}</p>}
                        <Row label="Email">{email}</Row>
                        {account && "permissions" in account && (
                            <>
                                <Row label="Role">
                                    {account.is_super_admin
                                        ? "Super admin (full access)"
                                        : AREAS.every((a) => account.permissions.includes(a.key))
                                            ? "Admin (all areas, can't manage admins)"
                                            : "Admin (limited access)"}
                                </Row>
                                {!account.is_super_admin && account.super_admin_email && (
                                    <Row label="Super admin">{account.super_admin_email}</Row>
                                )}
                                {!account.is_super_admin && (
                                    <Row label="You can use">
                                        {AREAS.filter((a) => account.permissions.includes(a.key)).map((a) => a.label).join(", ") || "Settings only"}
                                    </Row>
                                )}
                            </>
                        )}
                        <Row label="Admin since">{account ? fmtDate(account.created_at) : "…"}</Row>
                        <Row label="Signed in until">{expires ? fmtDate(expires, true) : "—"}</Row>
                        <div className="mt-4 flex justify-end">
                            <button
                                type="button"
                                onClick={logOut}
                                className="flex items-center gap-2 rounded-xl border border-[#E3E8F0] px-4 py-2 text-sm font-medium text-[#B42318] transition-colors hover:bg-[#FDECEA]"
                            >
                                <LogOut size={16} /> Log out
                            </button>
                        </div>
                    </Card>

                    <Card icon={KeyRound} title="Change password" description="You need your current password to set a new one.">
                        <ChangePassword />
                    </Card>

                    <WhatsAppCard />

                    <ReceiptDetailsCard />

                    <Card icon={ShieldCheck} title="Quick links" description="Other places you manage the business.">
                        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            {QUICK_LINKS.map((l) => (
                                <li key={l.href}>
                                    <a
                                        href={l.href}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="flex h-full flex-col rounded-2xl border border-[#E3E8F0] p-4 transition-colors hover:border-[#1E4FB4]/40 hover:bg-[#F8FAFD]"
                                    >
                                        <span className="flex items-center gap-1.5 text-sm font-medium text-[#0F172A]">
                                            {l.label} <ExternalLink size={13} className="text-[#5B6475]" />
                                        </span>
                                        <span className="mt-1 text-xs text-[#5B6475]">{l.note}</span>
                                    </a>
                                </li>
                            ))}
                        </ul>
                    </Card>
                </motion.div>
            </main>
        </div>
    );
}
