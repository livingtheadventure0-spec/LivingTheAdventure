import logging

from fastapi import FastAPI
from sqlalchemy import text
from fastapi.middleware.cors import CORSMiddleware
from authentication.api.api import router as auth_router
from hero.api.api import router as hero_router
from event.api.api import router as event_router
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
from event_filters.model import EventFilter  # noqa: F401 - register website filters table
from event_filters.api import router as event_filters_router, seed_default_filters
from app.sitemap import router as sitemap_router

Base.metadata.create_all(bind=engine)

# create_all() never adds new columns to tables that already exist, so add them
# here. Each statement is safe to run on every start (IF NOT EXISTS).
_COLUMN_UPGRADES = (
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS activity_types VARCHAR[]",
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS filter_tags VARCHAR[]",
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
)

# Routers
app.include_router(auth_router)
app.include_router(admin_router)
app.include_router(hero_router)
app.include_router(event_router)
app.include_router(event_schedule_router)
app.include_router(special_router)
app.include_router(favourite_router)
app.include_router(upload_router)
app.include_router(metadata_router)
app.include_router(payment_router)
app.include_router(logs_router)
app.include_router(trips_router)
app.include_router(sitemap_router)
app.include_router(event_filters_router)


@app.get("/")
def root():
    return {"msg": "API running"}
