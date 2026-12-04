import { useEffect } from 'react';
import NavBar from '../Nav/NavBar';
import Hero from '../Hero/Hero';
import Footer from '../Footer/Footer';
import Logo from '../Common/Logo/logo';
import AuthButton from '../../Authentication/authButton';
import { useAuth } from '../../context/AuthContext';
import fetchEvents from '../Common/Event/FetchEvent';
import { fetchScheduleSummary } from '../Common/EventCard/eventCardData.js';

function Home({ heroType }) {
    const { user } = useAuth();

    // Ask for the event list and the dates/prices now, together with the banner,
    // instead of waiting for the banner first. The parts below reuse these answers.
    useEffect(() => {
        fetchEvents(heroType).catch(() => {});
        fetchScheduleSummary().catch(() => {});
    }, [heroType]);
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
            {/* Hero */}
            <div className="relative z-20">
                <Hero heroType={heroType} />
            </div>

            {/* Divider + Footer */}
            <div className="relative z-30 w-full">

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
