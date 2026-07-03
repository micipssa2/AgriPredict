"""Dépendances FastAPI pour l'auth et les guards de rôle"""
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.user import User
from app.services.auth_service import decode_token

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)


def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    if not token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Non authentifié")
    user_id = decode_token(token)
    if user_id is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token invalide ou expiré")
    user = db.query(User).filter(User.id == user_id).first()
    if not user or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Compte inactif ou supprimé")
    return user


def _require_role(role: str):
    def dep(user: User = Depends(get_current_user)) -> User:
        if not user.has_role(role) and not user.has_role("admin"):
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"Rôle {role} requis")
        return user
    return dep


require_admin      = _require_role("admin")
require_farmer     = _require_role("farmer")
require_researcher = _require_role("researcher")   # NEW