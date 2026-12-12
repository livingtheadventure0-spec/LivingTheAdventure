"""The Development page's first content, added once: services, park attractions and photos.

Text comes from the owner's camp PDF and park PowerPoint. The photos are files of the
website (Frontend/myapp/public/service-photos); the owner can replace them in admin.
A marker in site_settings remembers that this was done, so later edits are kept and
deleted services stay deleted.
"""
from __future__ import annotations

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from part_payment.model import SiteSetting
from services.api import MAIN_PAGE, SITE
from services.model import Attraction, Service

MARKER = "development_services_added"


def _photo(name):
    return f"{SITE}/service-photos/{name}" if name else None


def _item(name, text, name_mr="", text_mr="", photo=None, session=None):
    return {"name": name, "name_mr": name_mr, "text": text, "text_mr": text_mr, "photo_url": _photo(photo), "session": session}


def _facts(*pairs):
    return [{"label": label, "value": value} for label, value in pairs]


# The PDF's 18 activities, grouped by what children gain. The number is the PDF's session.
CAMP_ACTIVITIES = [
    {"title": "Climb and cross", "title_mr": "चढा आणि पार करा",
     "text": "Ropes, heights and balance. Children find out they can do more than they thought.",
     "text_mr": "दोर, उंची आणि तोल. मुलांना स्वतःच्या क्षमतेची ओळख होते.", "items": [
        _item("Rope climbing", "Climbing up or across a rope with hands and feet. Builds strength, balance and confidence.",
              "दोरीवर चढणे", "हात आणि पाय वापरून दोरीवर चढणे. ताकद, संतुलन, समन्वय आणि आत्मविश्वास वाढतो.", "camp-rope-climbing.webp", 1),
        _item("Rope balancing", "Walking on a rope to improve balance and focus.",
              "दोरीवर तोल सांभाळणे", "दोरीवर चालताना तोल, लक्ष आणि आत्मविश्वास सुधारतो.", "camp-rope-balancing.webp", 2),
        _item("Valley crossing", "Crossing from one side to the other on ropes. Teaches courage and teamwork.",
              "व्हॅली क्रॉसिंग", "दोरीच्या साहाय्याने एका बाजूकडून दुसऱ्या बाजूला जाणे. धैर्य आणि सांघिक भावना वाढते.", "camp-valley-crossing.webp", 2),
        _item("Zip line", "Travelling along a fixed cable in a harness, with supervision.",
              "झिप लाइन", "देखरेखीखाली हार्नेस घालून केबलवरून एका ठिकाणाहून दुसऱ्या ठिकाणी जाणे.", "camp-zipline.webp", 3),
        _item("Artificial rappelling", "Coming down a man-made wall or tower with rope, harness, helmet and belay.",
              "कृत्रिम रॅपलिंग", "दोर, हार्नेस, हेल्मेट आणि बेलेच्या मदतीने मानवनिर्मित भिंतीवरून खाली उतरणे.", "camp-rappelling.webp", 4),
        _item("Optical race with rope", "A race through markers, patterns and obstacles made with ropes.",
              "दोरीची ऑप्टिकल शर्यत", "दोऱ्यांनी तयार केलेल्या खुणा, नमुने आणि अडथळ्यांमधून पार करायची शर्यत.", "camp-rope-race.webp", 3),
    ]},
    {"title": "Stay safe and help others", "title_mr": "सुरक्षित राहा, मदत करा",
     "text": "Skills children keep for life: what to do in a fire, an injury or when they see a snake.",
     "text_mr": "आयुष्यभर उपयोगी पडणारी कौशल्ये: आग, दुखापत किंवा साप दिसल्यास काय करावे.", "items": [
        _item("Fireman training", "Fire safety, what to do in an emergency, and what firefighters do.",
              "अग्निशमन प्रशिक्षण", "अग्निसुरक्षा, आपत्कालीन परिस्थितीची जाणीव आणि अग्निशमन दलाची भूमिका मुले शिकतात.", "camp-fireman.webp", 1),
        _item("Snake information", "What snakes look like, where they live, what they eat, and how to stay safe if you see one.",
              "सापांची माहिती", "साप कसे दिसतात, कुठे राहतात, काय खातात आणि साप दिसल्यास सुरक्षित कसे राहायचे.", "camp-snake.webp", 2),
        _item("Mountaineering knots", "The knots climbers use to keep a rope strong and secure.",
              "गिर्यारोहणातील गाठी", "दोर मजबूत आणि सुरक्षित ठेवण्यासाठी गिर्यारोहक वापरतात त्या गाठी.", "camp-knots.webp", 2),
        _item("Basic first aid", "How to recognise an emergency and give simple, safe care until help arrives.",
              "प्राथमिक प्रथमोपचार", "आपत्कालीन परिस्थिती ओळखणे आणि मदत येईपर्यंत सुरक्षित, मूलभूत काळजी घेणे.", "camp-first-aid.webp", 1),
    ]},
    {"title": "Strength and tradition", "title_mr": "शक्ती आणि परंपरा",
     "text": "Traditional martial arts, taught for discipline and respect.",
     "text_mr": "पारंपरिक युद्धकला, शिस्त आणि आदरासाठी.", "items": [
        _item("Lathikathi", "The basics of a traditional stick art. Teaches discipline, coordination and respect.",
              "लाठीकाठी", "पारंपरिक लाठीकाठीची मूलभूत तंत्रे. शिस्त, समन्वय आणि आदर शिकवते.", "camp-lathikathi.webp", 4),
        _item("Talwarbaji", "Movements and footwork from a historic martial tradition, taught with self-control, not combat.",
              "तलवारबाजी", "ऐतिहासिक युद्धकलेतील हालचाली आणि पदलालित्य. लढाईऐवजी आत्मनियंत्रणावर भर.", "camp-talwarbaji.webp", 4),
        _item("Self defence", "Smart choices, confidence and simple moves to stay safe.",
              "स्वसंरक्षण", "हुशार निर्णय, आत्मविश्वास आणि साध्या कृतींनी सुरक्षित कसे राहायचे.", "camp-self-defence.webp", 2),
    ]},
    {"title": "Aim and focus", "title_mr": "नेम आणि एकाग्रता",
     "text": "Slow breathing, steady hands. Safety rules come before the first shot.",
     "text_mr": "शांत श्वास आणि स्थिर हात. आधी सुरक्षिततेचे नियम, मग नेम.", "items": [
        _item("Archery", "Safe use of a bow and arrow, with a focus on technique and concentration.",
              "धनुर्विद्या", "धनुष्यबाणाचा सुरक्षित वापर, योग्य तंत्र आणि एकाग्रता.", "camp-archery.webp", 3),
        _item("Air rifle", "A controlled introduction with adult supervision: safety, discipline and correct handling come first.",
              "एअर रायफल", "प्रौढांच्या देखरेखीखाली ओळख. सुरक्षितता, शिस्त आणि योग्य हाताळणीवर भर.", "camp-air-rifle.webp", 3),
    ]},
    {"title": "Play as one team", "title_mr": "एक संघ म्हणून खेळा",
     "text": "Games that turn classmates into a team, and a rain dance to finish.",
     "text_mr": "वर्गमित्रांचा संघ बनवणारे खेळ आणि शेवटी रेन डान्स.", "items": [
        _item("Ice-breaking activity", "Short, fun games that help children get to know each other and lose their shyness.",
              "ओळख वाढवणारे खेळ", "मुलांचा संकोच दूर होतो आणि ती एकमेकांसोबत मैत्रीपूर्ण व आत्मविश्वासाने वागतात.", "camp-ice-breaking.webp", 1),
        _item("Team building activity", "Games with one shared goal, where children learn to talk, trust and solve problems together.",
              "संघबांधणी उपक्रम", "एकत्र काम करणे, संवाद साधणे, विश्वास ठेवणे आणि सांघिक कार्याचे महत्त्व मुले शिकतात.", "camp-team-building.webp", 1),
        _item("Rain dance", "Music and dancing under artificial rain, to end the camp together.",
              "रेन डान्स", "कृत्रिम पावसात संगीताच्या तालावर सर्वांनी मिळून नाचणे.", "camp-rain-dance.webp", 4),
    ]},
]

