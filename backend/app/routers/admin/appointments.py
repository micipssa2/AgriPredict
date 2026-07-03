"""
Endpoints administrateur pour la gestion des rendez-vous (Plan Amélioré et Complet).

Workflow possible (status) :
    scheduled → field_visit → analysis → completed
                                    ↘ cancelled
"""
from typing import Optional
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import desc

from app.database import get_db
from app.dependencies import require_admin
from app.models.user import User
from app.models.payment import Appointment, Invoice
from app.models.business import AuditLog
from app.schemas.payment import AppointmentUpdateIn

router = APIRouter(prefix="/api/admin/appointments", tags=["admin"])


def _appointment_dict(a: Appointment) -> dict:
    u = a.user
    inv = a.invoice
    return {
        "id":         a.id,
        "invoice_id": a.invoice_id,
        "invoice_ref": inv.reference if inv else None,
        "plan_code":  inv.plan_code if inv else None,
        "status":     a.status,
        "appointment_date": (a.appointment_date.isoformat()
                             if a.appointment_date else None),
        "wilaya":     a.wilaya,
        "commune":    a.commune,
        "address":    a.address,
        "crop_type":  a.crop_type,
        "surface":    a.surface,
        "issue_description": a.issue_description,
        "admin_note": a.admin_note,
        "created_at": a.created_at.isoformat() if a.created_at else None,
        "user": {
            "id":        u.id,
            "full_name": u.full_name,
            "email":     u.email,
            "phone":     u.phone,
        } if u else None,
    }


# ════════════════════════════════════════════════════════════════════════════
# LISTE
# ════════════════════════════════════════════════════════════════════════════
@router.get("")
def list_appointments(
    status: Optional[str] = Query(None,
        pattern="^(scheduled|field_visit|analysis|completed|cancelled)$"),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    q = db.query(Appointment).join(User, Appointment.user_id == User.id)
    if status:
        q = q.filter(Appointment.status == status)
    rows = q.order_by(desc(Appointment.created_at)).all()
    return [_appointment_dict(a) for a in rows]


# ════════════════════════════════════════════════════════════════════════════
# DÉTAIL
# ════════════════════════════════════════════════════════════════════════════
@router.get("/{appointment_id}")
def get_appointment(appointment_id: int,
                    db: Session = Depends(get_db),
                    admin: User = Depends(require_admin)):
    a = db.query(Appointment).filter(Appointment.id == appointment_id).first()
    if not a:
        raise HTTPException(404, "Rendez-vous introuvable")
    return _appointment_dict(a)


# ════════════════════════════════════════════════════════════════════════════
# MISE À JOUR (statut, date, note)
# ════════════════════════════════════════════════════════════════════════════
@router.patch("/{appointment_id}")
def update_appointment(appointment_id: int,
                       payload: AppointmentUpdateIn,
                       db: Session = Depends(get_db),
                       admin: User = Depends(require_admin)):
    a = db.query(Appointment).filter(Appointment.id == appointment_id).first()
    if not a:
        raise HTTPException(404, "Rendez-vous introuvable")

    changes = {}
    if payload.status is not None and payload.status != a.status:
        changes["status_from"] = a.status
        changes["status_to"]   = payload.status
        a.status = payload.status

    if payload.appointment_date is not None:
        a.appointment_date = payload.appointment_date
        changes["appointment_date"] = payload.appointment_date.isoformat()

    if payload.admin_note is not None:
        a.admin_note = payload.admin_note
        changes["note"] = payload.admin_note

    if changes:
        db.add(AuditLog(
            user_id=admin.id,
            action="appointment_updated",
            entity="appointment",
            entity_id=a.id,
            details=changes,
        ))
        db.commit()
        db.refresh(a)

    return _appointment_dict(a)


# ════════════════════════════════════════════════════════════════════════════
# SUPPRESSION D'UN RDV
# ════════════════════════════════════════════════════════════════════════════
@router.delete("/{appointment_id}")
def delete_appointment(appointment_id: int,
                       db: Session = Depends(get_db),
                       admin: User = Depends(require_admin)):
    """Supprime un rendez-vous individuel."""
    a = db.query(Appointment).filter(Appointment.id == appointment_id).first()
    if not a:
        raise HTTPException(404, "Rendez-vous introuvable")

    db.add(AuditLog(
        user_id=admin.id, action="appointment_deleted",
        entity="appointment", entity_id=a.id,
        details={"status": a.status, "user_id": a.user_id,
                 "wilaya": a.wilaya, "address": a.address},
    ))
    db.delete(a); db.commit()
    return {"ok": True, "deleted": appointment_id}


@router.delete("")
def delete_completed(db: Session = Depends(get_db),
                     admin: User = Depends(require_admin)):
    """
    Suppression en masse des RDV terminés ou annulés
    (status 'completed' ou 'cancelled').
    """
    rows = db.query(Appointment).filter(
        Appointment.status.in_(["completed", "cancelled"])
    ).all()
    n = len(rows)
    for a in rows:
        db.delete(a)

    db.add(AuditLog(
        user_id=admin.id, action="appointments_purge_completed",
        entity="appointment", entity_id=None,
        details={"count": n},
    ))
    db.commit()
    return {"ok": True, "deleted_count": n}
