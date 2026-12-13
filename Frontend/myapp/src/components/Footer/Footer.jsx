import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
    FaInstagram,
    FaWhatsapp,
    FaYoutube,
    FaPhone,
    FaLocationDot,
    FaEnvelope,
    FaArrowUpRightFromSquare,
    FaArrowUp,
    FaDownload,
} from "react-icons/fa6";
import { loadServices, peekServices } from "../Development/development.js";
import { isInstalled, openInstallDialog } from "../../utils/installApp.js";

const PHONE_NUMBER = "+919307785807";
const DISPLAY_PHONE = "+91 93077 85807";
const WHATSAPP_URL = "https://wa.me/919307785807";
const EMAIL = "info@livingtheadventure.in";
const INSTAGRAM_URL = "https://www.instagram.com/living__the__adventure/";
const INSTAGRAM_HANDLE = "@living__the__adventure";
const YOUTUBE_URL = "https://www.youtube.com/@livingtheadventureofficial";

const ADDRESS =
    "Benkar Nagar, Dhayari, Pune, Khadewadi, Maharashtra 411041, India";

// The office's own Google Maps listing ("LIVING THE ADVENTURE", Dhayari, Pune).
const MAPS_URL = "https://maps.app.goo.gl/uYPaxFnfbht46rFX9";

const footerSections = [
    {
        title: "Company",
        links: [
            { label: "About Us", to: "/about" },
            { label: "Contact Us", to: "/contact-us" },
        ],
    },
    {
        title: "Legal",
        links: [
            { label: "Privacy Policy", to: "/privacy-policy" },
            { label: "Terms & Conditions", to: "/terms-conditions" },
            { label: "Refund Policy", to: "/refund-policy" },
        ],
    },
    {
        title: "Explore",
        links: [
            { label: "Upcoming dates", to: "/events" },
            { label: "Help Center", to: "/help" },
            { label: "Share Feedback", to: "/contact-us" },
        ],
    },
];

const socialLinkClass =
    "flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/15 text-gray-300 transition-colors hover:border-white hover:bg-white hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60";

/** What we do besides trips, with a link to every service the team has published. */
function DevelopmentLinks() {
    const [services, setServices] = useState(() => peekServices()?.services || []);

    useEffect(() => {
        let active = true;
        loadServices().then((data) => { if (active) setServices(data.services || []); }).catch(() => { /* the main link still works */ });
        return () => { active = false; };
    }, []);

    const link = "inline-block py-1 text-sm leading-5 underline-offset-4 transition-colors hover:text-white hover:underline";
    return (
        <section aria-labelledby="footer-development" className="mt-8 border-t border-white/10 pt-6 sm:mt-9 sm:pt-7">
            <h3 id="footer-development" className="text-xs font-semibold uppercase tracking-[0.14em] text-white sm:text-sm">Development</h3>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-300">
                We also design and build adventure parks, and run school camps, team days and training workshops.
            </p>
            <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1">
                {services.map((s) => <li key={s.slug}><Link to={`/development/${s.slug}`} className={`${link} text-gray-400`}>{s.name}</Link></li>)}
                <li><Link to="/development" className={`${link} font-semibold text-white`}>See all services</Link></li>
            </ul>
        </section>
    );
}