PAGE = {
    "headline": "We run the camp. We build the park.",
    "intro": "Adventure camps for schools, adventure parks for landowners and resorts, and outdoor days for teams. Planned and run from Pune.",
    "cover_url": _photo("hero-development.jpg"),
}

_PRICE_NEEDS = "Your name and phone number are enough to start. It helps to know the place, the month and what you have in mind. We will ask the rest on the phone."

SERVICES = [
    {
        "slug": "school-summer-camp", "form_type": "school", "featured": True, "cover_url": _photo("cover-camp.jpg"),
        "name": "School summer camp", "name_mr": "शालेय उन्हाळी शिबिर",
        "tagline": "18 adventures that build confidence, teamwork and discipline.",
        "tagline_mr": "आत्मविश्वास, सांघिक भावना आणि शिस्त वाढवणारे १८ साहसी उपक्रम.",
        "description": "Your students climb, balance, aim, tie knots and learn how to help in an emergency. Four sessions, with a new challenge every time.\n\nTell us about your school and we will plan the camp around your students and dates.",
        "description_mr": "तुमचे विद्यार्थी चढतात, तोल सांभाळतात, नेम धरतात, गाठी बांधतात आणि आपत्कालीन परिस्थितीत मदत कशी करायची हे शिकतात. चार सत्रे आणि प्रत्येक वेळी नवे आव्हान.\n\nतुमच्या शाळेबद्दल सांगा. विद्यार्थी आणि तारखांनुसार आम्ही शिबिराचे नियोजन करू.",
        "facts": [
            {"label": "For", "value": "School students", "label_mr": "कोणासाठी", "value_mr": "शालेय विद्यार्थी"},
            {"label": "Activities", "value": "18", "label_mr": "उपक्रम", "value_mr": "१८"},
            {"label": "Sessions", "value": "4", "label_mr": "सत्रे", "value_mr": "४"},
        ],
        "sections": CAMP_ACTIVITIES,
        "safety": [
            {"text": "Zip line and rappelling are done in a harness, with trained supervision.", "text_mr": "झिप लाइन आणि रॅपलिंग हार्नेस घालून, प्रशिक्षित देखरेखीखाली केले जाते."},
            {"text": "Adults supervise air rifle and archery. Safe handling is taught first.", "text_mr": "एअर रायफल आणि धनुर्विद्या प्रौढांच्या देखरेखीखाली होते. सुरक्षित हाताळणी आधी शिकवली जाते."},
            {"text": "Lathikathi and talwarbaji teach movement and self-control, not fighting.", "text_mr": "लाठीकाठी आणि तलवारबाजीत लढाई नव्हे, तर हालचाली आणि आत्मनियंत्रण शिकवले जाते."},
        ],
        "questions": [
            {"question": "How much does a camp cost?", "question_mr": "शिबिराचा खर्च किती?",
             "answer": "It depends on the number of students, the dates and the place. Send an enquiry and we will give you a price.",
             "answer_mr": "विद्यार्थ्यांची संख्या, तारखा आणि ठिकाण यावर खर्च अवलंबून असतो. चौकशी पाठवा, आम्ही किंमत कळवू."},
            {"question": "What do you need to know to plan our camp?", "question_mr": "शिबिराच्या नियोजनासाठी काय माहिती लागते?",
             "answer": "The school's name, how many students are coming, their age, and the month you prefer.",
             "answer_mr": "शाळेचे नाव, विद्यार्थ्यांची संख्या, त्यांचे वय आणि तुमचा सोयीचा महिना."},
        ],
    },
    {
        "slug": "adventure-park-development", "form_type": "site", "featured": True, "show_attractions": True, "cover_url": _photo("cover-park.jpg"),
        "name": "Adventure park development",
        "tagline": "Turn your land into a place people travel to. We design, build and install it.",
        "description": "Start with one zipline or build a full park. Pick the attractions you like, tell us where your land is, and we will call you to plan the layout and the price.",
        "facts": [{"label": "Attractions", "value": "10"}, {"label": "Longest ride", "value": "200 m"}, {"label": "Tallest tower", "value": "50 ft"}],
        "questions": [
            {"question": "How much space do I need?",
             "answer": "It depends on the attraction. Our zipline needs about 140 metres between its towers, while a bungee trampoline fits in a small corner. Tell us about your land and we will suggest what fits."},
            {"question": "Can I start small and add more later?",
             "answer": "Yes. You can begin with one attraction. Tell us if you plan to grow, so we can leave space for it in the layout."},
            {"question": "What do you need from me to give a price?", "answer": _PRICE_NEEDS},
        ],
    },
    {
        "slug": "corporate-team-building", "form_type": "company", "cover_url": _photo("cover-corporate.jpg"),
        "name": "Corporate team building",
        "tagline": "Get your team out of the meeting room and onto the ropes.",
        "description": "People trust each other faster when one of them is holding the rope. Tell us your team size and what you want from the day, and we will suggest a plan.",
        "sections": [{"title": "What the day can include", "text": "Mix and match. We will suggest an order that suits your team.", "items": [
            _item("Rope activities", "Rappelling, valley crossing and rope balancing.", photo="company-challenge.webp"),
            _item("Group trek", "A guided trek in the Sahyadris.", photo="company-trek.webp"),
            _item("Ice-breaking games", "Short games to get everyone talking.", photo="company-ice.webp"),
            _item("Team challenges", "Tasks that need planning, trust and clear communication.", photo="camp-team-building.webp"),
        ]}],
        "questions": [{"question": "What do you need from us to give a price?", "answer": _PRICE_NEEDS}],
    },
    {
        "slug": "training-workshops", "form_type": "general", "cover_url": _photo("cover-workshops.jpg"),
        "name": "Training workshops",
        "tagline": "Skills you hope you never need, and are glad to have.",
        "description": "Hands-on safety and outdoor skills for schools, companies and groups. Pick one, or combine several into a longer workshop.",
        "sections": [{"title": "Choose your workshop", "items": [
            _item("Basic first aid", "How to recognise an emergency and give simple care until help arrives.", photo="workshop-first-aid.webp"),
            _item("Snake information", "How to recognise snakes and stay safe around them.", photo="workshop-snake.webp"),
            _item("Fire safety", "How to prevent a fire and what to do in an emergency.", photo="workshop-fire.webp"),
            _item("Ropes and knots", "The knots climbers use, and when to use each one.", photo="workshop-knots.webp"),
            _item("Self defence", "Awareness, confidence and simple moves.", photo="workshop-self-defence.webp"),
        ]}],
        "questions": [{"question": "What do you need from us to give a price?", "answer": _PRICE_NEEDS}],
    },
    {
        "slug": "adventure-setup-for-resorts", "form_type": "site", "show_attractions": True, "cover_url": _photo("cover-resorts.jpg"),
        "name": "Setup for resorts",
        "tagline": "Give your guests a reason to stay one more night.",
        "description": "Add adventure to your resort, farm or campsite. Choose the attractions that suit your guests and tell us about your property. We design, supply and install them.",
        "questions": [
            {"question": "Which attractions need the least space?",
             "answer": "The ready-made rides: bungee trampoline, human gyro and 360 degree cycle."},
            {"question": "What do you need from me to give a price?", "answer": _PRICE_NEEDS},
        ],
    },
]

