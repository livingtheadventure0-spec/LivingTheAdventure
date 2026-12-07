"""Who can do what in the admin.

- One "super_admin": can do everything, including adding and managing other admins.
- Other admins: only the areas the super admin ticked for them.
- Checked on every request from the database, so changes apply immediately
  (no need to sign out). A turned-off admin is refused everywhere.
"""
from __future__ import annotations

from fastapi import Depends, HTTPException, status
from sqlalchemy.orm import Session

from admin.model.model import Admin
from admin.service.service import get_current_admin
from database.database import get_db

SUPER_ADMIN = "super_admin"

# Area key -> what it lets an admin do. Keep in step with the admin app (src/access.js).
AREAS = {
    "events": "Events, dates & prices, special lists",
    "heroes": "Home page banners",
    "bookings": "Bookings",
    "customers": "Customer accounts",
    "insights": "Dashboard and analytics",
    "logs": "Activity logs",
    "mailbox": "Office mailbox (info@ email)",
}


def is_super(admin: Admin) -> bool:
    return (admin.role or "") == SUPER_ADMIN


def clean_permissions(values) -> list[str]:
    """Only known areas, no duplicates, in a fixed order."""
    chosen = set(values or [])
    return [area for area in AREAS if area in chosen]


def effective_permissions(admin: Admin) -> list[str]:
    return list(AREAS) if is_super(admin) else clean_permissions(admin.permissions)


def load_admin(db: Session, admin_id: str) -> Admin:
    admin = db.query(Admin).filter(Admin.admin_id == admin_id).first()
    if not admin:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Unauthorized")
    if admin.is_active is False:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This admin account is turned off.")
    return admin


def require_area(*areas: str):
    """Dependency: the signed-in admin must have at least one of these areas."""

    def checker(admin_id: str = Depends(get_current_admin), db: Session = Depends(get_db)) -> str:
        admin = load_admin(db, admin_id)
        if is_super(admin) or set(areas) & set(clean_permissions(admin.permissions)):
            return admin_id
        names = " or ".join(AREAS[a] for a in areas if a in AREAS)
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=f"You don't have access to {names}. Ask the super admin.")

    return checker


def require_super_admin(admin_id: str = Depends(get_current_admin), db: Session = Depends(get_db)) -> str:
    admin = load_admin(db, admin_id)
    if not is_super(admin):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the super admin can do this.")
    return admin_id
