import { useEffect, useRef, useState } from "react";
import { FaCheck, FaEllipsisH, FaEnvelope, FaLink, FaTimes, FaWhatsapp } from "react-icons/fa";

const WORDS = {
    share: ["Share", "शेअर करा"],
    close: ["Close", "बंद करा"],
    email: ["Email", "ईमेल"],
    copy: ["Copy link", "लिंक कॉपी करा"],
    copied: ["Copied", "कॉपी झाली"],
    more: ["More apps", "इतर अ‍ॅप्स"],
    failed: ["Copy this link:", "ही लिंक कॉपी करा:"],
};
const OPTION = "flex min-h-14 w-full items-center gap-4 rounded-xl px-4 text-left text-base font-semibold text-white outline-none transition-colors hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-amber-300";

/** Sends a link by WhatsApp, email or any other app. */
export default function ShareDialog({ title, message, url, note, lang = "en", onClose }) {
    const dialog = useRef(null);
    const [copied, setCopied] = useState(null); // true | false (could not copy)
    const word = (key) => WORDS[key][lang === "mr" ? 1 : 0];
    useEffect(() => { dialog.current.showModal(); }, []);

    const copy = () => navigator.clipboard.writeText(url).then(() => setCopied(true), () => setCopied(false));
    const full = `${message}\n${url}`;

    return (
        <dialog ref={dialog} onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }} aria-labelledby="share-title"
            className="mx-auto mb-0 mt-auto w-full max-w-full rounded-t-3xl bg-neutral-900 p-0 text-white backdrop:bg-black/75 sm:mb-auto sm:max-w-md sm:rounded-3xl">
            <div className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6">
                <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                        <h2 id="share-title" className="text-2xl font-semibold">{word("share")}</h2>
                        <p className="mt-1 text-base leading-snug text-neutral-300">{title}</p>
                    </div>
                    <button type="button" onClick={() => dialog.current.close()} aria-label={word("close")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 outline-none transition-colors hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-amber-300"><FaTimes aria-hidden="true" /></button>
                </div>
                {note && <p className="mt-4 text-sm leading-relaxed text-neutral-400">{note}</p>}
                <div className="-mx-2 mt-4">
                    <a href={`https://wa.me/?text=${encodeURIComponent(full)}`} target="_blank" rel="noopener noreferrer" className={OPTION}><FaWhatsapp className="text-xl text-amber-300" aria-hidden="true" />WhatsApp</a>
                    <a href={`mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(full)}`} className={OPTION}><FaEnvelope className="text-xl text-amber-300" aria-hidden="true" />{word("email")}</a>
                    <button type="button" onClick={copy} className={OPTION}>{copied ? <FaCheck className="text-xl text-amber-300" aria-hidden="true" /> : <FaLink className="text-xl text-amber-300" aria-hidden="true" />}<span aria-live="polite">{word(copied ? "copied" : "copy")}</span></button>
                    {typeof navigator.share === "function" && <button type="button" onClick={() => navigator.share({ title, text: message, url }).catch(() => {})} className={OPTION}><FaEllipsisH className="text-xl text-amber-300" aria-hidden="true" />{word("more")}</button>}
                </div>
                {copied === false && <p role="alert" className="mt-3 break-all text-sm text-neutral-300">{word("failed")} {url}</p>}
            </div>
        </dialog>
    );
}
