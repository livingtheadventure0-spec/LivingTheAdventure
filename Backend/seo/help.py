"""The Help page's questions and answers, for search engines.

KEEP THE SAME as FAQ_CATEGORIES in Frontend/myapp/src/components/Legal/HelpCenter.jsx,
which visitors read.
"""

# (group, ((question, answer), ...))
HELP_QUESTIONS = (
    ("Bookings", (
        ("How do I book an adventure?",
         "Browse adventures on our home page, click on an event, review the details and schedule, then click 'Book Now'. You'll be prompted to log in / create an account and complete payment via Razorpay."),
        ("Is my booking confirmed immediately?",
         "Yes. Once your payment is processed successfully, you will receive a booking confirmation via email and SMS on your registered contact details."),
        ("Can I book for a group?",
         "Yes. During the booking process you can specify the number of participants. Group discounts may apply for certain events — check the event listing."),
        ("Do I need prior experience to join?",
         "It depends on the event. Each listing clearly mentions the fitness requirement, age requirement, and difficulty level. Choose one that matches your experience."),
    )),
    ("Payments", (
        ("What payment methods are accepted?",
         "We accept UPI, credit cards, debit cards, net banking, and wallets through our payment partner Razorpay."),
        ("Is my payment information secure?",
         "Yes. Payments are processed by Razorpay, a PCI-DSS compliant payment gateway. We never store your card or banking details on our servers."),
        ("My payment failed but money was deducted. What do I do?",
         "If your bank was debited but the booking wasn't confirmed, the amount is automatically refunded within 5–7 business days. If you don't receive it, contact us at info@livingtheadventure.in."),
        ("Will I get an invoice / receipt?",
         "Yes. Your booking confirmation is emailed to you, and you can download a payment receipt (PDF) any time from Profile → Bookings → Receipt."),
    )),
    ("Cancellations & Refunds", (
        ("How do I cancel my booking?",
         "Open My Profile, find the booking and tap 'Cancel booking'. It shows what you'd get back before you send the request. You can also email us at info@livingtheadventure.in with your booking reference number. Refunds follow our Refund Policy."),
        ("How long does a refund take?",
         "Approved refunds are initiated within 3–5 business days. Depending on your bank, it may take an additional 3–5 days to reflect in your account."),
        ("What if the event is cancelled by you?",
         "You receive a full refund or the option to reschedule to another batch — whichever you prefer."),
    )),
    ("Account & Profile", (
        ("How do I create an account?",
         "Click the profile icon in the sidebar and select 'Login'. We use OTP-based login — enter your phone number to receive a one-time password and get started."),
        ("How do I update my profile details?",
         "Go to your Profile page and click 'Edit'. You can update your first name, last name, and email address."),
        ("Why should I verify my email?",
         "A verified email allows us to send booking confirmations, important updates, and refund notifications reliably."),
    )),
    ("On the Day of the Event", (
        ("What should I bring?",
         "Each event listing includes a 'What to Bring' section in the itinerary. Always carry a government-issued photo ID."),
        ("What if I'm late to the pickup point?",
         "Please inform the organizer immediately. Delays may not be possible to accommodate depending on the event logistics. No refund is provided for missed departures."),
        ("Is there an age limit?",
         "Yes, each event specifies minimum and maximum age requirements. Participants outside the range need special approval from the organizers."),
    )),
)
