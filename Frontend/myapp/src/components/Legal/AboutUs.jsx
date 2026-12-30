import PolicyLayout from "../Legal/PolicyLayout";

const sections = [
    {
        id: "overview",
        heading: "Overview",
        content: (
            <>
                <p>
                    Living The Adventure is an adventure travel company from Pune. We plan and run treks,
                    tours, peak expeditions and adventure activities in the Sahyadri, across India and abroad.
                </p>
                <p>
                    We believe that the mountains teach patience, rivers teach resilience, and every trail
                    has a story. Our mission is to make those stories accessible to everyone.
                </p>
            </>
        ),
    },
    {
        id: "mission",
        heading: "Our Mission",
        content: (
            <>
                <p>
                    Our mission is simple: make responsible, safe, and unforgettable adventure experiences
                    accessible to every person who has ever looked at a mountain and thought "I want to be
                    up there."
                </p>
                <p>
                    We do this with experienced trip leaders, clear safety rules, and prices that show what is
                    included and what is not before you book.
                </p>
            </>
        ),
    },
    {
        id: "what-we-offer",
        heading: "What We Offer",
        content: (
            <ul className="list-disc pl-5 space-y-2">
                <li><span className="text-gray-200 font-medium">Treks</span> — Day hikes to multi-day Himalayan expeditions</li>
                <li><span className="text-gray-200 font-medium">Tours</span> — Guided group and private tours</li>
                <li><span className="text-gray-200 font-medium">Adventure Activities</span> — Paragliding, river rafting, rock climbing, and more</li>
                <li><span className="text-gray-200 font-medium">Peak Expeditions</span> — Technical climbs and summit challenges</li>
                <li><span className="text-gray-200 font-medium">Development</span> — School summer camps, adventure parks, team building and training workshops</li>
            </ul>
        ),
    },
    {
        id: "safety",
        heading: "Safety & Standards",
        content: (
            <>
                <p>
                    Your safety comes first on every trip. Our leaders guide the group, check the equipment and
                    explain each activity before it starts. Each trip page tells you the fitness, age and
                    difficulty, so you can pick a trip that suits you.
                </p>
                <p>
                    If the weather or the route is not safe, we change or cancel the plan. After each trip we ask
                    for feedback and use it to improve the next one.
                </p>
            </>
        ),
    },
    {
        id: "contact",
        heading: "Get in Touch",
        content: (
            <>
                <p>Have a question about a trip, or want to plan one for your group?</p>
                <ul className="list-none space-y-1 mt-2">
                    <li>📧 <a href="mailto:info@livingtheadventure.in" className="text-gray-300 hover:text-white underline">info@livingtheadventure.in</a></li>
                    <li>🌐 <a href="/" className="text-gray-300 hover:text-white underline">www.livingtheadventure.in</a></li>
                </ul>
            </>
        ),
    },
];

export default function AboutUs() {
    return (
        <PolicyLayout
            title="About Us"
            subtitle="Who we are and what drives us"
            sections={sections}
        />
    );
}
