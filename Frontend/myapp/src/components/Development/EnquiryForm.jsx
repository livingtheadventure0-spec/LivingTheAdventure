import { useState } from "react";
import { FaCheck, FaTimes, FaWhatsapp } from "react-icons/fa";
import { apiUrl } from "../../api/config.js";
import { postForm, saveAndEmail } from "../../api/officeEmail.js";
import { Heading } from "./parts.jsx";
import { comingMonths, DISPLAY_PHONE, PHONE, whatsappLink } from "./development.js";

// What each kind of service asks for. `people` is left out where it makes no sense.
const FIELDS = {
    school: { organisation: ["School name", "शाळेचे नाव"], people: ["Number of students", "विद्यार्थ्यांची संख्या"], city: ["City or area", "शहर किंवा परिसर"] },
    company: { organisation: ["Company name", "कंपनीचे नाव"], people: ["Team size", "टीममधील व्यक्ती"], city: ["City", "शहर"] },
    site: { organisation: ["Company or property name", "कंपनी किंवा मालमत्तेचे नाव"], city: ["Land or site location", "जागेचे ठिकाण"] },
    general: { organisation: ["School, company or group", "शाळा, कंपनी किंवा गट"], people: ["Number of people", "व्यक्तींची संख्या"], city: ["City", "शहर"] },
};

const TEXT = {
    title: ["Tell us your idea", "तुमची कल्पना सांगा"],
    intro: ["Your name and phone number are enough. We will call you to plan the rest.", "नाव आणि फोन नंबर पुरेसे आहेत. पुढचे नियोजन करण्यासाठी आम्ही फोन करू."],
    service: ["What are you interested in?", "तुम्हाला कशात रस आहे?"],
    unsure: ["Not sure yet", "अजून ठरले नाही"],
    name: ["Your name", "तुमचे नाव"],
    phone: ["Phone number", "फोन नंबर"],
    email: ["Email", "ईमेल"],
    month: ["Preferred month", "सोयीचा महिना"],
    message: ["Anything else we should know?", "आणखी काही सांगायचे आहे का?"],
    optional: ["optional", "ऐच्छिक"],
    chosen: ["Attractions you chose", "तुम्ही निवडलेले उपक्रम"],
    send: ["Send enquiry", "चौकशी पाठवा"],
    sending: ["Sending…", "पाठवत आहे…"],
    thanks: ["Thank you. We have your enquiry.", "धन्यवाद. तुमची चौकशी मिळाली."],
    next: ["Our team will call you on", "आमची टीम या नंबरवर फोन करेल:"],
    another: ["Send another enquiry", "आणखी एक चौकशी पाठवा"],
    whatsapp: ["Ask on WhatsApp", "WhatsApp वर विचारा"],
    call: ["Call us", "फोन करा"],
    badPhone: ["Please enter a full phone number (10 to 15 digits).", "कृपया पूर्ण फोन नंबर भरा (१० ते १५ अंक)."],
};

const EMPTY = { service: "", name: "", phone: "", email: "", organisation: "", people: "", month: "", city: "", message: "", website: "" };
const inputClass = "w-full min-w-0 rounded-lg border border-white/15 bg-black px-4 py-3 text-base text-white outline-none transition-colors placeholder:text-neutral-500 hover:border-white/35 focus:border-amber-300 focus-visible:ring-2 focus-visible:ring-amber-300/40";

function Field({ label, note, children, wide }) {
    return (
        <label className={`block min-w-0 ${wide ? "sm:col-span-2" : ""}`}>
            <span className="mb-1.5 block text-sm text-neutral-300">{label}{note && <span className="text-neutral-500"> ({note})</span>}</span>
            {children}
        </label>
    );
}

/**
 * Enquiry form at the end of every Development page.
 * `service` = the service this page is about; without it the visitor picks one of `services`.
 * `chosen` = park attractions picked on the page: [{ id, name }].
 */
