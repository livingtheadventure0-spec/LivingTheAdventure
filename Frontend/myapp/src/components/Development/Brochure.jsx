import { useState } from "react";
import { FaDownload, FaFilePdf, FaFilePowerpoint, FaShareAlt } from "react-icons/fa";
import { canShareFile, saveFile, shareFile } from "../../utils/saveFile.js";
import { fileName, FILES, makeFile } from "./brochure/index.js";
import { Heading } from "./parts.jsx";

const WORDS = {
    title: ["Take it with you", "सोबत घेऊन जा"],
    text: ["This page as a file, with photos and our contact details. Show it to your school, team or partners.", "हे पान फोटो आणि संपर्कासह फाइलमध्ये. शाळेला, टीमला किंवा भागीदारांना दाखवा. फाइल इंग्रजीत आहे."],
    pdf: ["Best for reading and printing", "वाचण्यासाठी आणि प्रिंटसाठी"],
    ppt: ["Best for presenting and editing", "सादरीकरणासाठी आणि बदल करण्यासाठी"],
    download: ["Download", "डाउनलोड"],
    share: ["Share", "शेअर करा"],
    making: ["Making the file…", "फाइल तयार होत आहे…"],
    failed: ["We couldn't make the file. Check your internet and try again.", "फाइल तयार झाली नाही. इंटरनेट तपासा आणि पुन्हा प्रयत्न करा."],
};
const ICONS = { pdf: FaFilePdf, ppt: FaFilePowerpoint };
const BUTTON = "inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full px-6 text-base font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50 sm:flex-none";

/** The service as a PDF and a PPT, each to download or share. */
export default function Brochure({ service, lang, message, onShareLink, className }) {
    const [busy, setBusy] = useState(""); // "pdf-download", "ppt-share"…
    const [failed, setFailed] = useState(false);
    const word = (key) => WORDS[key][lang === "mr" ? 1 : 0];

    const run = async (kind, action) => {
        setFailed(false);
        const name = fileName(service, kind);
        // A file the owner uploaded, or a phone that can't send this kind of file: share the page's link.
        if (action === "share" && (service[FILES[kind].own] || !canShareFile(name, FILES[kind].type))) { onShareLink(); return; }
        setBusy(`${kind}-${action}`);
        try {
            const blob = await makeFile(service, kind);
            await (action === "share" ? shareFile(blob, name, { title: service.name, text: message }) : saveFile(blob, name));
        } catch (error) {
            console.warn("Couldn't make the file:", error);
            setFailed(true);
        } finally {
            setBusy("");
        }
    };

    return (
        <section id="brochure" aria-labelledby="brochure-title" className={`scroll-mt-20 ${className}`}>
            <div className="grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-16">
                <div>
                    <Heading id="brochure-title" lang={lang}>{word("title")}</Heading>
                    <p className="mt-4 max-w-md text-lg leading-relaxed text-neutral-300">{word("text")}</p>
                </div>
                <div>
                    <ul className="divide-y divide-white/15 border-y border-white/15">
                        {Object.entries(FILES).map(([kind, { label, own }]) => {
                            const Icon = ICONS[kind];
                            return (
                                <li key={kind} className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center">
                                    <div className="flex flex-1 items-center gap-4">
                                        <Icon className="shrink-0 text-3xl text-amber-300" aria-hidden="true" />
                                        <div><h3 className="text-xl font-semibold text-white">{label}</h3><p className="text-base text-neutral-400">{word(kind)}</p></div>
                                    </div>
                                    <div className="flex gap-3">
                                        {service[own]
                                            ? <a href={service[own]} target="_blank" rel="noopener noreferrer" aria-label={`${word("download")} ${label}`} className={`${BUTTON} bg-amber-300 text-black hover:bg-amber-200`}><FaDownload className="text-sm" aria-hidden="true" />{word("download")}</a>
                                            : <button type="button" disabled={Boolean(busy)} onClick={() => run(kind, "download")} aria-label={`${word("download")} ${label}`} className={`${BUTTON} bg-amber-300 text-black hover:bg-amber-200`}><FaDownload className="text-sm" aria-hidden="true" />{word("download")}</button>}
                                        <button type="button" disabled={Boolean(busy)} onClick={() => run(kind, "share")} aria-label={`${word("share")} ${label}`} className={`${BUTTON} bg-white/10 text-white hover:bg-white hover:text-black`}><FaShareAlt className="text-sm" aria-hidden="true" />{word("share")}</button>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                    <p role="status" className="mt-3 min-h-6 text-base text-neutral-300">{busy ? word("making") : failed ? word("failed") : ""}</p>
                </div>
            </div>
        </section>
    );
}
