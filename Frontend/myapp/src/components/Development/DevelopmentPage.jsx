import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FaArrowRight, FaWhatsapp } from "react-icons/fa";
import NavBar from "../Nav/NavBar";
import MenuName from "../Nav/MenuName.jsx";
import Logo from "../Common/Logo/logo";
import Footer from "../Footer/Footer";
import EnquiryForm from "./EnquiryForm.jsx";
import { Heading, Pic, PhotoNote, PRIMARY, Rail, SECONDARY } from "./parts.jsx";
import { describePage, loadServices, peekServices, whatsappLink } from "./development.js";

const STEPS = [
    ["Tell us your idea", "A name and phone number are enough to start."],
    ["We call you", "We talk about your dates, your group or your land."],
    ["You get a plan and a price", "Nothing starts until you agree to it."],
    ["We make it happen", "Our team runs the day, or builds the park."],
];
const PAGE = { headline: "We run the camp. We build the park.", intro: "Adventure camps for schools, adventure parks for landowners and resorts, and outdoor days for teams.", cover_url: "" };

const cardLink = "group relative block h-full overflow-hidden rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-black";
const railCard = "w-[68vw] max-w-72 shrink-0 snap-start sm:w-64";

// Who a service is for: by its address where the form type is not exact enough.
const WHO_BY_SLUG = { "adventure-park-development": "For landowners", "adventure-setup-for-resorts": "For resorts, farms and campsites" };
const WHO = { school: "For schools", site: "For landowners and resorts", company: "For companies", general: "For schools, companies and groups" };

/** "Zip line, Archery, Rain dance and 15 more" */
const includes = (names) => (names.length > 4 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.join(", "));

/** Every service at a glance: how many there are, who each is for and what is in it. */
function AllServices({ services }) {
    const count = services.length;
    // Five cards fill two rows: two wide ones, then three.
    const wide = (i) => count === 2 || count === 4 || (count === 5 && i < 2);
    return (
        <section id="services" aria-labelledby="services-title" className="pt-8 sm:scroll-mt-24 sm:pt-20">
            <Heading id="services-title">{count > 1 ? `Our ${count} services` : "Our service"}</Heading>
            {count > 1 && <p className="mt-4 text-lg text-neutral-300">Choose the one you need.</p>}
            <ul className="mt-6 grid gap-3 sm:mt-10 sm:grid-cols-2 sm:gap-5 lg:grid-cols-6">
                {services.map((s, i) => (
                    <li key={s.slug} className={wide(i) ? "lg:col-span-3" : "lg:col-span-2"}>
                        <Link to={`/development/${s.slug}`} className="group flex h-full overflow-hidden sm:flex-col rounded-2xl bg-neutral-900 outline-none transition-colors hover:bg-neutral-800 focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-black">
                            {s.cover_url && <Pic src={s.cover_url} alt="" loading="lazy" className={`w-24 shrink-0 object-cover sm:aspect-[2/1] sm:w-full ${wide(i) ? "" : "lg:aspect-[16/10]"}`} />}
                            <span className="flex min-h-24 flex-1 items-center gap-3 p-4 sm:items-stretch sm:gap-4 sm:p-6">
                                <span className="font-bebas text-4xl leading-[0.85] text-amber-300 sm:text-5xl" aria-hidden="true">{i + 1}</span>
                                <span className="flex min-w-0 flex-1 flex-col">
                                    <span className="text-lg font-semibold leading-tight text-white sm:text-2xl">{s.name}</span>
                                    <span className="mt-1 text-sm font-medium text-amber-300 sm:mt-1.5 sm:text-base">{WHO_BY_SLUG[s.slug] || WHO[s.form_type] || WHO.general}</span>
                                    {s.inside.length > 0 && <span className="mt-3 hidden text-base leading-relaxed text-neutral-300 sm:block">{includes(s.inside)}</span>}
                                    <span className="mt-auto hidden items-center gap-2 pt-5 sm:inline-flex text-base font-semibold text-white">See details<FaArrowRight className="text-sm" aria-hidden="true" /></span>
                                </span>
                                <FaArrowRight className="shrink-0 text-sm text-neutral-400 sm:hidden" aria-hidden="true" />
                            </span>
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
}

/** A main service: one large photo that opens its page, then what is inside it. */
function Chapter({ service, attractions }) {
    const to = `/development/${service.slug}`;
    const rail = service.show_attractions ? attractions.filter((a) => a.photo_url) : service.photos;
    return (
        <section aria-label={service.name} className="mt-20 sm:mt-32">
            <Link to={to} className="group relative isolate flex min-h-[70svh] items-end overflow-hidden rounded-3xl bg-neutral-900 outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-4 focus-visible:ring-offset-black lg:min-h-[640px]">
                {service.cover_url && <Pic src={service.cover_url} alt="" loading="lazy" className="absolute inset-0 -z-20 h-full w-full object-cover" />}
                <span className="absolute inset-0 -z-10 bg-gradient-to-t from-black via-black/55 to-transparent lg:bg-gradient-to-tr lg:from-black/95 lg:via-black/45 lg:to-transparent" aria-hidden="true" />
                <span className="block p-6 sm:p-10 lg:max-w-2xl lg:p-14">
                    <Heading className="text-white">{service.name}</Heading>
                    {service.tagline && <span className="mt-4 block max-w-lg text-lg leading-relaxed text-neutral-100 sm:text-xl">{service.tagline}</span>}
                    <span className="mt-8 inline-flex min-h-12 items-center gap-3 rounded-full bg-amber-300 px-7 text-base font-bold text-black transition-colors group-hover:bg-amber-200">
                        {service.show_attractions ? "See what we build" : "See the camp"}<FaArrowRight aria-hidden="true" />
                    </span>
                </span>
            </Link>
            {rail.length > 2 && (
                <div className="mt-8">
                    <Rail label={service.show_attractions ? `${attractions.length} attractions to choose from` : `${service.inside.length} activities`}>
                        {rail.map((item, i) => (
                            <li key={i} className={railCard}>
                                <Link to={to} className={`${cardLink} aspect-[3/4] bg-neutral-900`}>
                                    <Pic src={item.photo_url} alt="" loading="lazy" className="h-full w-full object-cover transition-opacity duration-200 group-hover:opacity-80" />
                                    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-4 pt-16 text-lg font-semibold leading-tight text-white">{item.name}</span>
                                </Link>
                            </li>
                        ))}
                    </Rail>
                </div>
            )}
        </section>
    );
}

export default function DevelopmentPage() {
    const [data, setData] = useState(() => peekServices() || null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let active = true;
        window.scrollTo({ top: 0, left: 0, behavior: "instant" });
        loadServices().then((d) => { if (active) setData(d); }).catch(() => { if (active) setFailed(true); });
        const restore = describePage("Adventure camps, parks and training | Living The Adventure",
            "School summer camps, adventure park design and build, corporate team building and training workshops. Send an enquiry to Living The Adventure, Pune.");
        return () => { active = false; restore(); };
    }, []);

    const services = data?.services || [];
    const attractions = data?.attractions || [];
    const main = services.filter((s) => s.featured);
    const page = data?.page?.headline ? data.page : PAGE;

    return (
        <div className="min-h-screen bg-black text-white">
            <a href="/" aria-label="Home" className="absolute left-3 top-3 z-40 flex h-12 w-12 items-center justify-center sm:hidden"><Logo /></a>
            <div className="sticky top-0 z-50"><NavBar /></div>
            <MenuName type="development" />

            <main>
                <header className="relative isolate flex min-h-[86svh] items-end overflow-hidden sm:min-h-[88svh] sm:items-center">
                    {page.cover_url && <Pic src={page.cover_url} alt="" fetchPriority="high" className="absolute inset-0 -z-20 h-full w-full object-cover object-[52%_50%] sm:object-[62%_50%]" />}
                    <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black via-black/60 to-black/10 sm:bg-gradient-to-r sm:from-black sm:via-black/65 sm:to-transparent" aria-hidden="true" />
                    <div className="absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t from-black to-transparent" aria-hidden="true" />
                    <div className="w-full px-4 pb-16 pt-40 sm:py-24 sm:pl-24 sm:pr-8">
                        <div className="mx-auto max-w-6xl">
                            <h1 className="max-w-[11ch] font-bebas text-[4.25rem] uppercase leading-[0.9] tracking-[0.01em]! sm:text-8xl lg:text-[8.5rem]">{page.headline.split(/(?<=[.?])\s+/).map((line) => <span key={line} className="block text-balance">{line}</span>)}</h1>
                            {page.intro && <p className="mt-6 max-w-md text-lg leading-relaxed text-neutral-100">{page.intro}</p>}
                            <div className="mt-8 flex flex-wrap gap-3">
                                {(!data && !failed) || services.length > 0 ? <a href="#services" className={PRIMARY}>See our {services.length > 1 ? `${services.length} ` : ""}services</a> : null}
                                <a href="#enquiry" className={SECONDARY}>Send enquiry</a>
                                <a href={whatsappLink("Hi Living The Adventure, I'd like to know about your camps and adventure parks.")} target="_blank" rel="noopener noreferrer" className={`${SECONDARY} max-sm:hidden`}><FaWhatsapp aria-hidden="true" />WhatsApp us</a>
                            </div>
                        </div>
                    </div>
                </header>

                <div className="px-4 pb-16 sm:pl-24 sm:pr-8">
                    <div className="mx-auto max-w-6xl">
                        {!data && !failed && <div className="mt-20 h-[60svh] animate-pulse rounded-3xl bg-white/[0.06] motion-reduce:animate-none" aria-hidden="true" />}

                        {services.length > 0 && <AllServices services={services} />}

                        {main.map((s) => <Chapter key={s.slug} service={s} attractions={attractions} />)}

                        <section aria-labelledby="how-title" className="mt-24 sm:mt-36">
                            <Heading id="how-title">From first call to first jump</Heading>
                            <ol className="mt-10 grid gap-x-8 gap-y-9 sm:grid-cols-2 lg:grid-cols-4">
                                {STEPS.map(([title, text], i) => (
                                    <li key={title}>
                                        <span className="font-bebas text-6xl leading-none text-amber-300" aria-hidden="true">{i + 1}</span>
                                        <p className="mt-3 text-xl font-semibold leading-snug text-white">{title}</p>
                                        <p className="mt-2 text-base leading-relaxed text-neutral-400">{text}</p>
                                    </li>
                                ))}
                            </ol>
                        </section>

                        <div className="mt-24 sm:mt-36"><EnquiryForm services={services} /></div>
                        <PhotoNote urls={[page.cover_url, ...services.map((s) => s.cover_url), ...services.flatMap((s) => s.photos.map((p) => p.photo_url)), ...attractions.map((a) => a.photo_url)]} />
                    </div>
                </div>
            </main>
            <Footer />
        </div>
    );
}
