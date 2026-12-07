"""Who can do what in the admin.

- One "super_admin": can do everything, including adding and managing other admins.
- Other admins: only the areas the super admin ticked for them.
- Checked on every request from the database, so changes apply immediately
  (no need to sign out). A turned-off admin is refused everywhere.
"""
from __future__ import annotations

import re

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


# A permission is a whole area ("bookings") or one page of it
# ("bookings:/admin/reviews"). One page also opens the area's data on the server,
# since the pages of an area share it; the admin app shows only the chosen pages.
_PAGE = re.compile(r"^([a-z_]+):(/admin/[a-z0-9/-]+)$")


def _area_of(value: str) -> str | None:
    if value in AREAS:
        return value
    match = _PAGE.match(value or "")
    return match.group(1) if match and match.group(1) in AREAS else None


def clean_permissions(values) -> list[str]:
    """Known areas and area pages only, no duplicates; a whole area replaces its pages."""
    chosen = {v for v in (values or []) if isinstance(v, str) and _area_of(v)}
    whole = [area for area in AREAS if area in chosen]
    pages = sorted(v for v in chosen if v not in AREAS and _area_of(v) not in whole)
    return whole + pages


def permitted_areas(values) -> set[str]:
    return {_area_of(v) for v in clean_permissions(values)}


def effective_permissions(admin: Admin) -> list[str]:
    return list(AREAS) if is_super(admin) else clean_permissions(admin.permissions)


def effective_areas(admin: Admin) -> set[str]:
    """Areas this admin can use at all (a whole area, or at least one of its pages)."""
    return set(AREAS) if is_super(admin) else permitted_areas(admin.permissions)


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
        if is_super(admin) or set(areas) & permitted_areas(admin.permissions):
            return admin_id
        names = " or ".join(AREAS[a] for a in areas if a in AREAS)
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=f"You don't have access to {names}. Ask the super admin.")

    return checker


def require_super_admin(admin_id: str = Depends(get_current_admin), db: Session = Depends(get_db)) -> str:
    admin = load_admin(db, admin_id)
    if not is_super(admin):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the super admin can do this.")
    return admin_id
