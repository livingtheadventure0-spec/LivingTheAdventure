import { useEffect } from 'react';
import NavBar from '../Nav/NavBar';
import MenuName from '../Nav/MenuName.jsx';
import Hero from '../Hero/Hero';
import Footer from '../Footer/Footer';
import PageIntro from '../../seo/PageIntro.jsx';
import Logo from '../Common/Logo/logo';
import AuthButton from '../../Authentication/authButton';
import { useAuth } from '../../context/AuthContext';
import fetchEvents from '../Common/Event/FetchEvent';
import fetchHero from '../Hero/FetchHero';
import { loadTabs } from '../../tabs/tabs.js';
import { fetchScheduleSummary } from '../Common/EventCard/eventCardData.js';

// Pages in the menu (their banner type).
const MENU_PAGES = ['home', 'trip', 'trek', 'adventure', 'peek'];

/** `tab`: set on the page of a tab added in the admin (see tabs/TabPage.jsx). */
function Home({ heroType, tab }) {
    const { user } = useAuth();

    // Ask for the event list and the dates/prices now, together with the banner,
    // instead of waiting for the banner first. The parts below reuse these answers.
    useEffect(() => {
        fetchEvents(heroType).catch(() => {});
        fetchScheduleSummary().catch(() => {});
        loadTabs().catch(() => {});
        // A new menu page starts at the top, like a fresh page.
        window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }, [heroType]);

    // Once this page has loaded, quietly get the other menu pages ready
    // (small lists only, no photos) so tapping the menu opens them at once.
    useEffect(() => {
        const prepare = () => {
            for (const type of MENU_PAGES) {
                fetchHero(type).catch(() => {});
                fetchEvents(type).catch(() => {});
            }
            import("../EventDetails/EventDetail.jsx").catch(() => {});
        };
        const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1500));
        const cancel = window.cancelIdleCallback || clearTimeout;
        const id = idle(prepare, { timeout: 3000 });
        return () => cancel(id);
    }, []);
    return (
        <main className="relative flex flex-col min-h-screen bg-black">

            {/* Phone logo: scrolls away with the page */}
            <a href="/" aria-label="Home" className="absolute left-3 top-3 z-40 flex h-12 w-12 items-center justify-center sm:hidden">
                <Logo />
            </a>

            {/* Navbar */}
            <div className="sticky top-0 z-50">
                <NavBar />
            </div>
            {user ? null : <div className='z-40'>
                <AuthButton />
            </div>}
            {heroType !== 'home' && <MenuName type={heroType} tab={tab} />}
            {/* Hero */}
            <div className="relative z-20">
                <Hero heroType={heroType} tab={tab} />
            </div>

            {/* Divider + Footer */}
            <div className="relative z-30 w-full">

                <PageIntro page={tab && { heading: tab.heading || tab.name, text: tab.description ? [tab.description] : [] }} />

                {/* Center Divider */}
                <div className="flex justify-center my-6">
                    <div className="w-40 sm:w-48 md:w-52 h-px bg-white/40 rounded-full" />
                </div>

                <Footer />
            </div>

        </main>
    );
}

export default Home;
