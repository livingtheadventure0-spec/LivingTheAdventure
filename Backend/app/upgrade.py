"""Database set-up: missing tables, new columns and first-time rows.

On this computer it runs each time the API starts. On AWS that would repeat
about 70 database calls on every cold start, so it runs once per deploy instead
(see aws/handler.py, job "upgrade").
"""

import logging

from sqlalchemy import text

from database.database import Base, SessionLocal, engine
from event_filters.api import seed_default_filters
from schedule.seats import count_coming_dates
from services.seed import seed_services
from website_tabs.api import seed_builtin_tabs

logger = logging.getLogger(__name__)

# create_all() never adds new columns to tables that already exist, so add them
# here. Each statement is safe to run on every start (IF NOT EXISTS).
_COLUMN_UPGRADES = (
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS activity_types VARCHAR[]",
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS filter_tags VARCHAR[]",
    # The event's name as a picture (see event/title_art.py).
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS title_art JSON",
    # A note about the whole event (see event/general_note.py).
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS general_note TEXT",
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
    # Unpaid follow-up: "CONTACTED" / "HIDDEN", when and by whom (see finish_booking/).
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS followup_status VARCHAR",
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS followup_at TIMESTAMP",
    "ALTER TABLE bookings ADD COLUMN IF NOT EXISTS followup_by VARCHAR",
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
    # Trip groups arranged by dragging, per page (see trip_groups/).
    "ALTER TABLE trip_groups ADD COLUMN IF NOT EXISTS home_order INTEGER",
    "ALTER TABLE trip_groups ADD COLUMN IF NOT EXISTS pages JSON",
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


def run_upgrades() -> dict:
    """Safe to run again and again. Import app.main first, so every table is registered."""
    Base.metadata.create_all(bind=engine)

    skipped = 0
    for statement in _COLUMN_UPGRADES:
        try:
            with engine.begin() as conn:
                conn.execute(text(statement))
        except Exception as exc:  # noqa: BLE001 - never stop the API from starting
            skipped += 1
            logger.warning("Column upgrade skipped (%s): %s", statement, exc)

    # The Adventure page's old Water / Land / Air filter becomes an editable website filter;
    # the Development page's first services and the website's own tabs are added once. Later edits in admin are kept.
    for name, seed in (("Default website filters", seed_default_filters), ("Development services", seed_services), ("Website tabs", seed_builtin_tabs)):
        try:
            with SessionLocal() as db:
                seed(db)
        except Exception as exc:  # noqa: BLE001
            skipped += 1
            logger.warning("%s skipped: %s", name, exc)

    # Coming dates get their vehicle and seats per pickup (once per date).
    try:
        with SessionLocal() as db:
            count_coming_dates(db)
    except Exception as exc:  # noqa: BLE001
        skipped += 1
        logger.warning("Seats per pickup skipped: %s", exc)
    return {"statements": len(_COLUMN_UPGRADES), "skipped": skipped}
