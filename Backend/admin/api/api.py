import logging

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from database.database import get_db
from logs.service.service import create_user_action_log

from admin.model.model import Admin
from admin.schema.schema import (
    AdminChangePasswordRequest,
    AdminCreateRequest,
    AdminSetPasswordRequest,
    AdminUpdateRequest,
    AdminLoginRequest,
    AdminLoginResponse,
    AdminRecoveryResetRequest,
    AdminRecoveryStartRequest,
    AdminRecoveryVerifyRequest,
)

from admin.service.service import (
    authenticate_admin,
    create_access_token,
    get_current_admin,
    hash_password,
    verify_password,
)
from admin.service import recovery
from admin.service.access import (
    AREAS,
    SUPER_ADMIN,
    clean_permissions,
    effective_permissions,
    is_super,
    load_admin,
    require_super_admin,
)

MIN_PASSWORD_LENGTH = 8

router = APIRouter(prefix="/admin", tags=["admin"])


logger = logging.getLogger(__name__)


def _safe_log(db: Session, **kwargs) -> None:
    """Write an activity log entry after the real change is saved. Never raises."""
    try:
        create_user_action_log(db=db, **kwargs)
    except Exception:  # noqa: BLE001
        db.rollback()
        logger.exception("Admin activity log failed (%s)", kwargs.get("action"))


def _client_ip(request: Request) -> str | None:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else None


def _check_new_password(new_password: str, current_hash: str | None = None) -> None:
    """Same rules everywhere a password is set."""
    if len(new_password) < MIN_PASSWORD_LENGTH:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"The new password must be at least {MIN_PASSWORD_LENGTH} characters.",
        )
    if new_password.strip() != new_password or not new_password.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The new password can't start or end with a space.",
        )
    if current_hash and verify_password(new_password, current_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The new password must be different from the current one.",
        )


# LOGIN (paused for 15 minutes after 5 wrong passwords for the same email)
@router.post("/login", response_model=AdminLoginResponse)
def admin_login(payload: AdminLoginRequest, request: Request, db: Session = Depends(get_db)):
    recovery.check_login_allowed(db, payload.email)
    try:
        admin = authenticate_admin(db, payload.email, payload.password)
    except HTTPException as exc:
        db.rollback()
        if exc.status_code == status.HTTP_401_UNAUTHORIZED:
            recovery.record_login_failure(db, payload.email, _client_ip(request))
        raise

    try:
        recovery.clear_login_failures(db, payload.email)
        token = create_access_token({"admin_id": admin.admin_id}, remember=payload.remember)

        create_user_action_log(
            db=db,
            user_id=admin.admin_id,
            action="ADMIN_LOGIN",
            entity="ADMIN",
            entity_id=str(admin.admin_id),
            description="Admin logged in successfully",
        )

        return {"access_token": token}

    except Exception:
        db.rollback()
        raise