export default function EnquiryForm({ service, services = [], chosen = [], onRemoveChosen, onSent, lang = "en" }) {
    const t = (key) => TEXT[key][lang === "mr" ? 1 : 0];
    const [form, setForm] = useState(EMPTY);
    const [status, setStatus] = useState("idle"); // idle | sending | sent
    const [error, setError] = useState("");
    const [months] = useState(() => comingMonths());

    const about = service || services.find((s) => s.slug === form.service);
    const fields = FIELDS[about?.form_type] || FIELDS.general;
    const label = (key) => fields[key][lang === "mr" ? 1 : 0];
    const set = (event) => { setForm((f) => ({ ...f, [event.target.name]: event.target.value })); setError(""); };

    const send = async (event) => {
        event.preventDefault();
        const digits = form.phone.replace(/\D/g, "").length;
        if (digits < 10 || digits > 15) { setError(t("badPhone")); return; }
        setStatus("sending");
        setError("");
        const people = fields.people && form.people ? Number(form.people) : null;
        try {
            await saveAndEmail({
                save: () => postForm(apiUrl("/enquiries/service"), {
                    service: about?.slug || null, name: form.name, phone: form.phone, email: form.email || null,
                    organisation: form.organisation || null, people, month: form.month || null, city: form.city || null,
                    attractions: chosen.map((a) => a.id), message: form.message || null, website: form.website || null,
                }),
                email: {
                    subject: `Development enquiry: ${about?.name || "not sure yet"}`,
                    name: form.name, phone: form.phone, email: form.email, [fields.organisation[0]]: form.organisation,
                    ...(people ? { [fields.people[0]]: people } : {}), "Preferred month": form.month, [fields.city[0]]: form.city,
                    ...(chosen.length ? { Attractions: chosen.map((a) => a.name).join(", ") } : {}), message: form.message,
                },
                spam: Boolean(form.website),
            });
            setStatus("sent");
            onSent?.();
        } catch (err) {
            setStatus("idle");
            setError(err.message || "Network error. Please try again.");
        }
    };

    const whatsappText = `Hi Living The Adventure, I'm interested in ${about?.name || "your development services"}.${chosen.length ? ` Attractions: ${chosen.map((a) => a.name).join(", ")}.` : ""}`;

    return (
        <section id="enquiry" aria-labelledby="enquiry-title" className="scroll-mt-6 rounded-3xl bg-neutral-900 p-5 sm:p-10 lg:p-14">
            <div className="grid gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-16">
                <div>
                    <Heading id="enquiry-title" lang={lang}>{t("title")}</Heading>
                    <p className="mt-4 max-w-sm text-lg leading-relaxed text-neutral-300">{t("intro")}</p>
                    <p className="mt-8 text-sm text-neutral-400">{t("call")}</p>
                    <a href={`tel:${PHONE}`} className="mt-1 block whitespace-nowrap text-2xl font-semibold text-white underline-offset-4 hover:underline">{DISPLAY_PHONE}</a>
                    <a href={whatsappLink(whatsappText)} target="_blank" rel="noopener noreferrer" className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/25 px-5 py-3 text-sm font-semibold text-white transition-colors hover:border-white hover:bg-white hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300">
                        <FaWhatsapp className="text-lg" aria-hidden="true" />{t("whatsapp")}
                    </a>
                </div>

                {status === "sent" ? (
                    <div role="status" className="self-start rounded-2xl border border-white/15 p-6 sm:p-8">
                        <FaCheck className="text-2xl text-amber-300" aria-hidden="true" />
                        <p className="mt-4 text-xl font-semibold text-white">{t("thanks")}</p>
                        <p className="mt-2 text-base text-neutral-400">{t("next")} <span className="text-white">{form.phone}</span>{lang === "mr" ? "" : "."}</p>
                        <button type="button" onClick={() => { setForm(EMPTY); setStatus("idle"); }} className="mt-6 text-sm text-neutral-300 underline underline-offset-4 hover:text-white">{t("another")}</button>
                    </div>
                ) : (
                    <form onSubmit={send} className="grid gap-5 sm:grid-cols-2">
                        {/* Hidden from people; spam bots fill it in and get ignored. */}
                        <input type="text" name="website" value={form.website} onChange={set} tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, opacity: 0 }} />

                        {!service && services.length > 0 && (
                            <Field label={t("service")} wide>
                                <select name="service" value={form.service} onChange={set} className={inputClass}>
                                    <option value="">{t("unsure")}</option>
                                    {services.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
                                </select>
                            </Field>
                        )}

                        {chosen.length > 0 && (
                            <div className="sm:col-span-2">
                                <p className="mb-2 text-sm text-neutral-300">{t("chosen")}</p>
                                <ul className="flex flex-wrap gap-2">
                                    {chosen.map((a) => (
                                        <li key={a.id} className="inline-flex items-center rounded-full border border-amber-300/50 pl-4 text-sm text-white">
                                            {a.name}
                                            <button type="button" onClick={() => onRemoveChosen(a.id)} aria-label={`Remove ${a.name}`} className="flex h-10 w-10 items-center justify-center rounded-full text-neutral-400 hover:text-white"><FaTimes aria-hidden="true" /></button>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        <Field label={t("name")}><input name="name" value={form.name} onChange={set} required maxLength={120} autoComplete="name" className={inputClass} /></Field>
                        <Field label={t("phone")}><input name="phone" value={form.phone} onChange={set} required maxLength={30} type="tel" autoComplete="tel" className={inputClass} /></Field>
                        <Field label={label("organisation")} note={t("optional")}><input name="organisation" value={form.organisation} onChange={set} maxLength={160} autoComplete="organization" className={inputClass} /></Field>
                        {fields.people && <Field label={label("people")} note={t("optional")}><input name="people" value={form.people} onChange={set} type="number" inputMode="numeric" min={1} max={100000} className={inputClass} /></Field>}
                        <Field label={label("city")} note={t("optional")}><input name="city" value={form.city} onChange={set} maxLength={160} className={inputClass} /></Field>
                        <Field label={t("month")} note={t("optional")}>
                            <select name="month" value={form.month} onChange={set} className={inputClass}>
                                <option value="">{t("unsure")}</option>
                                {months.map((m) => <option key={m.value} value={m.value}>{lang === "mr" ? m.mr : m.value}</option>)}
                            </select>
                        </Field>
                        <Field label={t("email")} note={t("optional")} wide={Boolean(fields.people)}><input name="email" value={form.email} onChange={set} type="email" maxLength={200} autoComplete="email" className={inputClass} /></Field>
                        <Field label={t("message")} note={t("optional")} wide><textarea name="message" value={form.message} onChange={set} rows={4} maxLength={5000} className={`${inputClass} resize-y`} /></Field>

                        <div className="sm:col-span-2">
                            {error && <p role="alert" className="mb-4 rounded-lg border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</p>}
                            <button type="submit" disabled={status === "sending"} className="w-full rounded-full bg-amber-300 px-8 py-3.5 text-base font-bold text-black transition-colors hover:bg-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-60 sm:w-auto">
                                {status === "sending" ? t("sending") : t("send")}
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </section>
    );
}
