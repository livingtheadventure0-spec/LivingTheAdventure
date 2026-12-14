import logging

from fastapi import FastAPI
from sqlalchemy import text
from fastapi.middleware.cors import CORSMiddleware
from authentication.api.api import router as auth_router
from hero.api.api import router as hero_router
from event.api.api import router as event_router
from event.departures import router as departures_router
from schedule.api.api import router as event_schedule_router
from special.api.api import router as special_router
from favourite.api.api import router as favourite_router
from database.database import Base, engine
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
from trips.reminders import router as trip_reminders_router
from event_filters.model import EventFilter  # noqa: F401 - register website filters table
from event_filters.api import router as event_filters_router, seed_default_filters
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
from services.seed import seed_services

Base.metadata.create_all(bind=engine)

# create_all() never adds new columns to tables that already exist, so add them
# here. Each statement is safe to run on every start (IF NOT EXISTS).
_COLUMN_UPGRADES = (
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS activity_types VARCHAR[]",
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS filter_tags VARCHAR[]",
    # Admin booking actions: cancel / refund, offline bookings, attendance.
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS source VARCHAR",
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS admin_note VARCHAR",
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS attended BOOLEAN",
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMP",
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS cancel_reason VARCHAR",
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS cancelled_by VARCHAR",
    # Seats a booking took off its date (see schedule/seats.py).
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS seats_held INTEGER",
    "ALTER TABLE payments ADD COLUMN IF NOT EXISTS refund_id VARCHAR",
    "ALTER TABLE payments ADD COLUMN IF NOT EXISTS refunded_amount DOUBLE PRECISION",
    "ALTER TABLE payments ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMP",
    # Coupon codes typed at checkout (see coupons/).
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS coupon_code VARCHAR",
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS coupon_discount DOUBLE PRECISION",
    "CREATE INDEX IF NOT EXISTS ix_bookings_coupon_code ON bookings (coupon_code)",
    # Coupons for a group of customers, shown in their Profile and at checkout.
    "ALTER TABLE coupons ADD COLUMN IF NOT EXISTS audience VARCHAR DEFAULT 'everyone'",
    "ALTER TABLE coupons ADD COLUMN IF NOT EXISTS audience_event_ids JSON",
    "ALTER TABLE coupons ADD COLUMN IF NOT EXISTS audience_user_ids JSON",
    "ALTER TABLE coupons ADD COLUMN IF NOT EXISTS show_to_customers BOOLEAN DEFAULT FALSE",
    # Part payment only for a travel partner, on their coupon (see part_payment/service.py).
    "ALTER TABLE coupons ADD COLUMN IF NOT EXISTS part_advance INTEGER",
    "ALTER TABLE coupons ADD COLUMN IF NOT EXISTS part_due_days INTEGER",
    # Pay part now, rest later (see part_payment/).
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_plan VARCHAR",
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS advance_amount DOUBLE PRECISION",
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS balance_due_by DATE",
    # "Rate your trip" email (see review_requests/).
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS review_requested_at TIMESTAMP",
    # "Finish your booking" email (see finish_booking/).
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS finish_reminded_at TIMESTAMP",
    # WhatsApp booking confirmations (see whatsapp/).
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS whatsapp_sent_at TIMESTAMP",
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS whatsapp_status VARCHAR",
    "ALTER TABLE payments ADD COLUMN IF NOT EXISTS balance_amount DOUBLE PRECISION",
    "ALTER TABLE payments ADD COLUMN IF NOT EXISTS balance_order_id VARCHAR",
    "ALTER TABLE payments ADD COLUMN IF NOT EXISTS balance_payment_id VARCHAR",
    "ALTER TABLE payments ADD COLUMN IF NOT EXISTS balance_method VARCHAR",
    "ALTER TABLE payments ADD COLUMN IF NOT EXISTS balance_note VARCHAR",
    "ALTER TABLE payments ADD COLUMN IF NOT EXISTS balance_paid_at TIMESTAMP",
    "ALTER TABLE payments ADD COLUMN IF NOT EXISTS balance_reminded_at TIMESTAMP",
    # Trip reminders: when each traveller was emailed the pre-departure details.
    "ALTER TABLE trip_sheets ADD COLUMN IF NOT EXISTS emailed_booking_ids JSON",
    # Guides page: extra details on the saved trip coordinators.
    "ALTER TABLE trip_coordinators ADD COLUMN IF NOT EXISTS role VARCHAR",
    "ALTER TABLE trip_coordinators ADD COLUMN IF NOT EXISTS email VARCHAR",
    "ALTER TABLE trip_coordinators ADD COLUMN IF NOT EXISTS certifications TEXT",
    "ALTER TABLE trip_coordinators ADD COLUMN IF NOT EXISTS emergency_contact VARCHAR",
    "ALTER TABLE trip_coordinators ADD COLUMN IF NOT EXISTS notes TEXT",
    "ALTER TABLE trip_coordinators ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE",
    # Travel partners on the Vendors page (see vendors/).
    "ALTER TABLE vendors ADD COLUMN IF NOT EXISTS commission_type VARCHAR",
    "ALTER TABLE vendors ADD COLUMN IF NOT EXISTS commission_value DOUBLE PRECISION",
    # Where to pay a vendor, and one payment for many trip dates (see vendors/vendor_trips.py).
    "ALTER TABLE vendors ADD COLUMN IF NOT EXISTS upi_id VARCHAR",
    "ALTER TABLE vendors ADD COLUMN IF NOT EXISTS bank_holder VARCHAR",
    "ALTER TABLE vendors ADD COLUMN IF NOT EXISTS bank_account VARCHAR",
    "ALTER TABLE vendors ADD COLUMN IF NOT EXISTS bank_ifsc VARCHAR",
    "ALTER TABLE vendor_payments ADD COLUMN IF NOT EXISTS batch_id VARCHAR",
    "ALTER TABLE coupons ADD COLUMN IF NOT EXISTS vendor_id INTEGER",
    # Deals for all travel partners, and who is really going (see vendors/deals.py, partner_api.py).
    "ALTER TABLE coupons ADD COLUMN IF NOT EXISTS partner_deal_id INTEGER",
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS traveller_name VARCHAR",
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS traveller_phone VARCHAR",
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS partner_reminded_at TIMESTAMP",
    # Enquiries from the Development pages: school, students, month, chosen attractions…
    "ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS details JSON",
    # Multiple admins with limited access (see admin/service/access.py).
    "ALTER TABLE admins ADD COLUMN IF NOT EXISTS name VARCHAR",
    "ALTER TABLE admins ADD COLUMN IF NOT EXISTS role VARCHAR NOT NULL DEFAULT 'admin'",
    "ALTER TABLE admins ADD COLUMN IF NOT EXISTS permissions JSON",
    "ALTER TABLE admins ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE",
    # Very old admin rows may have no admin_id (sign-in and logs need one).
    "UPDATE admins SET admin_id = CAST(gen_random_uuid() AS TEXT) WHERE admin_id IS NULL OR admin_id = ''",
    # The first admin ever created becomes the one super admin (only if none exists yet).
    "UPDATE admins SET role = 'super_admin', is_active = TRUE "
    "WHERE id = (SELECT MIN(id) FROM admins) "
    "AND NOT EXISTS (SELECT 1 FROM admins WHERE role = 'super_admin')",
    # Admins that existed before access areas keep the full access they had.
    # (Admins added on the Admins page always get a list, so NULL means "from before".)
    "UPDATE admins SET permissions = '[\"events\", \"heroes\", \"bookings\", \"customers\", \"insights\", \"logs\"]' "
    "WHERE (permissions IS NULL OR CAST(permissions AS TEXT) = 'null') AND role <> 'super_admin'",
)
for _statement in _COLUMN_UPGRADES:
    try:
        with engine.begin() as _conn:
            _conn.execute(text(_statement))
    except Exception as _exc:  # noqa: BLE001 - never stop the API from starting
        logging.getLogger(__name__).warning("Column upgrade skipped (%s): %s", _statement, _exc)

# The Adventure page's old Water / Land / Air filter becomes an editable website filter.
try:
    from database.database import SessionLocal as _SessionLocal

    with _SessionLocal() as _db:
        seed_default_filters(_db)
except Exception as _exc:  # noqa: BLE001
    logging.getLogger(__name__).warning("Default website filters skipped: %s", _exc)

# The Development page's first services, added once; later edits in admin are kept.
try:
    with _SessionLocal() as _db:
        seed_services(_db)
except Exception as _exc:  # noqa: BLE001
    logging.getLogger(__name__).warning("Development services skipped: %s", _exc)

app = FastAPI()


app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        "https://frontend-2-0-ebon.vercel.app",
        "https://livingtheadventure.in",
        "https://www.livingtheadventure.in",
        "https://admin-portal-livingtheadventure.vercel.app",
        "https://living-the-adventure-tesk.vercel.app",
    ],
    allow_origin_regex=r"https://([a-z0-9-]+\.)*vercel\.app",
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
app.include_router(trip_reminders_router)
app.include_router(office_mail_router)
app.include_router(sitemap_router)
app.include_router(seo_router)
app.include_router(event_filters_router)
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
