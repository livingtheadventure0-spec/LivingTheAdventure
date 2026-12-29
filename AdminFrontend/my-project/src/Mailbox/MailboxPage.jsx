import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    ArrowLeft, Download, Inbox, Mail, MailOpen, Paperclip, PenSquare, Reply, ReplyAll,
    Send, ShieldAlert, Star, Trash2, Undo2, X,
} from "lucide-react";
import API from "../api";
import { errorText } from "../components/adminUi";
import { Button, Nothing, Page, Problem, SearchBox } from "../components/page";

/**
 * Office mailbox: the real info@ inbox (Hostinger), read and answered from the admin.
 * Everything happens in the mailbox itself, so webmail and phone apps stay in step.
 * Backend: /mailbox/* (Backend/office_mail).
 */

const FOLDER_INFO = {
    inbox: { label: "Inbox", icon: Inbox },
    sent: { label: "Sent", icon: Send },
    drafts: { label: "Drafts", icon: PenSquare },
    spam: { label: "Spam", icon: ShieldAlert },
    trash: { label: "Trash", icon: Trash2 },
};
const MAX_FILES_MB = 4;
const inputClass = "w-full rounded-xl border border-[#E3E8F0] bg-white px-3.5 py-2.5 text-base text-[#0F172A] placeholder:text-[#5B6475] outline-none transition focus:border-[#1E4FB4] sm:text-sm";

const who = (list) => (list && list[0] ? list[0].name || list[0].email : "");
const addrText = (list) => (list || []).map((a) => (a.name ? `${a.name} <${a.email}>` : a.email)).join(", ");

