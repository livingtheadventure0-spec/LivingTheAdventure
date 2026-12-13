import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { FaArrowRight, FaCheck, FaChevronRight, FaPlus, FaShareAlt, FaWhatsapp } from "react-icons/fa";
import Footer from "../Footer/Footer";
import Brochure from "./Brochure.jsx";
import EnquiryForm from "./EnquiryForm.jsx";
import ScaleDrawing from "./ScaleDrawing.jsx";
import ShareDialog from "./ShareDialog.jsx";
import { Heading, Pic, PhotoNote, PRIMARY, SECONDARY } from "./parts.jsx";
import { describePage, hasMarathi, headingClass, inLanguage, loadService, loadServices, peekService, peekServices, servicePageUrl, whatsappLink } from "./development.js";

const WORDS = {
    enquire: ["Send enquiry", "चौकशी पाठवा"],
    files: ["PDF and PPT", "PDF आणि PPT"],
    share: ["Share", "शेअर करा"],
    linkNote: ["The link opens this page, where the PDF and PPT can be downloaded.", "या लिंकवरून हे पान उघडते. तिथे PDF आणि PPT डाउनलोड करता येतात."],
    plan: ["How the sessions run", "सत्रांचे वेळापत्रक"],
    session: ["Session", "सत्र"],
    safety: ["Safety comes first", "सुरक्षितता प्रथम"],
    photos: ["Photos", "फोटो"],
    questions: ["Common questions", "नेहमीचे प्रश्न"],
    more: ["More from us", "आमच्या इतर सेवा"],
};
const SECTION = "mt-20 sm:mt-32";

/** How wide each photo is, out of 6, so every row is full: wide and narrow take turns. */
function tileWidths(count) {
    const widths = [];
    while (widths.length < count) {
        const left = count - widths.length;
        if (left === 1) widths.push(6);
        else if (left === 3) widths.push(2, 2, 2);
        else if (count === 2) widths.push(3, 3);
        else widths.push(...(widths.length % 4 === 0 ? [4, 2] : [2, 4]));
    }
    return widths;
}
const WIDTH = { 2: "lg:col-span-2", 3: "lg:col-span-3", 4: "lg:col-span-4", 6: "lg:col-span-6" };

