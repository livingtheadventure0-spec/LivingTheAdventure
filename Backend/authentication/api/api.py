from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.encoders import jsonable_encoder
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from datetime import datetime, timedelta
import secrets

from database.database import get_db

from authentication.model.model import User
from authentication.schema.schema import (
    RequestEmailOTPRequest,
    UpdateUserRequest,
    VerifyEmailOTPRequest,
    SignupCompleteRequest,
    AdminUsersResponse,
)

from authentication.service.service import (
    firebase_auth_dep,
    _send_otp_email,
    get_admin_users,
)

from authentication.service.otp_store import otp_store

from admin.service.access import require_area

from logs.service.service import create_user_action_log

from vendors.partner import partner_name_for

router = APIRouter(prefix="/auth", tags=["auth"])


# ─── Constants ────────────────────────────────────────────────────────────────

OTP_TTL_MINUTES = 10
OTP_MAX_ATTEMPTS = 20
OTP_RESEND_COOLDOWN_SEC = 60

EMAIL_TAKEN = "This email address is already associated with another account"


# ─── Signup ───────────────────────────────────────────────────────────────────


@router.post("/signup/complete")
def signup_complete(
    payload: SignupCompleteRequest,
    decoded=Depends(firebase_auth_dep),
    db: Session = Depends(get_db),
):
    phone = decoded.get("phone_number")

    if payload.gender not in {"Male", "Female", "Other", "Prefer not to say"}:
        raise HTTPException(status_code=422, detail="Choose a valid gender option")

    existing = db.query(User).filter(User.phone == phone).first()

    if existing:
        raise HTTPException(
            status_code=409,
            detail="User already exists",
        )

    existing_email = db.query(User).filter(
        User.email == str(payload.email).strip().lower()
    ).first()
    if existing_email:
        raise HTTPException(
            status_code=409,
            detail=EMAIL_TAKEN,
        )

    try:
        user = User(
            phone=phone,
            first_name=payload.first_name.strip(),
            last_name=payload.last_name.strip(),
            email=str(payload.email).strip().lower(),
            gender=payload.gender,
            is_verified=True,
        )

        db.add(user)
        db.commit()
        db.refresh(user)

        create_user_action_log(
            db=db,
            user_id=user.user_id,
            action="USER_SIGNUP",
            entity="USER",
            entity_id=str(user.user_id),
            description="User account was created successfully",
        )

        return user

    except Exception:
        db.rollback()

        # No user_id may exist if creation itself failed,
        # so we don't create a user-action log here.

        raise


# ─── Firebase Verify ──────────────────────────────────────────────────────────


@router.post("/firebase/verify")
def firebase_verify(
    decoded=Depends(firebase_auth_dep),
    db: Session = Depends(get_db),
):
    phone = decoded.get("phone_number")

    user = db.query(User).filter(User.phone == phone).first()

    if user:

        create_user_action_log(
            db=db,
            user_id=user.user_id,
            action="USER_LOGIN",
            entity="USER",
            entity_id=str(user.user_id),
            description="User logged in successfully",
        )

        return {
            "status": "LOGIN",
            "user": user,
            "partner_name": partner_name_for(db, phone),  # a travel partner opens their dashboard
        }

    return {
        "status": "SIGNUP_REQUIRED",
        "phone": phone,
        "partner_name": partner_name_for(db, phone),
    }


# ─── Get Current User ─────────────────────────────────────────────────────────


@router.get("/me")
def get_me(
    decoded=Depends(firebase_auth_dep),
    db: Session = Depends(get_db),
):
    phone = decoded.get("phone_number")

    user = db.query(User).filter(User.phone == phone).first()

    if not user:
        return None

    # partner_name: the travel partner with this phone number, None for customers
    return {**jsonable_encoder(user), "partner_name": partner_name_for(db, phone)}


# ─── Update Current User ──────────────────────────────────────────────────────


@router.put("/me")
def update_me(
    payload: UpdateUserRequest,
    decoded=Depends(firebase_auth_dep),
    db: Session = Depends(get_db),
):
    phone = decoded.get("phone_number")

    user = db.query(User).filter(User.phone == phone).first()

    if not user:
        raise HTTPException(
            status_code=404,
            detail="User not found",
        )

    email = str(payload.email).strip().lower() if payload.email is not None else None
    if email and db.query(User).filter(
        User.email == email, User.user_id != user.user_id
    ).first():
        raise HTTPException(status_code=409, detail=EMAIL_TAKEN)

    try:
        if payload.first_name is not None:
            user.first_name = payload.first_name

        if payload.last_name is not None:
            user.last_name = payload.last_name

        if email is not None:
            user.email = email

        if payload.gender is not None:
            if payload.gender not in {"Male", "Female", "Other", "Prefer not to say"}:
                raise HTTPException(status_code=422, detail="Choose a valid gender option")
            user.gender = payload.gender

        db.commit()
        db.refresh(user)

        create_user_action_log(
            db=db,
            user_id=user.user_id,
            action="USER_PROFILE_UPDATED",
            entity="USER",
            entity_id=str(user.user_id),
            description="User profile was updated successfully",
        )

        return user

    except IntegrityError:
        # Someone else took the email between the check above and the save.
        db.rollback()
        raise HTTPException(status_code=409, detail=EMAIL_TAKEN)

    except Exception:
        db.rollback()

        create_user_action_log(
            db=db,
            user_id=user.user_id,
            action="USER_PROFILE_UPDATED",
            entity="USER",
            entity_id=str(user.user_id),
            description="Failed to update user profile",
        )

        raise


# ─── Admin: Get Users ─────────────────────────────────────────────────────────


@router.get(
    "/users",
    response_model=AdminUsersResponse,
)
def read_users(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    search: str | None = None,
    active: bool | None = None,
    verified: bool | None = None,
    booked: bool | None = None,
    db: Session = Depends(get_db),
    admin_id: str = Depends(require_area("customers")),
):
    return get_admin_users(
        db=db,
        page=page,
        limit=limit,
        search=search,
        active=active,
        verified=verified,
        booked=booked,
    )