function shortDate(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    const now = new Date();
    if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
    if (d.getFullYear() === now.getFullYear()) return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

const longDate = (iso) => (iso ? new Date(iso).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "");
const fileSize = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function Initial({ name }) {
    const letter = (name || "?").replace(/[^\p{L}\p{N}]/gu, "").charAt(0).toUpperCase() || "?";
    return <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EAF0FB] text-sm font-semibold text-[#0F3D91]">{letter}</span>;
}

/* ------------------------------------------------------------------ */
/* Not set up yet                                                      */
/* ------------------------------------------------------------------ */

function SetupCard({ address }) {
    return (
        <Nothing title={`${address} isn't connected yet`}>
            The website's server needs the mailbox password, saved as MAILBOX_PASS in its settings on AWS. After that, the team reads and answers office email right here. The password is never shown in the admin.
        </Nothing>
    );
}

/* ------------------------------------------------------------------ */
/* Writing an email                                                    */
/* ------------------------------------------------------------------ */

function Compose({ draft, onClose, onSent }) {
    const [to, setTo] = useState(draft.to || "");
    const [cc, setCc] = useState(draft.cc || "");
    const [showCc, setShowCc] = useState(Boolean(draft.cc));
    const [subject, setSubject] = useState(draft.subject || "");
    const [body, setBody] = useState(draft.body || "");
    const [files, setFiles] = useState([]);
    const [sending, setSending] = useState(false);
    const [error, setError] = useState("");
    const fileInput = useRef(null);
    const bodyRef = useRef(null);
    const total = files.reduce((s, f) => s + f.size, 0);

    useEffect(() => {
        const el = draft.to ? bodyRef.current : null;
        if (el) { el.focus(); el.setSelectionRange(0, 0); }
    }, [draft.to]);

    const send = async (e) => {
        e.preventDefault();
        if (total > MAX_FILES_MB * 1048576) { setError(`Attachments can be ${MAX_FILES_MB} MB in total at most.`); return; }
        setSending(true);
        setError("");
        const form = new FormData();
        form.append("to", to);
        form.append("cc", cc);
        form.append("subject", subject);
        form.append("body", body);
        if (draft.replyUid) { form.append("reply_uid", draft.replyUid); form.append("reply_folder", draft.replyFolder); }
        files.forEach((f) => form.append("files", f));
        try {
            const { data } = await API.post("/mailbox/send", form);
            onSent(`Sent to ${data.sent_to.join(", ")}`);
        } catch (err) {
            setError(errorText(err, "Couldn't send. Please try again."));
            setSending(false);
        }
    };

    return (
        <div className="bk-fade fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-6">
            <form onSubmit={send} className="bk-pop flex max-h-[95vh] w-full max-w-2xl flex-col rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl" role="dialog" aria-modal="true" aria-label="Write email">
                <div className="flex items-center justify-between border-b border-[#E3E8F0] px-5 py-3.5">
                    <h2 className="text-base font-semibold text-[#0F172A]">{draft.replyUid ? "Reply" : "New email"}</h2>
                    <button type="button" onClick={onClose} disabled={sending} className="rounded-lg p-2 text-[#5B6475] hover:bg-[#F3F6FB]" aria-label="Close"><X size={18} /></button>
                </div>
                <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
                    <div className="flex items-center gap-2">
                        <label className="w-14 shrink-0 text-sm text-[#5B6475]" htmlFor="mail-to">To</label>
                        <input id="mail-to" required value={to} onChange={(e) => setTo(e.target.value)} placeholder="name@example.com" className={inputClass} autoFocus={!draft.to} />
                        {!showCc && <button type="button" onClick={() => setShowCc(true)} className="shrink-0 text-sm font-medium text-[#1E4FB4] hover:underline">Cc</button>}
                    </div>
                    {showCc && (
                        <div className="flex items-center gap-2">
                            <label className="w-14 shrink-0 text-sm text-[#5B6475]" htmlFor="mail-cc">Cc</label>
                            <input id="mail-cc" value={cc} onChange={(e) => setCc(e.target.value)} placeholder="Optional, separate with commas" className={inputClass} />
                        </div>
                    )}
                    <div className="flex items-center gap-2">
                        <label className="w-14 shrink-0 text-sm text-[#5B6475]" htmlFor="mail-subject">Subject</label>
                        <input id="mail-subject" value={subject} onChange={(e) => setSubject(e.target.value)} className={inputClass} />
                    </div>
                    <textarea ref={bodyRef} required value={body} onChange={(e) => setBody(e.target.value)} rows={12} placeholder="Write your email…" className={`${inputClass} min-h-[14rem] leading-6`} />
                    {files.length > 0 && (
                        <ul className="flex flex-wrap gap-2">
                            {files.map((f, i) => (
                                <li key={`${f.name}-${i}`} className="inline-flex items-center gap-1.5 rounded-lg bg-[#F3F6FB] px-2.5 py-1.5 text-xs text-[#0F172A]">
                                    <Paperclip size={12} />{f.name} <span className="text-[#5B6475]">{fileSize(f.size)}</span>
                                    <button type="button" onClick={() => setFiles((list) => list.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`} className="text-[#5B6475] hover:text-[#B42318]"><X size={13} /></button>
                                </li>
                            ))}
                        </ul>
                    )}
                    {error && <p className="rounded-xl border border-[#F5C2BD] bg-[#FDECEA] px-4 py-3 text-sm text-[#B42318]">{error}</p>}
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-[#E3E8F0] px-5 py-3.5">
                    <div>
                        <input ref={fileInput} type="file" multiple hidden onChange={(e) => { setFiles((list) => [...list, ...Array.from(e.target.files || [])]); e.target.value = ""; }} />
                        <Button icon={Paperclip} onClick={() => fileInput.current?.click()}>Attach</Button>
                        <span className="ml-2 text-xs text-[#5B6475]">Up to {MAX_FILES_MB} MB</span>
                    </div>
                    <Button kind="primary" type="submit" icon={Send} disabled={sending}>{sending ? "Sending…" : "Send"}</Button>
                </div>
            </form>
        </div>
    );
}

/* ------------------------------------------------------------------ */
/* Reading an email                                                    */
/* ------------------------------------------------------------------ */

function EmailBody({ mail }) {
    const [showHtml, setShowHtml] = useState(true);
    if (mail.html && showHtml) {
        // Sandboxed: the email's own scripts never run; links open in a new tab.
        const doc = `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>body{font-family:system-ui,sans-serif;font-size:14px;line-height:1.55;color:#0F172A;margin:0;padding:4px;word-wrap:break-word}img{max-width:100%;height:auto}</style></head><body>${mail.html}</body></html>`;
        return (
            <div>
                <iframe title="Email" sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={doc} className="h-[60vh] w-full rounded-xl border border-[#EBEFF5] bg-white" />
                <button type="button" onClick={() => setShowHtml(false)} className="mt-2 text-xs font-medium text-[#1E4FB4] hover:underline">Show as plain text</button>
            </div>
        );
    }
    return (
        <div>
            <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-6 text-[#0F172A]">{mail.text || "(This email has no text.)"}</pre>
            {mail.html && <button type="button" onClick={() => setShowHtml(true)} className="mt-2 text-xs font-medium text-[#1E4FB4] hover:underline">Show formatted</button>}
        </div>
    );
}

function Reader({ folder, uid, address, onBack, onReply, onMoved, onFlag }) {
    const [mail, setMail] = useState(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        let active = true; // the page gives each email its own Reader (key), so state starts fresh
        API.get(`/mailbox/messages/${folder}/${uid}`)
            .then(({ data }) => { if (active) setMail(data); })
            .catch((err) => { if (active) setError(errorText(err, "Couldn't open this email.")); });
        return () => { active = false; };
    }, [folder, uid]);

    const download = async (file) => {
        try {
            const { data } = await API.get(`/mailbox/messages/${folder}/${uid}/files/${file.index}`, { responseType: "blob" });
            const url = URL.createObjectURL(data);
            const a = document.createElement("a");
            a.href = url;
            a.download = file.filename;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 2000);
        } catch (err) {
            setError(errorText(err, "Couldn't download the file."));
        }
    };

    const moveTo = async (to) => {
        setBusy(true);
        try {
            await API.post(`/mailbox/messages/${folder}/${uid}/move`, { to });
            onMoved(`Moved to ${FOLDER_INFO[to].label}`);
        } catch (err) {
            setError(errorText(err, "Couldn't move this email."));
            setBusy(false);
        }
    };

    const markUnread = async () => {
        await API.post(`/mailbox/messages/${folder}/${uid}/flags`, { seen: false }).catch(() => {});
        onFlag(uid, { seen: false });
        onBack();
    };

    const reply = (all) => {
        const from = mail.reply_to?.length ? mail.reply_to : mail.from;
        const me = address.toLowerCase();
        const others = all ? [...mail.to, ...mail.cc].filter((a) => a.email.toLowerCase() !== me && !from.some((f) => f.email === a.email)) : [];
        const quoted = (mail.text || "").split("\n").map((l) => `> ${l}`).join("\n");
        onReply({
            to: addrText(folder === "sent" ? mail.to : from),
            cc: addrText(others),
            subject: /^re:/i.test(mail.subject) ? mail.subject : `Re: ${mail.subject}`,
            body: `\n\n\nOn ${longDate(mail.date)}, ${who(mail.from)} wrote:\n${quoted}`,
            replyUid: uid,
            replyFolder: folder,
        });
    };


    return (
        <div className="flex h-full flex-col">
            <div className="flex flex-wrap items-center gap-2 border-b border-[#E3E8F0] px-4 py-3 sm:px-5">
                <button type="button" onClick={onBack} className="rounded-lg p-2 text-[#5B6475] hover:bg-[#F3F6FB] lg:hidden" aria-label="Back to list"><ArrowLeft size={18} /></button>
                {mail && (
                    <>
                        <Button kind="primary" icon={Reply} onClick={() => reply(false)}>Reply</Button>
                        {mail.to.length + mail.cc.length > 1 && <Button icon={ReplyAll} onClick={() => reply(true)}>Reply all</Button>}
                        <span className="flex-1" />
                        {folder !== "sent" && <Button icon={MailOpen} onClick={markUnread} title="Mark as unread" aria-label="Mark as unread" />}
                        {folder === "spam" && <Button icon={Undo2} disabled={busy} onClick={() => moveTo("inbox")}>Not spam</Button>}
                        {folder === "trash"
                            ? <Button icon={Undo2} disabled={busy} onClick={() => moveTo("inbox")}>Back to Inbox</Button>
                            : <Button icon={Trash2} disabled={busy} onClick={() => moveTo("trash")} title="Move to Trash" aria-label="Move to Trash" />}
                    </>
                )}
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
                {error && <p className="mb-4 rounded-xl border border-[#F5C2BD] bg-[#FDECEA] px-4 py-3 text-sm text-[#B42318]">{error}</p>}
                {!mail && !error && <p className="py-16 text-center text-sm text-[#5B6475]">Opening…</p>}
                {mail && (
                    <article>
                        <h2 className="text-xl font-semibold leading-snug text-[#0F172A]">{mail.subject}</h2>
                        <div className="mt-4 flex items-start gap-3">
                            <Initial name={who(mail.from)} />
                            <div className="min-w-0 flex-1">
                                <p className="text-sm text-[#0F172A]"><b>{who(mail.from)}</b> <span className="text-[#5B6475]">{mail.from[0]?.name ? `<${mail.from[0].email}>` : ""}</span></p>
                                <p className="text-xs text-[#5B6475]">To {addrText(mail.to)}{mail.cc.length ? ` · Cc ${addrText(mail.cc)}` : ""}</p>
                            </div>
                            <p className="shrink-0 text-xs text-[#5B6475]">{longDate(mail.date)}</p>
                        </div>
                        <div className="mt-5"><EmailBody mail={mail} /></div>
                        {mail.attachments.length > 0 && (
                            <div className="mt-5 border-t border-[#EBEFF5] pt-4">
                                <p className="mb-2 text-xs font-semibold text-[#5B6475]">{mail.attachments.length} {mail.attachments.length === 1 ? "attachment" : "attachments"}</p>
                                <div className="flex flex-wrap gap-2">
                                    {mail.attachments.map((f) => (
                                        <button key={f.index} type="button" onClick={() => download(f)} className="inline-flex max-w-full items-center gap-2 rounded-xl border border-[#E3E8F0] px-3 py-2 text-left text-sm hover:bg-[#F3F6FB]">
                                            <Paperclip size={15} className="shrink-0 text-[#5B6475]" />
                                            <span className="min-w-0 truncate font-medium text-[#0F172A]">{f.filename}</span>
                                            <span className="shrink-0 text-xs text-[#5B6475]">{fileSize(f.size)}</span>
                                            <Download size={14} className="shrink-0 text-[#1E4FB4]" />
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </article>
                )}
            </div>
        </div>
    );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function MailboxPage() {
    const [status, setStatus] = useState(null);
    const [folder, setFolder] = useState("inbox");
    const [folders, setFolders] = useState(["inbox", "sent", "spam", "trash"]);
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState("");
    const [query, setQuery] = useState("");
    const [unreadOnly, setUnreadOnly] = useState(false);
    const [list, setList] = useState({ key: null, messages: [], total: 0, error: "" });
    const [tick, setTick] = useState(0);
    const [openUid, setOpenUid] = useState(null);
    const [draft, setDraft] = useState(null);
    const [toast, setToast] = useState("");

    useEffect(() => {
        API.get("/mailbox/status")
            .then(({ data }) => setStatus(data))
            .catch((err) => setStatus({ configured: false, address: "info@livingtheadventure.in", error: errorText(err, "") }));
    }, []);

    const listKey = `${folder}|${page}|${query}|${unreadOnly}|${tick}`;
    useEffect(() => {
        if (!status?.configured) return undefined;
        let active = true;
        API.get("/mailbox/messages", { params: { folder, page, q: query || undefined, unread: unreadOnly || undefined } })
            .then(({ data }) => {
                if (!active) return;
                setList({ key: listKey, messages: data.messages, total: data.total, error: "" });
                if (data.folders?.length) setFolders(data.folders.filter((f) => f !== "drafts"));
            })
            .catch((err) => { if (active) setList({ key: listKey, messages: [], total: 0, error: errorText(err, "Couldn't load emails.") }); });
        return () => { active = false; };
    }, [status, folder, page, query, unreadOnly, listKey]);

    useEffect(() => {
        if (!toast) return undefined;
        const t = setTimeout(() => setToast(""), 3500);
        return () => clearTimeout(t);
    }, [toast]);

    const loading = list.key !== listKey;
    const pages = Math.max(1, Math.ceil(list.total / 30));
    const refresh = useCallback(() => setTick((n) => n + 1), []);
    const chooseFolder = (f) => { setFolder(f); setPage(1); setOpenUid(null); setUnreadOnly(false); };
    const patch = (uid, changes) => setList((l) => ({ ...l, messages: l.messages.map((m) => (m.uid === uid ? { ...m, ...changes } : m)) }));
    const open = (m) => { setOpenUid(m.uid); if (!m.seen) patch(m.uid, { seen: true }); };
    const unreadHere = useMemo(() => list.messages.filter((m) => !m.seen).length, [list.messages]);

    const toggleStar = async (e, m) => {
        e.stopPropagation();
        patch(m.uid, { flagged: !m.flagged });
        try { await API.post(`/mailbox/messages/${folder}/${m.uid}/flags`, { flagged: !m.flagged }); } catch { patch(m.uid, { flagged: m.flagged }); }
    };

    return (
        <Page title="Mailbox" text={`${status?.address || "info@livingtheadventure.in"}, the same inbox as Hostinger webmail.`}
            onRefresh={status?.configured ? refresh : undefined} loading={loading}
            actions={status?.configured && <Button kind="primary" icon={PenSquare} onClick={() => setDraft({})}>Write email</Button>}>
                {!status && <p className="py-16 text-center text-sm text-[#5B6475]">Loading…</p>}
                {status && !status.configured && (status.error
                    ? <Problem>{status.error}</Problem>
                    : <SetupCard address={status.address} />)}

                {status?.configured && (
                    <div className="grid overflow-hidden rounded-2xl border border-[#E3E8F0] bg-white lg:h-[calc(100vh-14rem)] lg:min-h-[32rem] lg:grid-cols-[22rem_1fr]">
                        {/* List */}
                        <section className={`flex min-h-0 flex-col border-[#E3E8F0] lg:border-r ${openUid ? "hidden lg:flex" : "flex"}`}>
                            <div className="space-y-3 border-b border-[#E3E8F0] p-3">
                                <div className="flex flex-wrap gap-1" role="group" aria-label="Folders">
                                    {folders.map((f) => {
                                        const Icon = FOLDER_INFO[f]?.icon || Inbox;
                                        return (
                                            <button key={f} type="button" aria-pressed={folder === f} onClick={() => chooseFolder(f)}
                                                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium ${folder === f ? "bg-[#EAF0FB] text-[#0F3D91]" : "text-[#5B6475] hover:bg-[#F3F6FB]"}`}>
                                                <Icon size={14} />{FOLDER_INFO[f]?.label || f}
                                            </button>
                                        );
                                    })}
                                </div>
                                <form onSubmit={(e) => { e.preventDefault(); setQuery(search.trim()); setPage(1); setOpenUid(null); }}>
                                    <SearchBox label="Search emails" value={search} onChange={(v) => { setSearch(v); if (!v) { setQuery(""); setPage(1); } }} placeholder="Search, then press Enter" />
                                </form>
                                <div className="flex items-center justify-between text-xs text-[#5B6475]">
                                    <span>{loading ? "Loading…" : `${list.total} ${list.total === 1 ? "email" : "emails"}${query ? ` for "${query}"` : ""}`}</span>
                                    {folder === "inbox" && (
                                        <label className="inline-flex cursor-pointer items-center gap-1.5">
                                            <input type="checkbox" checked={unreadOnly} onChange={(e) => { setUnreadOnly(e.target.checked); setPage(1); }} className="accent-[#0F3D91]" />
                                            Unread only{!unreadOnly && unreadHere ? ` (${unreadHere})` : ""}
                                        </label>
                                    )}
                                </div>
                            </div>
                            {list.error && !loading && (
                                <div className="px-3 pt-3"><Problem>{list.error}</Problem></div>
                            )}
                            <ul className={`min-h-0 flex-1 divide-y divide-[#EBEFF5] overflow-y-auto ${loading ? "opacity-60" : ""}`}>
                                {!loading && !list.error && list.messages.length === 0 && <li className="px-5 py-14 text-center text-sm text-[#5B6475]">{query ? "No emails match." : "Nothing here."}</li>}
                                {list.messages.map((m) => {
                                    const person = folder === "sent" || folder === "drafts" ? `To: ${who(m.to)}` : who(m.from);
                                    return (
                                        <li key={m.uid}>
                                            <div role="button" tabIndex={0} onClick={() => open(m)} onKeyDown={(e) => { if (e.key === "Enter") open(m); }}
                                                className={`flex cursor-pointer gap-3 px-3.5 py-3 outline-none hover:bg-[#F8FAFD] focus-visible:bg-[#F3F6FB] ${openUid === m.uid ? "bg-[#EAF0FB] hover:bg-[#EAF0FB]" : ""}`}>
                                                <span className={`mt-2 h-2 w-2 shrink-0 rounded-full ${m.seen ? "bg-transparent" : "bg-[#1E4FB4]"}`} aria-label={m.seen ? undefined : "Unread"} />
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-baseline gap-2">
                                                        <p className={`min-w-0 flex-1 truncate text-sm ${m.seen ? "text-[#334155]" : "font-semibold text-[#0F172A]"}`}>{person || "(unknown)"}</p>
                                                        <span className={`shrink-0 text-xs ${m.seen ? "text-[#5B6475]" : "font-medium text-[#1E4FB4]"}`}>{shortDate(m.date)}</span>
                                                    </div>
                                                    <div className="mt-0.5 flex items-center gap-1.5">
                                                        <p className={`min-w-0 flex-1 truncate text-sm ${m.seen ? "text-[#5B6475]" : "font-medium text-[#0F172A]"}`}>{m.subject}</p>
                                                        {m.answered && <Reply size={13} className="shrink-0 text-[#5B6475]" aria-label="Replied" />}
                                                        {m.has_attachments && <Paperclip size={13} className="shrink-0 text-[#5B6475]" aria-label="Has attachment" />}
                                                        <button type="button" onClick={(e) => toggleStar(e, m)} aria-label={m.flagged ? "Remove star" : "Star"} className="shrink-0 rounded p-0.5">
                                                            <Star size={14} className={m.flagged ? "fill-[#F59E0B] text-[#F59E0B]" : "text-[#5B6475] hover:text-[#5B6475]"} />
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        </li>
                                    );
                                })}
                            </ul>
                            {pages > 1 && (
                                <div className="flex items-center justify-between border-t border-[#E3E8F0] px-3.5 py-2.5 text-sm">
                                    <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded-lg px-2.5 py-1.5 font-medium text-[#1E4FB4] hover:bg-[#F3F6FB] disabled:opacity-40">Newer</button>
                                    <span className="text-xs text-[#5B6475]">Page {page} of {pages}</span>
                                    <button type="button" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="rounded-lg px-2.5 py-1.5 font-medium text-[#1E4FB4] hover:bg-[#F3F6FB] disabled:opacity-40">Older</button>
                                </div>
                            )}
                        </section>

                        {/* Reader */}
                        <section className={`min-h-[60vh] min-w-0 lg:min-h-0 ${openUid ? "block" : "hidden lg:block"}`}>
                            {openUid ? (
                                <Reader
                                    key={`${folder}-${openUid}`}
                                    folder={folder}
                                    uid={openUid}
                                    address={status.address}
                                    onBack={() => setOpenUid(null)}
                                    onReply={setDraft}
                                    onFlag={patch}
                                    onMoved={(text) => { setToast(text); setOpenUid(null); refresh(); }}
                                />
                            ) : (
                                <div className="flex h-full flex-col items-center justify-center gap-2 p-10 text-center text-sm text-[#5B6475]">
                                    <Mail size={28} className="text-[#5B6475]" />
                                    Pick an email to read it.
                                </div>
                            )}
                        </section>
                    </div>
                )}

            {draft && <Compose draft={draft} onClose={() => setDraft(null)} onSent={(text) => { setDraft(null); setToast(text); refresh(); }} />}
            {toast && (
                <div role="status" className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-[#0F172A] px-4 py-2.5 text-sm text-white shadow-lg">{toast}</div>
            )}
        </Page>
    );
}
