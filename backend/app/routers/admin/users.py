"""Admin — CRUD complet des utilisateurs"""
from typing import Optional
from pydantic import BaseModel, EmailStr, Field
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import or_

from app.database import get_db
from app.dependencies import require_admin
from app.models.user import User, Role, user_roles
from app.models.business import (
    Parcelle, DiagnosticReport, PredictionLog, AuditLog,
)
from app.services.auth_service import hash_password

router = APIRouter(prefix="/api/admin/users", tags=["admin"])


# ════════════════ SCHEMAS ════════════════

class UserCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=8, max_length=72)
    roles: list[str] = Field(default=["farmer"])
    phone: Optional[str] = None


class UserUpdate(BaseModel):
    full_name: Optional[str] = None
    email: Optional[EmailStr] = None
    is_active: Optional[bool] = None
    roles: Optional[list[str]] = None
    phone: Optional[str] = None


class PasswordReset(BaseModel):
    new_password: str = Field(min_length=8, max_length=72)


def _user_dict(u: User) -> dict:
    return {
        "id":                 u.id,
        "email":              u.email,
        "full_name":          u.full_name,
        "is_active":          u.is_active,
        "phone":              u.phone,
        "roles":              u.role_names,
        "standard_remaining": u.standard_remaining or 0,
        "improved_remaining": u.improved_remaining or 0,
        "prediction_credits": u.prediction_credits or 0,
        "created_at":         u.created_at.isoformat() if u.created_at else None,
        "updated_at":         u.updated_at.isoformat() if u.updated_at else None,
    }


# ════════════════ LIST ════════════════

@router.get("")
def list_users(
    q:         Optional[str]  = Query(None),
    role:      Optional[str]  = Query(None),
    is_active: Optional[bool] = Query(None),
    skip:      int = Query(0,  ge=0),
    limit:     int = Query(50, ge=1, le=200),
    db:    Session = Depends(get_db),
    admin: User    = Depends(require_admin),
):
    query = db.query(User)

    if q:
        like = f"%{q}%"
        query = query.filter(or_(User.email.ilike(like), User.full_name.ilike(like)))

    if is_active is not None:
        query = query.filter(User.is_active == is_active)

    # Filtre role en SQL via jointure (évite la pagination fausse)
    if role:
        role_obj = db.query(Role).filter(Role.name == role).first()
        if not role_obj:
            return {"total": 0, "skip": skip, "limit": limit, "items": []}
        query = query.join(
            user_roles,
            (user_roles.c.user_id == User.id) & (user_roles.c.role_id == role_obj.id),
        )

    # Le total est calculé APRÈS tous les filtres SQL (role inclus)
    total = query.count()
    users = query.order_by(User.created_at.desc()).offset(skip).limit(limit).all()

    return {
        "total": total,
        "skip":  skip,
        "limit": limit,
        "items": [_user_dict(u) for u in users],
    }


# ════════════════ CREATE ════════════════

@router.post("")
def create_user(
    payload: UserCreate,
    db:    Session = Depends(get_db),
    admin: User    = Depends(require_admin),
):
    if db.query(User).filter(User.email == payload.email).first():
        raise HTTPException(400, "Email déjà utilisé")

    roles_obj = db.query(Role).filter(Role.name.in_(payload.roles)).all()
    if len(roles_obj) != len(payload.roles):
        raise HTTPException(400, f"Rôles invalides : {payload.roles}")

    u = User(
        email=payload.email,
        full_name=payload.full_name,
        hashed_password=hash_password(payload.password),
        is_active=True,
        phone=payload.phone,
    )
    u.roles = roles_obj
    db.add(u); db.flush()

    db.add(AuditLog(
        user_id=admin.id, action="user.create",
        entity="user", entity_id=u.id,
        details={"email": u.email, "roles": payload.roles},
    ))
    db.commit(); db.refresh(u)
    return _user_dict(u)


# ════════════════ GET ONE ════════════════

