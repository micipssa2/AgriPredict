"""Authentification — login, register, me, change-password.

Sécurité :
- Mots de passe hashés bcrypt
- Politique de mot de passe forte (validée côté schema Pydantic)
- Confirmation de mot de passe à l'inscription
- Endpoint dédié pour changer son mot de passe (re-vérifie l'ancien)
- Anti brute-force basique : compteur d'échecs en mémoire par IP/email,
  petite pause exponentielle après plusieurs échecs successifs.
"""
import asyncio
import time
from collections import defaultdict
from typing import Tuple

from fastapi import APIRouter, Depends, HTTPException, status, Request
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User, Role
from app.dependencies import get_current_user
from app.schemas.auth import (
    RegisterIn, LoginIn, UserOut, TokenOut, UpdateMeIn, ChangePasswordIn,
)
from app.services.auth_service import hash_password, verify_password, create_access_token
from app.constants import FREE_DIAGNOSTICS_ON_SIGNUP

router = APIRouter(prefix="/api/auth", tags=["auth"])


# ════════════════════════════════════════════════════════════════════════════
# Anti brute-force basique (en RAM, suffit pour la soutenance)
# Pour la production : remplacer par Redis + fastapi-limiter.
# ════════════════════════════════════════════════════════════════════════════

# clé : (ip, email)  →  (nb_échecs_consécutifs, timestamp_dernier_échec)
_failed_attempts: dict[Tuple[str, str], Tuple[int, float]] = defaultdict(lambda: (0, 0.0))

# Au bout de 5 échecs consécutifs : pause de 2^(n-5) secondes (max 30s)
_LOCKOUT_THRESHOLD = 5
_LOCKOUT_MAX_SECONDS = 30


def _client_ip(request: Request) -> str:
    """Tente d'identifier le client (proxy-aware basique)."""
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


async def _throttle_if_needed(ip: str, email: str):
    """Si trop d'échecs récents, applique une petite pause."""
    n, _ = _failed_attempts[(ip, email)]
    if n >= _LOCKOUT_THRESHOLD:
        delay = min(2 ** (n - _LOCKOUT_THRESHOLD), _LOCKOUT_MAX_SECONDS)
        await asyncio.sleep(delay)


def _register_failure(ip: str, email: str):
    n, _ = _failed_attempts[(ip, email)]
    _failed_attempts[(ip, email)] = (n + 1, time.time())


def _reset_failures(ip: str, email: str):
    if (ip, email) in _failed_attempts:
        del _failed_attempts[(ip, email)]


# ════════════════════════════════════════════════════════════════════════════
# Helpers
# ════════════════════════════════════════════════════════════════════════════

def _to_user_out(u: User) -> UserOut:
    return UserOut(
        id=u.id, email=u.email, full_name=u.full_name,
        is_active=u.is_active,
        roles=u.role_names,
        phone=u.phone,
        institut=u.institut,
        standard_remaining=u.standard_remaining or 0,
        improved_remaining=u.improved_remaining or 0,
        prediction_credits=u.prediction_credits or 0,
    )


# ════════════════════════════════════════════════════════════════════════════
# Endpoints
# ════════════════════════════════════════════════════════════════════════════

@router.post("/register", response_model=TokenOut)
def register(payload: RegisterIn, db: Session = Depends(get_db)):
    # L'unicité de l'email est gérée par le schema Pydantic + ici en métier
    if db.query(User).filter(User.email == payload.email).first():
        raise HTTPException(400, "Cet email est déjà utilisé")

    if payload.role not in ("farmer", "researcher"):
        raise HTTPException(
            400,
            "Inscription publique réservée aux rôles 'farmer' et 'researcher'.",
        )
    if payload.role == "researcher" and not (payload.institut and payload.institut.strip()):
        raise HTTPException(400, "Le champ 'institut' est obligatoire pour un chercheur")

    role = db.query(Role).filter(Role.name == payload.role).first()
    if not role:
        raise HTTPException(500, f"Rôle '{payload.role}' introuvable. Lance scripts/seed.py")

    free_standard = FREE_DIAGNOSTICS_ON_SIGNUP if payload.role == "farmer" else 0

    user = User(
        email=payload.email,
        full_name=payload.full_name.strip(),
        hashed_password=hash_password(payload.password),
        is_active=True,
        phone=(payload.phone or "").strip() or None,
        institut=(payload.institut or "").strip() if payload.role == "researcher" else None,
        standard_remaining=free_standard,
        improved_remaining=0,
        prediction_credits=0,
    )
    user.roles = [role]
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token(user.id)
    return TokenOut(access_token=token, user=_to_user_out(user))


@router.post("/login", response_model=TokenOut)
async def login(payload: LoginIn, request: Request, db: Session = Depends(get_db)):
    ip = _client_ip(request)
    email_key = payload.email.lower().strip()

    # Anti brute-force : pause si trop d'échecs récents
    await _throttle_if_needed(ip, email_key)

    user = db.query(User).filter(User.email == payload.email).first()
    if not user or not verify_password(payload.password, user.hashed_password):
        _register_failure(ip, email_key)
        # Message générique (ne révèle pas si c'est l'email ou le mdp qui est faux)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Email ou mot de passe incorrect")

    if not user.is_active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Compte désactivé. Contactez l'administrateur.")

    # Succès → on efface le compteur d'échecs
    _reset_failures(ip, email_key)

    token = create_access_token(user.id)
    return TokenOut(access_token=token, user=_to_user_out(user))


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return _to_user_out(user)


@router.patch("/me", response_model=UserOut)
def update_me(
    payload: UpdateMeIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Mise à jour du profil (sans le mot de passe — voir /change-password)."""
    if payload.full_name is not None:
        nn = payload.full_name.strip()
        if nn:
            user.full_name = nn
    if payload.phone is not None:
        user.phone = payload.phone.strip() or None
    if payload.institut is not None and user.has_role("researcher"):
        user.institut = payload.institut.strip() or None
    db.commit()
    db.refresh(user)
    return _to_user_out(user)


@router.post("/change-password")
def change_password(
    payload: ChangePasswordIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Change le mot de passe d'un utilisateur connecté.
    Re-vérifie l'ancien mot de passe pour éviter qu'un attaquant qui aurait
    volé le token de session puisse prendre possession du compte.
    """
    if not verify_password(payload.current_password, user.hashed_password):
        raise HTTPException(401, "Mot de passe actuel incorrect")
    if payload.current_password == payload.new_password:
        raise HTTPException(400, "Le nouveau mot de passe doit être différent de l'ancien")
    user.hashed_password = hash_password(payload.new_password)
    db.commit()
    return {"ok": True, "message": "Mot de passe modifié avec succès"}
