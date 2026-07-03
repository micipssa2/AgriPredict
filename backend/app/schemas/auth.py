from pydantic import BaseModel, EmailStr, Field, field_validator
from typing import Optional, Literal
import re


# ─── Politique de mot de passe partagée ───
PASSWORD_MIN = 8
PASSWORD_MAX = 72   # bcrypt cap

def _validate_password_strength(v: str) -> str:
    """≥ 8 chars, au moins 1 majuscule, 1 minuscule, 1 chiffre."""
    if v is None:
        raise ValueError("Mot de passe requis")
    if len(v) < PASSWORD_MIN:
        raise ValueError(f"Le mot de passe doit contenir au moins {PASSWORD_MIN} caractères")
    if len(v) > PASSWORD_MAX:
        raise ValueError(f"Le mot de passe ne doit pas dépasser {PASSWORD_MAX} caractères")
    if not re.search(r"[a-z]", v):
        raise ValueError("Le mot de passe doit contenir au moins une lettre minuscule")
    if not re.search(r"[A-Z]", v):
        raise ValueError("Le mot de passe doit contenir au moins une lettre majuscule")
    if not re.search(r"\d", v):
        raise ValueError("Le mot de passe doit contenir au moins un chiffre")
    return v


def _validate_phone(v: str) -> str:
    """Exactement 10 chiffres, commence par 05, 06 ou 07."""
    if not v:
        raise ValueError("Numéro de téléphone requis")
    v = v.strip().replace(" ", "").replace("-", "")
    if not re.fullmatch(r"\d{10}", v):
        raise ValueError("Le numéro doit contenir exactement 10 chiffres")
    if not re.match(r"^0[567]", v):
        raise ValueError("Le numéro doit commencer par 05, 06 ou 07")
    return v


class RegisterIn(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=PASSWORD_MIN, max_length=PASSWORD_MAX)
    password_confirm: str = Field(min_length=PASSWORD_MIN, max_length=PASSWORD_MAX)
    role: Literal["farmer", "researcher"] = Field(
        default="farmer",
        description="farmer ou researcher (l'admin est créé par seed)"
    )
    phone: str = Field(min_length=10, max_length=10)
    institut: Optional[str] = Field(
        default=None, max_length=160,
        description="Nom de l'institut (obligatoire si role=researcher)"
    )

    @field_validator("password")
    @classmethod
    def _check_pwd(cls, v):
        return _validate_password_strength(v)

    @field_validator("password_confirm")
    @classmethod
    def _check_confirm(cls, v, info):
        pwd = info.data.get("password")
        if pwd is not None and v != pwd:
            raise ValueError("Les mots de passe ne correspondent pas")
        return v
    @field_validator("email")
    @classmethod
    def _check_email_domain(cls, v):
        if not str(v).endswith("@agripredict.dz"):
            raise ValueError("L'email doit être un email @agripredict.dz")
        return v
    @field_validator("phone")
    @classmethod
    def _check_phone(cls, v):
        return _validate_phone(v)


class ChangePasswordIn(BaseModel):
    """Changement de mot de passe pour un utilisateur connecté."""
    current_password: str = Field(min_length=1, max_length=PASSWORD_MAX)
    new_password: str = Field(min_length=PASSWORD_MIN, max_length=PASSWORD_MAX)
    new_password_confirm: str = Field(min_length=PASSWORD_MIN, max_length=PASSWORD_MAX)

    @field_validator("new_password")
    @classmethod
    def _check_new(cls, v):
        return _validate_password_strength(v)

    @field_validator("new_password_confirm")
    @classmethod
    def _check_confirm(cls, v, info):
        pwd = info.data.get("new_password")
        if pwd is not None and v != pwd:
            raise ValueError("Les nouveaux mots de passe ne correspondent pas")
        return v


class UpdateMeIn(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    phone:     str = Field(min_length=10, max_length=10)
    institut:  Optional[str] = Field(default=None, max_length=160)

    @field_validator("phone")
    @classmethod
    def _check_phone(cls, v):
        return _validate_phone(v)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    id: int
    email: str
    full_name: str
    is_active: bool
    roles: list[str]
    phone: str
    institut: Optional[str] = None

    # ── Compteurs de crédits v6 ──
    standard_remaining: int = 0
    improved_remaining: int = 0
    prediction_credits: int = 0

    class Config:
        from_attributes = True


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut