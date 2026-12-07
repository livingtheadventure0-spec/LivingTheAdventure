import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Check, Minus, Eye, EyeOff, KeyRound, Plus, ShieldCheck, Trash2, UserRound, X } from "lucide-react";
import API from "../api";
import Navbar from "../components/Navbar/NavBar";
import { AREAS, areaForPath, pageKey, useAccess } from "../access";
import { NAV_GROUPS } from "../components/Navbar/menu";

/**
 * Admins (super admin only): add admins, choose which parts of the admin each
 * one can use, turn accounts off, set a new password, or remove them.
 * The backend enforces every rule; this page only shows them.
 */

const EASE = [0.16, 1, 0.3, 1];
const MIN_LENGTH = 8;
const inputClass =
    "w-full rounded-xl border border-[#E3E8F0] bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-[#5B6475]/60 outline-none transition focus:border-[#1E4FB4] focus:ring-4 focus:ring-[#1E4FB4]/10";
const apiError = (err, fallback) => err.response?.data?.detail || err.readableMessage || fallback;

function fmtDate(value) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

// Menu pages each access area opens, grouped by the menu section they sit in.
function pagesFor(areaKey) {
    const sections = [];
    for (const group of NAV_GROUPS) {
        const links = group.links.filter((link) => areaForPath(link.to) === areaKey);
        if (links.length) sections.push({ title: group.title, links });
    }
    return sections;
}

function Tick({ state }) {
    // state: "on" | "some" | "off"
    return (
        <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${state === "off" ? "border-[#CBD5E1] bg-white" : "border-[#0F3D91] bg-[#0F3D91] text-white"}`}>
            {state === "on" && <Check size={13} strokeWidth={3} />}
            {state === "some" && <Minus size={13} strokeWidth={3} />}
        </span>
    );
}

function PageToggle({ link, on, disabled, onToggle }) {
    const Icon = link.icon;
    return (
        <button
            type="button"
            disabled={disabled}
            onClick={onToggle}
            aria-pressed={on}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs transition ${on ? "border-[#1E4FB4] bg-[#0F3D91] text-white" : "border-[#E3E8F0] bg-white text-[#0F172A] hover:border-[#1E4FB4]/50"} disabled:cursor-not-allowed disabled:opacity-60`}
        >
            {on ? <Check size={12} strokeWidth={3} aria-hidden="true" /> : <Icon size={13} aria-hidden="true" className="shrink-0 text-[#5B6475]" />}
            {link.label}
        </button>
    );
}

/**
 * Pick whole areas (tick the heading: all its pages, also ones added later)
 * or single pages under each sub heading.
 */
function AreaPicker({ value, onChange, disabled }) {
    const allOn = AREAS.every((area) => value.includes(area.key));

    const setArea = (areaKey, pages) => {
        const rest = value.filter((k) => k !== areaKey && !k.startsWith(`${areaKey}:`));
        const allPages = pagesFor(areaKey).flatMap((s) => s.links.map((l) => l.to));
        if (pages === "all" || (pages.length && pages.length === allPages.length)) onChange([...rest, areaKey]);
        else onChange([...rest, ...pages.map((p) => pageKey(areaKey, p))]);
    };

    return (
        <div>
            {!disabled && (
                <div className="mb-2 flex items-center justify-between gap-3">
                    <p className="text-xs text-[#5B6475]">Tick a heading for all its pages, or pick single pages.</p>
                    <button
                        type="button"
                        onClick={() => onChange(allOn ? [] : AREAS.map((a) => a.key))}
                        className="shrink-0 text-xs font-medium text-[#1E4FB4] hover:underline"
                    >
                        {allOn ? "Clear all" : "Select all"}
                    </button>
                </div>
            )}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {AREAS.map((area) => {
                    const sections = pagesFor(area.key);
                    const allPages = sections.flatMap((s) => s.links.map((l) => l.to));
                    const whole = value.includes(area.key);
                    const picked = whole ? allPages : allPages.filter((p) => value.includes(pageKey(area.key, p)));
                    const state = whole ? "on" : picked.length ? "some" : "off";
                    const togglePage = (page) =>
                        setArea(area.key, picked.includes(page) ? picked.filter((p) => p !== page) : [...picked, page]);
                    return (
                        <div
                            key={area.key}
                            className={`rounded-xl border px-3 py-3 transition ${state !== "off" ? "border-[#1E4FB4] bg-[#EAF0FB]" : "border-[#E3E8F0] bg-white"}`}
                        >
                            <button
                                type="button"
                                disabled={disabled}
                                onClick={() => setArea(area.key, whole ? [] : "all")}
                                aria-pressed={whole}
                                className="flex w-full items-start gap-3 text-left disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                <span className="mt-0.5"><Tick state={state} /></span>
                                <span className="min-w-0 flex-1">
                                    <span className="flex items-center justify-between gap-2">
                                        <span className="text-sm font-medium text-[#0F172A]">{area.label}</span>
                                        {state === "some" && (
                                            <span className="text-[11px] text-[#1E4FB4]">{picked.length} of {allPages.length} pages</span>
                                        )}
                                    </span>
                                    <span className="block text-xs text-[#5B6475]">{area.hint}</span>
                                </span>
                            </button>
                            {sections.length > 0 && (
                                <div className="mt-2.5 space-y-2 border-t border-[#E3E8F0] pl-8 pt-2.5">
                                    {sections.map((section) => (
                                        <div key={section.title}>
                                            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#5B6475]">{section.title}</p>
                                            <div className="flex flex-wrap gap-1.5">
                                                {section.links.map((link) => (
                                                    <PageToggle
                                                        key={link.to}
                                                        link={link}
                                                        on={picked.includes(link.to)}
                                                        disabled={disabled}
                                                        onToggle={() => togglePage(link.to)}
                                                    />
                                                ))}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

function PasswordField({ id, label, value, onChange, hint }) {
    const [show, setShow] = useState(false);
    return (
        <div>
            <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-[#0F172A]">{label}</label>
            <div className="relative">
                <input id={id} type={show ? "text" : "password"} autoComplete="new-password" value={value} onChange={(e) => onChange(e.target.value)} className={`${inputClass} pr-11`} />
                <button type="button" onClick={() => setShow((v) => !v)} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-[#5B6475] hover:text-[#0F172A]" aria-label={show ? "Hide password" : "Show password"}>
                    {show ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
            </div>
            {hint && <p className="mt-1 text-xs text-[#5B6475]">{hint}</p>}
        </div>
    );
}

const passwordOk = (p) => p.length >= MIN_LENGTH && p.trim() === p;

function AddAdminForm({ onAdded, onCancel }) {
    const [email, setEmail] = useState("");
    const [name, setName] = useState("");
    const [password, setPassword] = useState("");
    const [areas, setAreas] = useState(["events"]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const ready = /\S+@\S+\.\S+/.test(email) && passwordOk(password);

    const submit = async (e) => {
        e.preventDefault();
        if (!ready) return;
        setBusy(true);
        setError("");
        try {
            const { data } = await API.post("/admin/admins", { email, name, password, permissions: areas });
            onAdded(data);
        } catch (err) {
            setError(apiError(err, "Couldn't add the admin."));
        } finally {
            setBusy(false);
        }
    };

    return (
        <form onSubmit={submit} className="space-y-4 rounded-3xl border border-[#E3E8F0] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
                <h2 className="text-lg font-serif text-[#0F172A]">Add an admin</h2>
                <button type="button" onClick={onCancel} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-[#F3F6FB]" aria-label="Close"><X size={18} /></button>
            </div>
            {error && <p className="rounded-xl border border-[#C2362F]/20 bg-[#C2362F]/[0.06] px-4 py-3 text-sm text-[#C2362F]">{error}</p>}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                    <label htmlFor="new-admin-name" className="mb-1.5 block text-sm font-medium text-[#0F172A]">Name</label>
                    <input id="new-admin-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Trek leader name" className={inputClass} />
                </div>
                <div>
                    <label htmlFor="new-admin-email" className="mb-1.5 block text-sm font-medium text-[#0F172A]">Email (used to sign in)<span className="text-[#C2362F]">*</span></label>
                    <input id="new-admin-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" className={inputClass} />
                </div>
            </div>
            <PasswordField id="new-admin-password" label="First password" value={password} onChange={setPassword} hint={`At least ${MIN_LENGTH} characters. Share it privately; they can change it in Settings.`} />
            <div>
                <p className="mb-2 text-sm font-medium text-[#0F172A]">What can they use?</p>
                <AreaPicker value={areas} onChange={setAreas} />
                <p className="mt-2 text-xs text-[#5B6475]">Everyone can open Settings to change their own password. Only you can manage admins.</p>
            </div>
            <div className="flex justify-end gap-3">
                <button type="button" onClick={onCancel} className="px-4 py-2.5 text-sm font-medium text-[#0F172A] hover:text-[#C2362F]">Cancel</button>
                <button type="submit" disabled={!ready || busy} className="rounded-xl bg-[#0F3D91] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1E4FB4] disabled:cursor-not-allowed disabled:bg-[#0F3D91]/40">
                    {busy ? "Adding…" : "Add admin"}
                </button>
            </div>
        </form>
    );
}

function AdminCard({ admin, isMe, onChanged, onRemoved }) {
    const [areas, setAreas] = useState(admin.permissions);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [note, setNote] = useState("");
    const [pwOpen, setPwOpen] = useState(false);
    const [password, setPassword] = useState("");
    const locked = admin.is_super_admin || isMe;
    const dirty = !locked && [...areas].sort().join() !== [...admin.permissions].sort().join();

    const run = async (fn, okNote) => {
        setBusy(true);
        setError("");
        setNote("");
        try {
            await fn();
            if (okNote) setNote(okNote);
        } catch (err) {
            setError(apiError(err, "Something went wrong."));
        } finally {
            setBusy(false);
        }
    };

    const save = () => run(async () => {
        const { data } = await API.put(`/admin/admins/${admin.admin_id}`, { permissions: areas });
        onChanged(data);
    }, "Access saved. It applies right away.");

    const toggleActive = () => run(async () => {
        const { data } = await API.put(`/admin/admins/${admin.admin_id}`, { is_active: !admin.is_active });
        onChanged(data);
    }, admin.is_active ? "Turned off. They can't sign in or do anything now." : "Turned on again.");

    const setNewPassword = () => run(async () => {
        await API.post(`/admin/admins/${admin.admin_id}/set-password`, { new_password: password });
        setPassword("");
        setPwOpen(false);
    }, "New password set. Share it with them privately.");

    const remove = () => {
        if (!window.confirm(`Remove ${admin.email}? They won't be able to sign in again. This can't be undone.`)) return;
        run(async () => {
            await API.delete(`/admin/admins/${admin.admin_id}`);
            onRemoved(admin.admin_id);
        });
    };

    return (
        <div className={`rounded-3xl border bg-white p-5 shadow-sm md:p-6 ${admin.is_active ? "border-[#E3E8F0]" : "border-dashed border-[#CBD5E1] opacity-90"}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                    <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${admin.is_super_admin ? "bg-[#0F3D91] text-white" : "bg-[#EAF0FB] text-[#0F3D91]"}`}>
                        {(admin.name || admin.email).charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                        <p className="truncate font-semibold text-[#0F172A]">{admin.name || admin.email.split("@")[0]}{isMe && <span className="font-normal text-[#5B6475]"> (you)</span>}</p>
                        <p className="truncate text-sm text-[#5B6475]">{admin.email}</p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {admin.is_super_admin
                        ? <span className="rounded-full bg-[#0F3D91] px-2.5 py-1 text-xs font-medium text-white">Super admin</span>
                        : <span className="rounded-full bg-[#F3F6FB] px-2.5 py-1 text-xs font-medium text-[#334155]">Admin</span>}
                    {admin.is_active
                        ? <span className="rounded-full bg-[#15803D]/10 px-2.5 py-1 text-xs font-medium text-[#15803D]">Active</span>
                        : <span className="rounded-full bg-[#C2362F]/[0.08] px-2.5 py-1 text-xs font-medium text-[#C2362F]">Turned off</span>}
                </div>
            </div>

            <div className="mt-5">
                <p className="mb-2 text-sm font-medium text-[#0F172A]">Access</p>
                {admin.is_super_admin
                    ? <p className="text-sm text-[#5B6475]">Full access to everything, including managing admins.</p>
                    : <AreaPicker value={areas} onChange={setAreas} disabled={busy || locked} />}
            </div>

            {error && <p className="mt-4 rounded-xl border border-[#C2362F]/20 bg-[#C2362F]/[0.06] px-4 py-3 text-sm text-[#C2362F]">{error}</p>}
            {note && <p className="mt-4 rounded-xl border border-[#15803D]/20 bg-[#15803D]/[0.06] px-4 py-3 text-sm text-[#15803D]">{note}</p>}

            {!locked && pwOpen && (
                <div className="mt-4 rounded-2xl border border-[#E3E8F0] bg-[#F8FAFD] p-4">
                    <PasswordField id={`pw-${admin.admin_id}`} label="New password for this admin" value={password} onChange={setPassword} hint={`At least ${MIN_LENGTH} characters, no space at the start or end.`} />
                    <div className="mt-3 flex justify-end gap-3">
                        <button type="button" onClick={() => { setPwOpen(false); setPassword(""); }} className="text-sm font-medium text-[#5B6475] hover:text-[#0F172A]">Cancel</button>
                        <button type="button" onClick={setNewPassword} disabled={busy || !passwordOk(password)} className="rounded-xl bg-[#0F3D91] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E4FB4] disabled:cursor-not-allowed disabled:bg-[#0F3D91]/40">Set password</button>
                    </div>
                </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#E3E8F0] pt-4">
                <p className="text-xs text-[#5B6475]">Added {fmtDate(admin.created_at)}</p>
                {locked ? (
                    <p className="text-xs text-[#5B6475]">{admin.is_super_admin ? "The super admin can't be limited, turned off or removed." : ""}</p>
                ) : (
                    <div className="flex flex-wrap items-center gap-2">
                        <button type="button" onClick={() => setPwOpen((v) => !v)} disabled={busy} className="flex items-center gap-1.5 rounded-xl border border-[#E3E8F0] px-3 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F3F6FB]">
                            <KeyRound size={14} /> Set password
                        </button>
                        <button type="button" onClick={toggleActive} disabled={busy} className="rounded-xl border border-[#E3E8F0] px-3 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F3F6FB]">
                            {admin.is_active ? "Turn off" : "Turn on"}
                        </button>
                        <button type="button" onClick={remove} disabled={busy} className="flex items-center gap-1.5 rounded-xl border border-[#E3E8F0] px-3 py-2 text-xs font-medium text-[#B42318] hover:bg-[#FDECEA]">
                            <Trash2 size={14} /> Remove
                        </button>
                        <button type="button" onClick={save} disabled={busy || !dirty} className="rounded-xl bg-[#0F3D91] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E4FB4] disabled:cursor-not-allowed disabled:bg-[#0F3D91]/40">
                            Save access
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}

export default function AdminsPage() {
    const { me } = useAccess();
    const [admins, setAdmins] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [adding, setAdding] = useState(false);

    const load = useCallback(async () => {
        try {
            const { data } = await API.get("/admin/admins");
            setAdmins(Array.isArray(data) ? data : []);
            setError("");
        } catch (err) {
            setError(apiError(err, "Couldn't load admins."));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        const t = setTimeout(load, 0);
        return () => clearTimeout(t);
    }, [load]);

    const replace = (row) => setAdmins((list) => list.map((a) => (a.admin_id === row.admin_id ? row : a)));

    return (
        <div className="min-h-screen bg-[#F3F6FB]">
            <Navbar />
            <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: EASE }} className="space-y-5">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                        <div>
                            <p className="text-xs font-semibold uppercase tracking-wider text-[#1E4FB4]">Super admin</p>
                            <h1 className="mt-1 text-3xl font-serif text-[#0F172A]">Admins</h1>
                            <p className="mt-1 text-sm text-[#5B6475]">Add people to the admin and choose exactly what each one can use.</p>
                        </div>
                        {!adding && (
                            <button type="button" onClick={() => setAdding(true)} className="flex items-center justify-center gap-2 rounded-xl bg-[#0F3D91] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1E4FB4]">
                                <Plus size={16} /> Add admin
                            </button>
                        )}
                    </div>

                    <div className="flex items-start gap-3 rounded-2xl border border-[#E3E8F0] bg-white px-4 py-3 text-sm text-[#334155]">
                        <ShieldCheck size={18} className="mt-0.5 shrink-0 text-[#0F3D91]" />
                        <p>Changes apply immediately. A turned-off admin is signed out at their next click. Every change here is recorded in Logs.</p>
                    </div>

                    {adding && (
                        <AddAdminForm
                            onCancel={() => setAdding(false)}
                            onAdded={(row) => { setAdmins((list) => [...list, row]); setAdding(false); }}
                        />
                    )}

                    {error && <p className="rounded-xl border border-[#C2362F]/20 bg-[#C2362F]/[0.06] px-4 py-3 text-sm text-[#C2362F]">{error}</p>}
                    {loading && <div className="h-40 animate-pulse rounded-3xl bg-white" />}
                    {!loading && admins.map((admin) => (
                        <AdminCard
                            key={admin.admin_id}
                            admin={admin}
                            isMe={admin.admin_id === me?.admin_id}
                            onChanged={replace}
                            onRemoved={(id) => setAdmins((list) => list.filter((a) => a.admin_id !== id))}
                        />
                    ))}
                    {!loading && !error && admins.length === 1 && (
                        <div className="flex items-center gap-3 rounded-2xl bg-white px-4 py-6 text-sm text-[#5B6475]">
                            <UserRound size={18} /> You're the only admin. Use “Add admin” to give someone limited access.
                        </div>
                    )}
                </motion.div>
            </main>
        </div>
    );
}
