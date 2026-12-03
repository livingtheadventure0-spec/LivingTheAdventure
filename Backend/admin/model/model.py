import uuid
from sqlalchemy import JSON, Boolean, Column, Integer, String, DateTime
from sqlalchemy.sql import func
from database.database import Base

class Admin(Base):
    __tablename__ = "admins"

    id = Column(Integer, primary_key=True, index=True)
    admin_id = Column(String, unique=True, default=lambda: str(uuid.uuid4()))

    email = Column(String, unique=True, nullable=False)
    password = Column(String, nullable=False)
    name = Column(String, nullable=True)

    # "super_admin" (exactly one: controls everything, including other admins)
    # or "admin" (only the areas listed in `permissions`).
    role = Column(String, nullable=False, default="admin", server_default="admin")
    permissions = Column(JSON, nullable=True)
    is_active = Column(Boolean, nullable=False, default=True, server_default="true")

    created_at = Column(DateTime(timezone=True), server_default=func.now())

class AdminRecoveryCode(Base):
    """One "forgot password" request. The code itself is never stored, only a keyed hash."""

    __tablename__ = "admin_recovery_codes"

    id = Column(Integer, primary_key=True, index=True)
    channel = Column(String, nullable=False)  # "email" or "sms"
    code_hash = Column(String, nullable=True)  # empty for SMS (Twilio Verify keeps the code)
    attempts = Column(Integer, nullable=False, default=0)
    verified_at = Column(DateTime(timezone=True), nullable=True)
    reset_done_at = Column(DateTime(timezone=True), nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    requested_ip = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)


class AdminLoginFailure(Base):
    """A failed admin sign-in, used to pause sign-in after too many wrong passwords."""

    __tablename__ = "admin_login_failures"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, nullable=False, index=True)
    ip = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)