TOWERS, RIDES = "Towers and ropes", "Ready-made rides"
ATTRACTIONS = [
    (TOWERS, "Zipline", "A start tower, an end tower and a long fast ride between them.", _facts(("Length", "About 140 m")), "own-zipline.webp"),
    (TOWERS, "Giant swing", "Three riders are pulled up together, then the operator lets go. Each swing takes 2 to 3 minutes.",
     _facts(("Tower", "50 ft"), ("Swing", "15 m"), ("Riders", "3 at a time, 40 to 100 kg each"), ("Capacity", "15 to 20 riders an hour")), "own-giant-swing.webp"),
    (TOWERS, "Climbing wall", "FRP panels with imported climbing holds, fixed to a tower with an anchoring system.", _facts(("Height", "12 m"), ("Width", "4 m")), "own-climbing-wall.webp"),
    (TOWERS, "Sky cycling", "Two riders pedal side by side on cables, high above the ground.", _facts(("Length", "About 100 m"), ("Riders", "2")), "own-sky-cycling.webp"),
    (TOWERS, "Zipline roller coaster", "Glide along a curving track through a forest, over a park or inside a building.", _facts(("Length", "About 200 m")), "drawing-zipline-roller-coaster.svg"),
    (TOWERS, "High ropes course", "Two levels of rope challenges. A continuous belay keeps riders clipped in from start to finish.", _facts(("Activities", "18"), ("Levels", "2")), "park-high-ropes.webp"),
    (RIDES, "Bungee trampoline", "Jump higher than on a normal trampoline, held by elastic ropes. Supplied and installed with accessories.", _facts(("Height", "22 ft"), ("Riders", "1")), "own-bungee-trampoline.webp"),
    (RIDES, "Bungee ejection", "Elastic ropes on each side of the harness, wound by an electric hoist.", [], "drawing-bungee-ejection.svg"),
    (RIDES, "Human gyro", "Four riders turn in every direction. Motor-driven, with a harness and hydraulic lock on every seat.", _facts(("Riders", "4")), "drawing-human-gyro.svg"),
    (RIDES, "360 degree cycle", "Pedal hard enough and you go all the way over. Comes with its standing frame, harness and helmet.", _facts(("Riders", "1")), "drawing-360-cycle.svg"),
]


def seed_services(db: Session) -> None:
    if db.get(SiteSetting, MARKER):
        return
    # The marker is saved in the same step: if two servers start together, only one succeeds.
    db.add(SiteSetting(key=MARKER, value={"done": True}))
    try:
        db.flush()
        db.merge(SiteSetting(key=MAIN_PAGE, value=PAGE))
        for position, data in enumerate(SERVICES):
            db.add(Service(position=position, status="published", **data))
        for position, (group, name, text, facts, photo) in enumerate(ATTRACTIONS):
            db.add(Attraction(position=position, status="published", group_name=group, name=name, text=text, facts=facts, photo_url=_photo(photo)))
        db.commit()
    except IntegrityError:
        db.rollback()
