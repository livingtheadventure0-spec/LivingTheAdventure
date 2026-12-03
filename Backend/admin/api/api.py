from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from database.database import get_db
from logs.service.service import create_user_action_log

from admin.model.model import Admin
from admin.schema.schema import (
    AdminChangePasswordRequest,
    AdminLoginRequest,
    AdminLoginResponse,
)

from admin.service.service import (
    authenticate_admin,
    create_access_token,
    get_current_admin,
    hash_password,
    verify_password,
)

MIN_PASSWORD_LENGTH = 8

router = APIRouter(prefix="/admin", tags=["admin"])


# LOGIN
@router.post("/login", response_model=AdminLoginResponse)
def admin_login(payload: AdminLoginRequest, db: Session = Depends(get_db)):
    try:
        admin = authenticate_admin(db, payload.email, payload.password)

        token = create_access_token({"admin_id": admin.admin_id})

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

        # We may not have a valid admin_id when authentication fails,
        # so don't create a user-action log in that case.

        raise


# PROTECTED TEST ROUTE
@router.get("/me")
def get_admin_me(
    admin_id=Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """The signed-in admin's account (never includes the password)."""
    admin = db.query(Admin).filter(Admin.admin_id == admin_id).first()
    return {
        "admin_id": admin_id,
        "email": admin.email if admin else None,
        "created_at": admin.created_at if admin else None,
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

    new_password = payload.new_password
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
    if verify_password(new_password, admin.password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The new password must be different from the current one.",
        )

    try:
        admin.password = hash_password(new_password)
        create_user_action_log(
            db=db,
            user_id=admin.admin_id,
            action="ADMIN_PASSWORD_CHANGED",
            entity="ADMIN",
            entity_id=str(admin.admin_id),
            description="Admin changed their password",
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    return {"message": "Password changed."}