const Footer = () => {
    return (
        <footer className="relative z-0 w-full min-w-0 border-t border-white/10 bg-black text-gray-400 pb-36 sm:pb-0 sm:pl-16">
            <div className="mx-auto w-[calc(100%-2rem)] max-w-7xl py-7 sm:py-9 lg:py-10">
                {/* TOP ROW: Brand + Company + Legal + Explore */}
                <div className="grid grid-cols-2 gap-x-5 gap-y-7 sm:grid-cols-3 sm:gap-x-8 lg:grid-cols-12 lg:gap-x-10">
                    {/* Brand */}
                    <section className="col-span-2 min-w-0 sm:col-span-3 lg:col-span-5">
                        <Link
                            to="/"
                            aria-label="Living The Adventure home"
                            className="inline-block text-lg font-bold leading-tight tracking-wide text-white sm:text-xl lg:text-2xl"
                        >
                            Living The Adventure
                        </Link>

                        <p className="mt-2 max-w-md text-xs leading-5 text-gray-400 sm:text-sm sm:leading-6">
                            Discover new places, create unforgettable memories,
                            and make every adventure count.
                        </p>

                        <div className="mt-4 flex items-center gap-2.5">
                            <a
                                href={INSTAGRAM_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label="Follow Living The Adventure on Instagram"
                                className={socialLinkClass}
                            >
                                <FaInstagram aria-hidden="true" className="text-base" />
                            </a>

                            <a
                                href={YOUTUBE_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label="Watch Living The Adventure on YouTube"
                                className={socialLinkClass}
                            >
                                <FaYoutube aria-hidden="true" className="text-base" />
                            </a>

                            <a
                                href={WHATSAPP_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label="Chat with us on WhatsApp"
                                className={socialLinkClass}
                            >
                                <FaWhatsapp aria-hidden="true" className="text-base" />
                            </a>

                            <a
                                href={INSTAGRAM_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="ml-1 min-w-0 truncate text-xs text-gray-400 underline-offset-4 transition-colors hover:text-white hover:underline sm:text-sm"
                            >
                                {INSTAGRAM_HANDLE}
                            </a>
                        </div>

                        {!isInstalled() && (
                            <button
                                type="button"
                                onClick={openInstallDialog}
                                className="mt-4 hidden items-center gap-2 rounded-full border border-white/15 px-4 py-2 text-xs font-medium text-white transition-colors hover:border-white hover:bg-white hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 sm:inline-flex sm:text-sm"
                            >
                                <FaDownload aria-hidden="true" />
                                Get the app
                            </button>
                        )}
                    </section>

                    {/* Company, Legal and Explore */}
                    {footerSections.map((section) => (
                        <section
                            key={section.title}
                            className="min-w-0 lg:col-span-2"
                        >
                            <h3 className="mb-3 text-[10px] font-semibold uppercase tracking-[0.13em] text-white sm:text-xs">
                                {section.title}
                            </h3>

                            <ul className="space-y-2.5">
                                {section.links.map((item) => (
                                    <li key={item.label}>
                                        <Link
                                            to={item.to}
                                            className="inline-block max-w-full break-words text-xs leading-5 text-gray-400 underline-offset-4 transition-colors hover:text-white hover:underline sm:text-sm"
                                        >
                                            {item.label}
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ))}
                </div>

                <DevelopmentLinks />

                {/* BOTTOM ROW: Contact and bookings */}
                <section className="mt-8 border-t border-white/10 pt-6 sm:mt-9 sm:pt-7">
                    <div className="mb-4">
                        <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-white sm:text-sm">
                            Contact & Bookings
                        </h3>

                        <p className="mt-2 max-w-lg text-xs leading-5 text-gray-400 sm:text-sm sm:leading-6">
                            Need help or planning your next adventure? Contact
                            us directly for bookings and assistance.
                        </p>
                    </div>

                    {/* Contact cards: 2 x 2 on tablet and desktop */}
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:gap-4">
                        {/* Phone */}
                        <a
                            href={`tel:${PHONE_NUMBER}`}
                            className="group flex min-w-0 items-center gap-3.5 rounded-xl border border-white/10 bg-white/[0.02] p-4 transition-colors hover:border-white/30 hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                        >
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white transition-colors group-hover:bg-white group-hover:text-black">
                                <FaPhone aria-hidden="true" className="text-sm rotate-45" />
                            </span>

                            <span className="min-w-0">
                                <span className="block text-[11px] uppercase tracking-wider text-gray-500">
                                    Call us directly
                                </span>
                                <span className="mt-0.5 block break-words text-base font-semibold text-white">
                                    {DISPLAY_PHONE}
                                </span>
                            </span>
                        </a>

                        {/* WhatsApp */}
                        <a
                            href={WHATSAPP_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Message Living The Adventure on WhatsApp"
                            className="group flex min-w-0 items-center gap-3.5 rounded-xl border border-white/10 bg-white/[0.02] p-4 transition-colors hover:border-white/30 hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                        >
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white transition-colors group-hover:bg-white group-hover:text-black">
                                <FaWhatsapp aria-hidden="true" className="text-lg" />
                            </span>

                            <span className="min-w-0">
                                <span className="block text-[11px] uppercase tracking-wider text-gray-500">
                                    WhatsApp us
                                </span>
                                <span className="mt-0.5 block text-base font-semibold text-white">
                                    Chat for bookings
                                </span>
                            </span>
                        </a>

                        {/* Email */}
                        <a
                            href={`mailto:${EMAIL}`}
                            className="group flex min-w-0 items-center gap-3.5 rounded-xl border border-white/10 bg-white/[0.02] p-4 transition-colors hover:border-white/30 hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                        >
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white transition-colors group-hover:bg-white group-hover:text-black">
                                <FaEnvelope aria-hidden="true" className="text-sm" />
                            </span>

                            <span className="min-w-0">
                                <span className="block text-[11px] uppercase tracking-wider text-gray-500">
                                    Email us
                                </span>
                                <span className="mt-0.5 block break-words text-base font-semibold text-white">
                                    {EMAIL}
                                </span>
                            </span>
                        </a>

                        {/* Location */}
                        <a
                            href={MAPS_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group flex min-w-0 items-center gap-3.5 rounded-xl border border-white/10 bg-white/[0.02] p-4 transition-colors hover:border-white/30 hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                        >
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white transition-colors group-hover:bg-white group-hover:text-black">
                                <FaLocationDot aria-hidden="true" className="text-sm" />
                            </span>

                            <span className="min-w-0">
                                <span className="block text-[11px] uppercase tracking-wider text-gray-500">
                                    Our location
                                </span>

                                <span className="mt-0.5 block break-words text-sm leading-6 text-gray-200">
                                    {ADDRESS}
                                </span>

                                <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-white underline-offset-2 group-hover:underline">
                                    Get directions
                                    <FaArrowUpRightFromSquare aria-hidden="true" className="text-[9px]" />
                                </span>
                            </span>
                        </a>
                    </div>
                </section>

                {/* Copyright */}
                <div className="mt-7 flex flex-col items-center gap-3 border-t border-white/10 pt-4 text-center sm:mt-8 sm:flex-row sm:justify-between sm:text-left">
                    <p className="text-[10px] leading-5 text-gray-500 sm:text-xs">
                        © {new Date().getFullYear()} Living The Adventure.
                        All Rights Reserved.
                    </p>

                    <Link
                        to="/contact-us"
                        className="text-[10px] font-medium text-gray-400 transition-colors hover:text-white sm:ml-auto sm:mr-4 sm:text-xs"
                    >
                        We're here to help.
                    </Link>

                    <button
                        type="button"
                        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
                        className="group inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 text-xs font-medium text-gray-300 transition-colors hover:border-white hover:bg-white hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 sm:order-last"
                    >
                        Back to top
                        <FaArrowUp aria-hidden="true" className="text-[10px] transition-transform group-hover:-translate-y-0.5" />
                    </button>
                </div>
            </div>
        </footer>
    );
};

export default Footer;
