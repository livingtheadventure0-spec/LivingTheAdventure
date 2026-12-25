import { useLocation, useNavigate } from 'react-router-dom';
import { FaArrowLeft } from 'react-icons/fa';

// Menu pages are the starting points, so they don't need a back button.
const MENU_PAGES = ['/', '/treks', '/trips', '/adventure-activity', '/peak-expedition', '/development'];

// These have no side menu, so the button sits at the edge with the logo after it.
const NO_SIDE_MENU = ['/auth', '/signup'];

function BackButton() {
    const location = useLocation();
    const navigate = useNavigate();

    // Tabs added in the admin (/explore/camping) are menu pages too.
    if (MENU_PAGES.includes(location.pathname) || /^\/explore\/[^/]+\/?$/.test(location.pathname)) return null;

    // Opened straight from a link (no earlier page on our site): go to the home page instead.
    const goBack = () => (location.key === 'default' ? navigate('/') : navigate(-1));

    return (
        <button
            type="button"
            onClick={goBack}
            aria-label="Go back"
            title="Back"
            className={`fixed left-3 top-[calc(env(safe-area-inset-top)+0.75rem)] z-40 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/60 text-white shadow-lg shadow-black/40 backdrop-blur-md transition hover:bg-black/80 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:top-4 ${NO_SIDE_MENU.includes(location.pathname) ? 'sm:left-6' : 'sm:left-[84px]'}`}
        >
            <FaArrowLeft className="h-4 w-4" aria-hidden="true" />
        </button>
    );
}

export default BackButton;
