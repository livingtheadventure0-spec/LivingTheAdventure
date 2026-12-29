import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from authentication.api.api import router as auth_router
from hero.api.api import router as hero_router
from event.api.api import router as event_router
from event.departures import router as departures_router
from schedule.api.api import router as event_schedule_router
from special.api.api import router as special_router
from favourite.api.api import router as favourite_router
from app.upgrade import run_upgrades
from upload.model import MediaAsset  # noqa: F401
from favourite.model.model import Favourite  # noqa: F401
from admin.api.api import router as admin_router
from upload.api import router as upload_router
from metadata.api.api import router as metadata_router
from payment.api.api import router as payment_router
from logs.api.api import router as logs_router
from logs.model.model import SystemLogs  # noqa: F401 - register audit log table
from trips.model import TripSheet  # noqa: F401 - register trip sheet table
from trips.api import router as trips_router
from guides.api import router as guides_router
from enquiries.model import Enquiry  # noqa: F401 - register enquiries table
from enquiries.api import router as enquiries_router
from customers.model import CustomerNote  # noqa: F401 - register customer_notes table
from customers.api import router as customers_router
from coupons.model import Coupon  # noqa: F401 - register coupons table
from coupons.api import router as coupons_router
from reviews.model import TripReview  # noqa: F401 - register trip_reviews table
from reviews.api import router as reviews_router
from seat_alerts.model import SeatAlert  # noqa: F401 - register seat_alerts table
from seat_alerts.api import router as seat_alerts_router
from cancel_requests.model import CancelRequest  # noqa: F401 - register cancel_requests table
from cancel_requests.api import router as cancel_requests_router
from trip_cancel.model import TripOutcome  # noqa: F401 - register trip_outcomes table
from trip_cancel.api import router as trip_cancel_router
from trips.reminders import router as trip_reminders_router
from event_filters.model import EventFilter  # noqa: F401 - register website filters table
from event_filters.api import router as event_filters_router
from website_tabs.model import WebsiteTab  # noqa: F401 - register website tabs table
from website_tabs.api import router as website_tabs_router
from trip_groups.model import TripGroup  # noqa: F401 - register trip groups table
from trip_groups.api import router as trip_groups_router
from app.sitemap import router as sitemap_router
from seo.api import router as seo_router
from admin_search.api import router as admin_search_router
from part_payment.model import SiteSetting  # noqa: F401 - register site_settings table
from part_payment.api import router as part_payment_router
from review_requests.api import router as review_requests_router
from finish_booking.api import router as finish_booking_router
from whatsapp.api import router as whatsapp_router
from receipts.api import router as receipts_router
from push.model import PushDevice  # noqa: F401 - register push_devices table
from push.api import router as push_router
from office_mail.api import router as office_mail_router
from vendors.model import PartnerDeal, PartnerMessage, Vendor, VendorEvent, VendorPayment, VendorTrip  # noqa: F401 - register vendors tables
from vendors.api import router as vendors_router
from vendors.deals import router as partner_deals_router
from vendors.messages import router as partner_messages_router
from vendors.partner_api import router as partner_router
from vendors.vendor_trips import router as vendor_trips_router
from services.model import Attraction, Service  # noqa: F401 - register development services tables
from services.api import router as services_router

# On AWS this runs once per deploy instead of on every start (see app/upgrade.py).
if not os.getenv("SKIP_STARTUP_UPGRADES"):
    run_upgrades()

app = FastAPI()


app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        "https://livingtheadventure.in",
        "https://www.livingtheadventure.in",
        "https://admin.livingtheadventure.in",
    ],
    allow_credentials=True,
    allow_methods=["*"],  # Allow all HTTP methods
    allow_headers=["*"],  # Allow all headers
    expose_headers=["Content-Disposition"],  # so downloads (receipts) keep their file name
)

# Routers
app.include_router(auth_router)
app.include_router(admin_router)
app.include_router(hero_router)
app.include_router(departures_router)  # before event_router, so /events/departures isn't read as an event id
app.include_router(event_router)
app.include_router(event_schedule_router)
app.include_router(special_router)
app.include_router(favourite_router)
app.include_router(upload_router)
app.include_router(metadata_router)
app.include_router(payment_router)
app.include_router(logs_router)
app.include_router(trips_router)
app.include_router(guides_router)
app.include_router(enquiries_router)
app.include_router(customers_router)
app.include_router(coupons_router)
app.include_router(reviews_router)
app.include_router(seat_alerts_router)
app.include_router(cancel_requests_router)
app.include_router(trip_cancel_router)
app.include_router(trip_reminders_router)
app.include_router(office_mail_router)
app.include_router(sitemap_router)
app.include_router(seo_router)
app.include_router(event_filters_router)
app.include_router(website_tabs_router)
app.include_router(trip_groups_router)
app.include_router(admin_search_router)
app.include_router(part_payment_router)
app.include_router(review_requests_router)
app.include_router(finish_booking_router)
app.include_router(whatsapp_router)
app.include_router(receipts_router)
app.include_router(push_router)
app.include_router(partner_deals_router)  # before vendors_router, so "deals" isn't read as a vendor id
app.include_router(partner_messages_router)
app.include_router(vendor_trips_router)
app.include_router(vendors_router)
app.include_router(partner_router)
app.include_router(services_router)


@app.get("/")
def root():
    return {"msg": "API running"}
