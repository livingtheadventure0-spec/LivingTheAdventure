"""Titles, descriptions and the short visible text of the website's main pages.

KEEP THE SAME as Frontend/myapp/src/seo/pages.js: visitors read that copy on the
page, and Google is given this one. Python, not JSON, so Vercel always bundles it.
"""

from seo.help import HELP_QUESTIONS

HOME_TITLE = "Treks, Rappelling & Adventure Trips near Pune | Living The Adventure"

# page name -> address, title, description, heading, text, which events it lists
PAGES = {
    "home": {
        "path": "/",
        "title": HOME_TITLE,
        "description": "Book fort treks, waterfall rappelling, rock climbing, valley crossing and group tours with Living The Adventure, Pune. See upcoming dates and prices and book online.",
        "heading": "Treks, rappelling and adventure trips near Pune",
        "text": [
            "Living The Adventure is a Pune-based team running fort treks, waterfall and cliff rappelling, rock climbing, valley crossing, Himalayan expeditions and group tours.",
            "Choose a one-day trek in the Sahyadri, a climb such as Vajir Pinnacle or Lingana, or a longer tour. Every trip page shows the plan, what is included, and the open dates with their price and pickup points.",
        ],
        "types": ("trek", "adventure", "trip", "peak"),
    },
    "treks": {
        "path": "/treks",
        "title": "Treks near Pune & Mumbai: Sahyadri Fort Treks | Living The Adventure",
        "description": "One-day and weekend Sahyadri treks near Pune and Mumbai: Rajgad, Harishchandragad, Kalsubai, Harihar, Kalavantin, Devkund and more. See dates and book online.",
        "heading": "Sahyadri treks near Pune and Mumbai",
        "text": [
            "Most of these are one-day treks to forts, peaks and waterfalls in the Sahyadri, such as Rajgad, Harishchandragad, Kalsubai, Harihar and Devkund.",
            "Open a trek to see its difficulty, plan, what to carry and the open dates. If there is no date yet, tell us you are interested and we will let you know.",
        ],
        "types": ("trek",),
    },
    "trips": {
        "path": "/trips",
        "title": "Group Tours in India & Abroad | Living The Adventure",
        "description": "Group tours with Living The Adventure: Hampi, Badami, Pattadakal and Aihole, Dubai and Abu Dhabi, Bali, Cambodia, Singapore, Malaysia and Thailand.",
        "heading": "Group tours in India and abroad",
        "text": [
            "Travel with a group to places such as Hampi and Badami in Karnataka, Dubai, Bali, Cambodia, Singapore, Malaysia and Thailand.",
            "Each tour page has the day-by-day plan and what the price includes.",
        ],
        "types": ("trip",),
    },
    "adventure-activity": {
        "path": "/adventure-activity",
        "title": "Rappelling, Climbing & Adventure Activities near Pune | Living The Adventure",
        "description": "Adventure activities near Pune and Mumbai: Kokankada rappelling, Vajir Pinnacle climbing, Lingana valley crossing, waterfall rappelling and more. Book online.",
        "heading": "Rappelling, climbing and adventure activities near Pune",
        "text": [
            "Rappel down Kokankada or a monsoon waterfall, climb pinnacles such as Vajir and Kalakrai, or cross a valley on ropes at Lingana.",
            "Each page shows how hard the activity is, the minimum age, the equipment included and the open dates.",
        ],
        "types": ("adventure",),
    },
    "peak-expedition": {
        "path": "/peak-expedition",
        "title": "Himalayan Peak Expeditions | Living The Adventure",
        "description": "Guided Himalayan peak expeditions with Living The Adventure, such as Black Peak (Kalanag), 6,387 m, in the Garhwal Himalaya. See the day-by-day plan and dates.",
        "heading": "Himalayan peak expeditions",
        "text": [
            "Guided climbs of high Himalayan peaks for fit trekkers with experience at altitude. Each page has the day-by-day plan, the fitness needed and what is included.",
        ],
        "types": ("peak",),
    },
    "events": {
        "path": "/events",
        "title": "Upcoming Treks & Adventure Trips: Dates & Prices | Living The Adventure",
        "description": "All upcoming dates for treks, rappelling, climbing and tours from Pune and Mumbai, with prices, pickup cities and seats left. Pick a date and book online.",
        "heading": "Upcoming dates",
        "text": ["Every open date for our treks, adventure activities and tours, soonest first."],
        "types": ("trek", "adventure", "trip", "peak"),
        "dates_only": True,
    },
    "about": {
        "path": "/about",
        "title": "About Us | Living The Adventure, Pune",
        "description": "Who we are: Living The Adventure is a Pune-based team for treks, rappelling, climbing, expeditions, group tours and adventure camps.",
        "heading": "About Living The Adventure",
        "text": ["Living The Adventure is a Pune-based team for treks, trips, peak expeditions, adventure activities, school camps and adventure parks."],
        "types": (),
    },
    "contact-us": {
        "path": "/contact-us",
        "title": "Contact Us | Living The Adventure, Pune",
        "description": "Call, WhatsApp or email Living The Adventure in Dhayari, Pune, about treks, rappelling, group bookings, school camps and adventure parks.",
        "heading": "Contact Living The Adventure",
        "text": ["Call or WhatsApp +91 93077 85807, or email info@livingtheadventure.in. Our office is in Dhayari, Pune, Maharashtra 411041."],
        "types": (),
    },
    "help": {
        "path": "/help",
        "title": "Help: Booking, Payment & What to Carry | Living The Adventure",
        "description": "Answers about booking a trek or trip, payment, cancellation, refunds and what to bring with Living The Adventure.",
        "heading": "Help centre",
        "text": ["Answers about booking, payment, cancellation, refunds and what to bring on a trip."],
        "types": (),
        "questions": HELP_QUESTIONS,
    },
}

# "View all" lists show the same trips as these main pages.
MAIN_PAGE_FOR_TYPE = {"trek": "treks", "trip": "trips", "adventure": "adventure-activity", "peak": "peak-expedition"}
TYPE_LABELS = {"trek": "Treks", "trip": "Group tours", "adventure": "Adventure activities", "peak": "Peak expeditions"}