# PROTECTED TEST ROUTE
@router.get("/me")
def get_admin_me(
    admin_id=Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """The signed-in admin's account (never includes the password)."""
    admin = load_admin(db, admin_id)
    super_admin = db.query(Admin).filter(Admin.role == SUPER_ADMIN).order_by(Admin.id).first()
    return {
        "super_admin_email": super_admin.email if super_admin else None,
        "admin_id": admin_id,
        "email": admin.email,
        "name": admin.name,
        "role": admin.role,
        "is_super_admin": is_super(admin),
        "permissions": effective_permissions(admin),
        "created_at": admin.created_at,
    }


# CHANGE PASSWORD (the admin must type the current password)
@router.post("/change-password")
def change_admin_password(
    payload: AdminChangePasswordRequest,
    admin_id=Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    admin = db.query(Admin).filter(Admin.admin_id == admin_id).first()
    if not admin:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Unauthorized")

    if not verify_password(payload.current_password, admin.password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Your current password is not correct.",
        )

    _check_new_password(payload.new_password, admin.password)

    try:
        admin.password = hash_password(payload.new_password)
        db.commit()
    except Exception:
        db.rollback()
        raise

    _safe_log(
        db,
        user_id=admin.admin_id,
        action="ADMIN_PASSWORD_CHANGED",
        entity="ADMIN",
        entity_id=str(admin.admin_id),
        description="Admin changed their password",
    )

    return {"message": "Password changed."}


# ------------------------------------------------------------------
# FORGOT PASSWORD / FORGOT LOGIN EMAIL
# Codes go only to the recovery email / phone saved on the server.
# ------------------------------------------------------------------

@router.get("/recovery/options")
def recovery_options():
    """Which ways of getting a code are switched on (destinations are masked)."""
    return recovery.channels()


@router.post("/recovery/start")
def recovery_start(payload: AdminRecoveryStartRequest, request: Request, db: Session = Depends(get_db)):
    return recovery.start_recovery(db, payload.channel, _client_ip(request))


@router.post("/recovery/verify")
def recovery_verify(payload: AdminRecoveryVerifyRequest, db: Session = Depends(get_db)):
    return recovery.verify_code(db, payload.code)


@router.post("/recovery/reset")
def recovery_reset(payload: AdminRecoveryResetRequest, request: Request, db: Session = Depends(get_db)):
    record = recovery.read_reset_token(db, payload.reset_token)

    email = (payload.email or "").strip()
    admin = db.query(Admin).filter(Admin.email == email).first()
    if not admin:
        raise HTTPException(status_code=400, detail="Choose one of the admin emails shown.")

    _check_new_password(payload.new_password, admin.password)

    ip = _client_ip(request)
    channel = record.channel
    try:
        admin.password = hash_password(payload.new_password)
        record.reset_done_at = recovery._now()
        db.commit()
    except Exception:
        db.rollback()
        raise

    # The password is saved; nothing below may turn that into an error.
    recovery.clear_login_failures(db, admin.email)
    _safe_log(
        db,
        user_id=admin.admin_id,
        action="ADMIN_PASSWORD_RESET",
        entity="ADMIN",
        entity_id=str(admin.admin_id),
        description=f"Admin password reset with a {channel} recovery code for {admin.email}",
        extra_data={"ip": ip},
    )
    recovery.notify_password_reset(admin.email, ip)
    return {"message": "Password reset. You can sign in now."}


# ------------------------------------------------------------------
# MANAGE ADMINS (super admin only)
# ------------------------------------------------------------------

def _admin_row(admin: Admin) -> dict:
    return {
        "admin_id": admin.admin_id,
        "email": admin.email,
        "name": admin.name,
        "role": admin.role,
        "is_super_admin": is_super(admin),
        "permissions": effective_permissions(admin),
        "is_active": admin.is_active is not False,
        "created_at": admin.created_at,
    }


def _log(db: Session, actor_id: str, action: str, target: Admin, description: str, extra: dict | None = None):
    _safe_log(
        db,
        user_id=actor_id,
        action=action,
        entity="ADMIN",
        entity_id=str(target.admin_id),
        description=description,
        extra_data=extra,
    )


def _editable_target(db: Session, admin_id: str, actor_id: str) -> Admin:
    target = db.query(Admin).filter(Admin.admin_id == admin_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Admin not found.")
    if is_super(target):
        raise HTTPException(status_code=400, detail="The super admin always has full access and can't be changed here.")
    if target.admin_id == actor_id:
        raise HTTPException(status_code=400, detail="You can't change your own access.")
    return target


@router.get("/areas")
def list_access_areas(_: str = Depends(require_super_admin)):
    return [{"key": key, "label": label} for key, label in AREAS.items()]


@router.get("/admins")
def list_admins(_: str = Depends(require_super_admin), db: Session = Depends(get_db)):
    admins = db.query(Admin).order_by(Admin.id).all()
    return [_admin_row(a) for a in admins]


@router.post("/admins", status_code=201)
def create_admin(payload: AdminCreateRequest, actor_id: str = Depends(require_super_admin), db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    if db.query(Admin).filter(func.lower(Admin.email) == email).first():
        raise HTTPException(status_code=400, detail="An admin with this email already exists.")
    _check_new_password(payload.password)
    permissions = clean_permissions(payload.permissions)
    admin = Admin(
        email=email,
        name=(payload.name or "").strip() or None,
        password=hash_password(payload.password),
        role="admin",
        permissions=permissions,
        is_active=True,
    )
    try:
        db.add(admin)
        db.commit()
        db.refresh(admin)
        _log(db, actor_id, "ADMIN_CREATED", admin, f"Added admin {admin.email}", {"permissions": permissions})
    except HTTPException:
        raise
    except Exception:
        db.rollback()
        raise
    return _admin_row(admin)


@router.put("/admins/{admin_id}")
def update_admin(admin_id: str, payload: AdminUpdateRequest, actor_id: str = Depends(require_super_admin), db: Session = Depends(get_db)):
    target = _editable_target(db, admin_id, actor_id)
    changes = {}
    if payload.name is not None:
        target.name = payload.name.strip() or None
        changes["name"] = target.name
    if payload.permissions is not None:
        target.permissions = clean_permissions(payload.permissions)
        changes["permissions"] = target.permissions
    if payload.is_active is not None:
        target.is_active = payload.is_active
        changes["is_active"] = payload.is_active
    try:
        db.commit()
        _log(db, actor_id, "ADMIN_UPDATED", target, f"Changed access for {target.email}", changes)
    except Exception:
        db.rollback()
        raise
    return _admin_row(target)


@router.post("/admins/{admin_id}/set-password")
def set_admin_password(admin_id: str, payload: AdminSetPasswordRequest, actor_id: str = Depends(require_super_admin), db: Session = Depends(get_db)):
    target = _editable_target(db, admin_id, actor_id)
    _check_new_password(payload.new_password, target.password)
    try:
        target.password = hash_password(payload.new_password)
        db.commit()
        recovery.clear_login_failures(db, target.email)
        _log(db, actor_id, "ADMIN_PASSWORD_SET", target, f"Set a new password for {target.email}")
    except Exception:
        db.rollback()
        raise
    return {"message": "Password set. Share it with them privately; they can change it in Settings."}


@router.delete("/admins/{admin_id}")
def delete_admin(admin_id: str, actor_id: str = Depends(require_super_admin), db: Session = Depends(get_db)):
    target = _editable_target(db, admin_id, actor_id)
    email = target.email
    try:
        _log(db, actor_id, "ADMIN_DELETED", target, f"Removed admin {email}")
        db.delete(target)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return {"message": f"Removed {email}."}
