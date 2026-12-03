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

Base.metadata.create_all(bind=engine)

# create_all() never adds new columns to tables that already exist, so add them
# here. Each statement is safe to run on every start (IF NOT EXISTS).
_COLUMN_UPGRADES = (
    "ALTER TABLE events ADD COLUMN IF NOT EXISTS activity_types VARCHAR[]",
)
for _statement in _COLUMN_UPGRADES:
    try:
        with engine.begin() as _conn:
            _conn.execute(text(_statement))
    except Exception as _exc:  # noqa: BLE001 - never stop the API from starting
        logging.getLogger(__name__).warning("Column upgrade skipped (%s): %s", _statement, _exc)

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


@app.get("/")
def root():
    return {"msg": "API running"}