@router.get("/{user_id}")
def get_user(
    user_id: int,
    db:    Session = Depends(get_db),
    admin: User    = Depends(require_admin),
):
    u = db.query(User).filter(User.id == user_id).first()
    if not u:
        raise HTTPException(404, "Utilisateur introuvable")
    return _user_dict(u)


# ════════════════ UPDATE ════════════════

@router.put("/{user_id}")
def update_user(
    user_id: int,
    payload: UserUpdate,
    db:    Session = Depends(get_db),
    admin: User    = Depends(require_admin),
):
    u = db.query(User).filter(User.id == user_id).first()
    if not u:
        raise HTTPException(404, "Utilisateur introuvable")

    changes: dict = {}

    if payload.full_name and payload.full_name != u.full_name:
        u.full_name = payload.full_name
        changes["full_name"] = payload.full_name

    if payload.email and payload.email != u.email:
        if db.query(User).filter(User.email == payload.email, User.id != u.id).first():
            raise HTTPException(400, "Email déjà utilisé")
        u.email = payload.email
        changes["email"] = payload.email

    if payload.is_active is not None:
        u.is_active = payload.is_active
        changes["is_active"] = payload.is_active

    if payload.phone is not None:
        u.phone = payload.phone
        changes["phone"] = payload.phone

    if payload.roles is not None:
        roles_obj = db.query(Role).filter(Role.name.in_(payload.roles)).all()
        if len(roles_obj) != len(payload.roles):
            raise HTTPException(400, "Rôles invalides")
        u.roles = roles_obj
        changes["roles"] = payload.roles

    db.add(AuditLog(
        user_id=admin.id, action="user.update",
        entity="user", entity_id=u.id, details=changes,
    ))
    db.commit(); db.refresh(u)
    return _user_dict(u)


# ════════════════ RESET PASSWORD ════════════════

@router.post("/{user_id}/reset-password")
def reset_password(
    user_id: int,
    payload: PasswordReset,
    db:    Session = Depends(get_db),
    admin: User    = Depends(require_admin),
):
    u = db.query(User).filter(User.id == user_id).first()
    if not u:
        raise HTTPException(404, "Utilisateur introuvable")
    u.hashed_password = hash_password(payload.new_password)
    db.add(AuditLog(
        user_id=admin.id, action="user.reset_password",
        entity="user", entity_id=u.id,
    ))
    db.commit()
    return {"reset": True, "user_id": u.id, "email": u.email}


# ════════════════ DELETE ════════════════

@router.delete("/{user_id}")
def delete_user(
    user_id: int,
    db:    Session = Depends(get_db),
    admin: User    = Depends(require_admin),
):
    if user_id == admin.id:
        raise HTTPException(400, "Impossible de supprimer son propre compte")
    u = db.query(User).filter(User.id == user_id).first()
    if not u:
        raise HTTPException(404, "Utilisateur introuvable")

    user_email = u.email
    user_name  = u.full_name

    # Supprimer les données métier liées
    db.query(PredictionLog).filter(PredictionLog.user_id == u.id)\
      .delete(synchronize_session=False)
    db.query(DiagnosticReport).filter(DiagnosticReport.user_id == u.id)\
      .delete(synchronize_session=False)
    db.query(Parcelle).filter(Parcelle.user_id == u.id)\
      .delete(synchronize_session=False)

    # Détacher les audit logs (préserver l'historique)
    db.query(AuditLog).filter(AuditLog.user_id == u.id)\
      .update({"user_id": None}, synchronize_session=False)

    db.add(AuditLog(
        user_id=admin.id, action="user.delete",
        entity="user", entity_id=u.id,
        details={"email": user_email, "name": user_name},
    ))
    db.delete(u)
    db.commit()
    return {"deleted": True, "user_id": user_id}


# ════════════════ ROLES ════════════════

@router.get("/roles/all")
def list_roles(db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    roles = db.query(Role).all()
    return [{"id": r.id, "name": r.name, "description": r.description} for r in roles]