/** A group of activities: large photos with their names. Phones swipe through them. */
function Activities({ section, t, lang }) {
    const withPhoto = section.items.filter((item) => item.photo_url);
    const plain = section.items.filter((item) => !item.photo_url);
    const widths = tileWidths(withPhoto.length);
    return (
        <section aria-label={t(section, "title")} className={SECTION}>
            <div className="grid gap-4 lg:grid-cols-2 lg:items-end lg:gap-14">
                <Heading lang={lang}>{t(section, "title")}</Heading>
                {t(section, "text") && <p className="max-w-lg text-lg leading-relaxed text-neutral-300 lg:pb-1.5">{t(section, "text")}</p>}
            </div>
            {withPhoto.length > 0 && (
                <ul className="-mx-4 mt-8 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 lg:mt-10 lg:grid-cols-6 [&::-webkit-scrollbar]:hidden">
                    {withPhoto.map((item, i) => (
                        <li key={i} className={`relative isolate flex h-[26rem] w-[82vw] shrink-0 snap-start items-end overflow-hidden rounded-2xl bg-neutral-900 sm:w-auto lg:h-[27rem] ${WIDTH[widths[i]]}`}>
                            <Pic src={item.photo_url} alt="" loading="lazy" className="absolute inset-0 -z-20 h-full w-full object-cover" />
                            <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/95 via-black/45 via-45% to-transparent to-75%" aria-hidden="true" />
                            <div className="p-5 sm:p-6">
                                <h3 className="text-2xl font-semibold leading-tight text-white">{t(item, "name")}</h3>
                                {t(item, "text") && <p className="mt-2 max-w-md text-base leading-relaxed text-neutral-200">{t(item, "text")}</p>}
                            </div>
                        </li>
                    ))}
                </ul>
            )}
            {plain.length > 0 && (
                <ul className="mt-8 grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
                    {plain.map((item, i) => (
                        <li key={i}>
                            <h3 className="text-xl font-semibold text-white">{t(item, "name")}</h3>
                            {t(item, "text") && <p className="mt-1.5 text-base leading-relaxed text-neutral-400">{t(item, "text")}</p>}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

/** The same activities as a timetable, when the admin has given them session numbers. */
function SessionPlan({ sections, t, lang, word }) {
    const sessions = new Map();
    for (const item of sections.flatMap((section) => section.items)) {
        if (item.session) sessions.set(item.session, [...(sessions.get(item.session) || []), item]);
    }
    if (sessions.size < 2) return null;
    const number = new Intl.NumberFormat(lang === "mr" ? "mr-IN" : "en-IN");
    return (
        <section aria-labelledby="plan-title" className={`${SECTION} rounded-3xl bg-amber-300 p-6 text-black sm:p-10 lg:p-14`}>
            <Heading id="plan-title" lang={lang}>{word("plan")}</Heading>
            <ol className="mt-10 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
                {[...sessions].sort(([a], [b]) => a - b).map(([session, items]) => (
                    <li key={session} className="border-t-2 border-black pt-4">
                        <h3 className={`text-3xl ${headingClass(lang)}`}>{word("session")} {number.format(session)}</h3>
                        <ul className="mt-3 space-y-2 text-base font-medium">{items.map((item, i) => <li key={i}>{t(item, "name")}</li>)}</ul>
                    </li>
                ))}
            </ol>
        </section>
    );
}

/** One thing we build, with a button that puts it on the enquiry. */
function AttractionCard({ attraction, picked, onToggle }) {
    const { name, text, facts, photo_url: photo } = attraction;
    const [lead, ...rest] = facts;
    return (
        <li className={`flex flex-col overflow-hidden rounded-2xl bg-neutral-900 ring-2 transition-shadow ${picked ? "ring-amber-300" : "ring-transparent"}`}>
            {photo && <Pic src={photo} alt={name} loading="lazy" className="aspect-[4/3] w-full object-cover" />}
            <div className="flex flex-1 flex-col p-5 sm:p-6">
                <div className="flex items-start justify-between gap-4">
                    <h3 className="text-2xl font-semibold leading-tight text-white">{name}</h3>
                    {lead && <p className="shrink-0 text-right text-sm text-neutral-400"><strong className="block font-bebas text-3xl font-normal leading-none tracking-normal! text-amber-300">{lead.value.replace(/^About /i, "")}</strong>{lead.label}</p>}
                </div>
                {text && <p className="mt-3 text-base leading-relaxed text-neutral-300">{text}</p>}
                {rest.length > 0 && (
                    <dl className="mt-4 space-y-1.5 text-sm">
                        {rest.map((f, i) => <div key={i} className="flex justify-between gap-4"><dt className="text-neutral-400">{f.label}</dt><dd className="text-right text-white">{f.value}</dd></div>)}
                    </dl>
                )}
                <div className="mt-auto pt-6">
                    <button type="button" aria-pressed={picked} aria-label={`Add ${name} to enquiry`} onClick={onToggle}
                        className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-4 text-base font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-white ${picked ? "bg-amber-300 text-black hover:bg-amber-200" : "bg-white/10 text-white hover:bg-white hover:text-black"}`}>
                        {picked ? <FaCheck aria-hidden="true" /> : <FaPlus aria-hidden="true" />}{picked ? "Added to enquiry" : "Add to enquiry"}
                    </button>
                </div>
            </div>
        </li>
    );
}

/** Links to the other services, so a visitor never reaches a dead end. */
function OtherServices({ slug, t, lang, word }) {
    const [services, setServices] = useState(() => peekServices()?.services || []);
    useEffect(() => {
        let active = true;
        loadServices().then((d) => { if (active) setServices(d.services); }).catch(() => {});
        return () => { active = false; };
    }, []);
    const others = services.filter((s) => s.slug !== slug);
    if (!others.length) return null;
    return (
        <nav aria-label={word("more")} className={SECTION}>
            <Heading lang={lang}>{word("more")}</Heading>
            <ul className="mt-8 divide-y divide-white/15 border-y border-white/15">
                {others.map((s) => (
                    <li key={s.slug}>
                        <Link to={`/development/${s.slug}`} className="group flex items-center gap-4 py-4 outline-none focus-visible:ring-2 focus-visible:ring-amber-300 sm:gap-7">
                            {s.cover_url && <Pic src={s.cover_url} alt="" loading="lazy" className="h-16 w-20 shrink-0 rounded-lg object-cover sm:h-20 sm:w-32" />}
                            <span className="min-w-0 flex-1 text-lg font-semibold text-white transition-colors group-hover:text-amber-300 sm:text-2xl">{t(s, "name")}</span>
                            <FaArrowRight className="shrink-0 text-amber-300" aria-hidden="true" />
                        </Link>
                    </li>
                ))}
            </ul>
        </nav>
    );
}

function Message({ title, children }) {
    return (
        <main className="flex min-h-screen items-center justify-center bg-black px-6 text-center text-white">
            <div className="max-w-md">
                <h1 className="font-bebas text-4xl uppercase">{title}</h1>
                {children}
                <Link to="/development" className="mt-6 inline-block rounded-full bg-white px-6 py-3 text-sm font-semibold text-black hover:bg-neutral-200">See all services</Link>
            </div>
        </main>
    );
}

export default function ServicePage() {
    const { slug } = useParams();
    const [params] = useSearchParams();
    // A fresh page for each service, so choices never carry over to another one.
    return <Service key={slug} slug={slug} preview={params.get("preview")} />;
}

function Service({ slug, preview }) {
    const [service, setService] = useState(() => peekService(slug, preview) || null);
    const [error, setError] = useState(null);
    const [lang, setLang] = useState("en");
    const [pickedIds, setPickedIds] = useState([]);
    const [formInView, setFormInView] = useState(false);
    const [sharing, setSharing] = useState(null); // "page" | "files"

    useEffect(() => {
        let active = true;
        window.scrollTo({ top: 0, left: 0, behavior: "instant" });
        loadService(slug, preview).then((s) => { if (active) setService(s); }).catch((err) => { if (active) setError(err); });
        return () => { active = false; };
    }, [slug, preview]);

    // A shared link can point at a part of the page, which exists only once the service has loaded.
    const loaded = Boolean(service);
    useEffect(() => {
        if (loaded && window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
    }, [loaded]);

    useEffect(() => (service ? describePage(`${service.name} in Pune & Maharashtra | Living The Adventure`, service.tagline) : undefined), [service]);

    // The phone bar steps aside once the form itself is on screen.
    useEffect(() => {
        const form = document.getElementById("enquiry");
        if (!form) return undefined;
        const observer = new IntersectionObserver(([entry]) => setFormInView(entry.isIntersecting || entry.boundingClientRect.top < 0));
        observer.observe(form);
        return () => observer.disconnect();
    }, [service]);

    const groups = useMemo(() => {
        const byName = new Map();
        for (const a of service?.attractions || []) byName.set(a.group_name, [...(byName.get(a.group_name) || []), a]);
        return [...byName];
    }, [service]);

    if (error && !service) {
        return error.status === 404
            ? <Message title="This page isn't available"><p className="mt-3 text-neutral-400">It may have moved or been taken down.</p></Message>
            : <Message title="We couldn't load this page"><p className="mt-3 text-neutral-400">Please check your internet and try again.</p></Message>;
    }
    if (!service) {
        return (
            <div className="min-h-screen bg-black px-4 pt-24 sm:pl-24" role="status" aria-label="Loading">
                <div className="mx-auto max-w-6xl animate-pulse space-y-5 motion-reduce:animate-none"><div className="h-14 w-3/4 rounded-lg bg-white/10" /><div className="h-5 w-1/2 rounded bg-white/10" /><div className="h-64 rounded-2xl bg-white/[0.06]" /></div>
            </div>
        );
    }

    const t = inLanguage(lang);
    const word = (key) => WORDS[key][lang === "mr" ? 1 : 0];
    const picked = service.attractions.filter((a) => pickedIds.includes(a.id));
    const toggle = (id) => setPickedIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
    const message = [`${t(service, "name")}, Living The Adventure`, t(service, "tagline")].filter(Boolean).join("\n");
    const ask = whatsappLink(`Hi Living The Adventure, I'm interested in ${service.name}.${picked.length ? ` Attractions: ${picked.map((a) => a.name).join(", ")}.` : ""}`);

    return (
        <div className="min-h-screen bg-black text-white" lang={lang}>
            {service.status !== "published" && <p role="status" className="bg-amber-300 px-4 py-2.5 pl-16 text-center text-sm font-semibold text-black">Preview only. Visitors can't see this page until you publish it.</p>}

            <header className="relative isolate flex min-h-[88svh] items-end overflow-hidden">
                {service.cover_url && (
                    <>
                        <Pic src={service.cover_url} alt="" fetchPriority="high" className="absolute inset-0 -z-20 h-full w-full object-cover" />
                        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black via-black/55 to-black/5" aria-hidden="true" />
                    </>
                )}
                <div className="w-full px-4 pb-10 pt-40 sm:px-12 sm:pb-14 lg:px-24">
                    <div className="mx-auto max-w-6xl">
                        <nav aria-label="Breadcrumb" className="mb-5 flex items-center gap-2 text-sm text-neutral-200">
                            <Link to="/development" className="underline-offset-4 hover:text-white hover:underline">Development</Link>
                            <FaChevronRight className="text-[10px]" aria-hidden="true" /><span>{t(service, "name")}</span>
                        </nav>
                        <h1 className={`max-w-4xl text-balance ${lang === "mr" ? "text-5xl sm:text-7xl" : "text-[4rem] sm:text-8xl lg:text-9xl"} ${headingClass(lang)}`}>{t(service, "name")}</h1>
                        {t(service, "tagline") && <p className="mt-5 max-w-2xl text-xl leading-relaxed text-neutral-100 sm:text-2xl">{t(service, "tagline")}</p>}
                        <div className="mt-8 flex flex-wrap items-center gap-3">
                            {/* Phones have this button in the bar at the bottom. */}
                            <a href="#enquiry" className={`${PRIMARY} max-sm:hidden`}>{word("enquire")}</a>
                            <a href="#brochure" className={SECONDARY}>{word("files")}</a>
                            <button type="button" onClick={() => setSharing("page")} className={SECONDARY}><FaShareAlt className="text-sm" aria-hidden="true" />{word("share")}</button>
                            {hasMarathi(service) && (
                                <div role="group" aria-label="Language" className="flex rounded-full border border-white/40 bg-black/40 p-1 text-base font-semibold">
                                    {[["en", "English"], ["mr", "मराठी"]].map(([code, label]) => (
                                        <button key={code} type="button" lang={code} aria-pressed={lang === code} onClick={() => setLang(code)} className={`min-h-10 rounded-full px-4 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-amber-300 ${lang === code ? "bg-white text-black" : "text-neutral-100 hover:text-white"}`}>{label}</button>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </header>

            <main className="px-4 pb-16 sm:px-12 lg:px-24">
                <div className="mx-auto max-w-6xl">
                    {(service.description || service.facts.length > 0) && (
                        <section className="grid gap-10 pt-10 sm:pt-16 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-20">
                            <p className="max-w-2xl whitespace-pre-line text-xl leading-relaxed text-neutral-100">{t(service, "description")}</p>
                            {service.facts.length > 0 && (
                                <dl className="grid grid-cols-2 content-start gap-x-8 gap-y-7">
                                    {service.facts.map((f, i) => {
                                        const value = t(f, "value");
                                        return <div key={i} className={`flex flex-col-reverse justify-end ${value.length > 8 ? "col-span-2" : ""}`}><dt className="mt-1 text-base text-neutral-400">{t(f, "label")}</dt><dd className={`text-amber-300 ${headingClass(lang)} ${value.length > 8 ? "text-4xl" : "text-6xl"}`}>{value}</dd></div>;
                                    })}
                                </dl>
                            )}
                        </section>
                    )}

                    {service.sections.map((section, i) => <Activities key={i} section={section} t={t} lang={lang} />)}
                    <SessionPlan sections={service.sections} t={t} lang={lang} word={word} />

                    {groups.map(([group, attractions], i) => (
                        <div key={group}>
                            <section aria-label={group || "Attractions"} className={SECTION}>
                                <Heading>{group || "Attractions"}</Heading>
                                <ul className={`mt-8 grid gap-4 sm:grid-cols-2 lg:mt-10 ${attractions.length === 4 ? "xl:grid-cols-4" : "lg:grid-cols-3 lg:gap-5"}`}>
                                    {attractions.map((a) => <AttractionCard key={a.id} attraction={a} picked={pickedIds.includes(a.id)} onToggle={() => toggle(a.id)} />)}
                                </ul>
                            </section>
                            {i === 0 && <div className={SECTION}><ScaleDrawing attractions={service.attractions} /></div>}
                        </div>
                    ))}

                    {service.safety.length > 0 && (
                        <section className={`${SECTION} grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-16`}>
                            <Heading lang={lang}>{word("safety")}</Heading>
                            <ul className="divide-y divide-white/15 border-y border-white/15">
                                {service.safety.map((s, i) => <li key={i} className="flex gap-4 py-5 text-lg leading-relaxed text-neutral-100"><FaCheck className="mt-1.5 shrink-0 text-base text-amber-300" aria-hidden="true" />{t(s, "text")}</li>)}
                            </ul>
                        </section>
                    )}

                    {service.gallery.length > 0 && (
                        <section className={SECTION}>
                            <Heading lang={lang}>{word("photos")}</Heading>
                            <ul className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
                                {service.gallery.map((url, i) => <li key={url}><Pic src={url} alt={`${service.name}, photo ${i + 1}`} loading="lazy" className="aspect-[4/3] w-full rounded-xl object-cover" /></li>)}
                            </ul>
                        </section>
                    )}

                    {service.questions.length > 0 && (
                        <section className={`${SECTION} grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-16`}>
                            <Heading lang={lang}>{word("questions")}</Heading>
                            <dl className="space-y-8">
                                {service.questions.map((q, i) => <div key={i}><dt className="text-xl font-semibold text-white">{t(q, "question")}</dt><dd className="mt-2 whitespace-pre-line text-lg leading-relaxed text-neutral-300">{t(q, "answer")}</dd></div>)}
                            </dl>
                        </section>
                    )}

                    <Brochure service={service} lang={lang} message={message} onShareLink={() => setSharing("files")} className={SECTION} />

                    <div className={SECTION}><EnquiryForm service={service} chosen={picked} onRemoveChosen={toggle} onSent={() => setPickedIds([])} lang={lang} /></div>
                    <OtherServices slug={slug} t={t} lang={lang} word={word} />
                    <PhotoNote urls={[service.cover_url, ...service.gallery, ...service.sections.flatMap((section) => section.items.map((item) => item.photo_url)), ...service.attractions.map((a) => a.photo_url)]} />
                </div>
            </main>
            <Footer />
            {sharing && <ShareDialog title={t(service, "name")} message={message} url={`${servicePageUrl(service.slug)}${sharing === "files" ? "#brochure" : ""}`} note={sharing === "files" ? word("linkNote") : ""} lang={lang} onClose={() => setSharing(null)} />}

            {/* Phones: enquiry and WhatsApp always within reach. On wide screens it appears once something is chosen. */}
            {!formInView && (
                <div className={`fixed inset-x-0 bottom-0 z-40 border-t border-white/15 bg-black px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 sm:px-12 lg:px-24 ${picked.length ? "" : "sm:hidden"}`}>
                    <div className="mx-auto flex max-w-6xl items-center gap-3">
                        <a href="#enquiry" className="flex min-h-12 flex-1 items-center justify-center rounded-full bg-amber-300 px-5 text-center text-base font-bold text-black sm:flex-none sm:px-8">
                            {picked.length ? `Enquire about ${picked.length} ${picked.length === 1 ? "attraction" : "attractions"}` : word("enquire")}
                        </a>
                        <a href={ask} target="_blank" rel="noopener noreferrer" aria-label="Ask on WhatsApp" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/30 text-xl text-white"><FaWhatsapp aria-hidden="true" /></a>
                    </div>
                </div>
            )}
        </div>
    );
}
