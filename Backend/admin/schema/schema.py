from pydantic import BaseModel, EmailStr

class AdminLoginRequest(BaseModel):
    email: EmailStr
    password: str
    # "Remember me": stay signed in on this device for 30 days.
    remember: bool = False


class AdminResponse(BaseModel):
    admin_id: str
    email: str

    class Config:
        from_attributes = True


class AdminLoginResponse(BaseModel):
    access_token: str

class AdminChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


class AdminRecoveryStartRequest(BaseModel):
    channel: str  # "email" or "sms"


class AdminRecoveryVerifyRequest(BaseModel):
    code: str


class AdminRecoveryResetRequest(BaseModel):
    reset_token: str
    email: str
    new_password: str


class AdminCreateRequest(BaseModel):
    email: EmailStr
    name: str | None = None
    password: str
    permissions: list[str] = []


class AdminUpdateRequest(BaseModel):
    name: str | None = None
    permissions: list[str] | None = None
    is_active: bool | None = None


class AdminSetPasswordRequest(BaseModel):
    new_password: str
