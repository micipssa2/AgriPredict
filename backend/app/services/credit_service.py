"""
Service central pour la gestion des crédits utilisateur.

v6A — Compteurs séparés par type de diagnostic :
  - standard_remaining  : crédité par le Plan Standard
  - improved_remaining  : crédité par le Plan Amélioré
  - prediction_credits  : crédité par le Pack prédictions
  - Plan Complet ne crédite rien (seulement un rendez-vous)
"""
from datetime import datetime
from fastapi import HTTPException
from sqlalchemy.orm import Session, lazyload

from app.models.user import User
from app.models.payment import Invoice, Subscription, Appointment
from app.models.business import AuditLog
from app.constants import (
    PREDICTIONS_PER_PACK,
    STANDARD_DIAGNOSTICS,
    IMPROVED_DIAGNOSTICS,
)


# ════════════════════════════════════════════════════════════════════════════
# VÉRIFICATIONS — un par type
# ════════════════════════════════════════════════════════════════════════════
def _is_admin(user: User) -> bool:
    return user.has_role("admin")


def can_predict(user: User) -> bool:
    if _is_admin(user):
        return True
    return (user.prediction_credits or 0) > 0


def can_diagnose_standard(user: User) -> bool:
    if _is_admin(user):
        return True
    return (user.standard_remaining or 0) > 0


def can_diagnose_improved(user: User) -> bool:
    if _is_admin(user):
        return True
    return (user.improved_remaining or 0) > 0


def has_active_complete_appointment(db: Session, user: User) -> bool:
    """
    Le Plan Complet ne donne pas de crédit — il donne droit à un RDV.
    Le diagnostic Complet est saisi par le technicien sur le terrain :
    on autorise l'endpoint si l'utilisateur a au moins un RDV validé
    (issu d'une facture Complet approuvée).
    """
    if _is_admin(user):
        return True
    q = (db.query(Appointment).join(Invoice, Appointment.invoice_id == Invoice.id)
           .filter(Appointment.user_id == user.id,
                   Invoice.plan_code == "complete",
                   Invoice.status == "approved")
           .filter(Appointment.status.in_(
               ["scheduled", "field_visit", "analysis", "completed"]))
           .first())
    return q is not None


# ════════════════════════════════════════════════════════════════════════════
# DÉCRÉMENTS
# ════════════════════════════════════════════════════════════════════════════
def consume_prediction(db: Session, user: User) -> None:
    if _is_admin(user):
        return
    # NB : lazyload(User.roles) désactive le LEFT JOIN sur roles induit par
    # lazy="joined" — sinon PostgreSQL refuse FOR UPDATE sur une OUTER JOIN.
    locked = (
        db.query(User)
        .options(lazyload(User.roles))
        .filter(User.id == user.id)
        .with_for_update()
        .first()
    )
    if (locked.prediction_credits or 0) <= 0:
        raise HTTPException(402, "Crédits prédictions épuisés.")
    locked.prediction_credits -= 1


def consume_standard(db: Session, user: User) -> None:
    if _is_admin(user):
        return
    locked = (
        db.query(User)
        .options(lazyload(User.roles))
        .filter(User.id == user.id)
        .with_for_update()
        .first()
    )
    if (locked.standard_remaining or 0) <= 0:
        raise HTTPException(402, "Diagnostics Standard épuisés.")
    locked.standard_remaining -= 1


def consume_improved(db: Session, user: User) -> None:
    if _is_admin(user):
        return
    locked = (
        db.query(User)
        .options(lazyload(User.roles))
        .filter(User.id == user.id)
        .with_for_update()
        .first()
    )
    if (locked.improved_remaining or 0) <= 0:
        raise HTTPException(402, "Diagnostics Amélioré épuisés.")
    locked.improved_remaining -= 1


def require_complete_appointment(db: Session, user: User) -> None:
    """
    Garde-fou pour l'endpoint /diagnostic/complete/submit :
    n'autorise l'accès que si un RDV Complet est actif.
    """
    if not has_active_complete_appointment(db, user):
        raise HTTPException(
            status_code=402,
            detail="Le diagnostic Complet est réservé aux clients ayant un "
                   "rendez-vous validé (Plan Complet 1000 DA). "
                   "Le travail terrain est réalisé par notre technicien agricole.",
        )


# ════════════════════════════════════════════════════════════════════════════
# APPROBATION D'UNE FACTURE
# ════════════════════════════════════════════════════════════════════════════
def approve_invoice(
    db: Session,
    admin: User,
    invoice: Invoice,
    note: str | None = None,
) -> dict:
    """Approuve une facture et active les crédits/RDV correspondants."""
    if invoice.status != "pending":
        raise HTTPException(
            400, f"Facture déjà traitée (statut : {invoice.status})"
        )

    user = invoice.user
    if not user:
        raise HTTPException(404, "Utilisateur de la facture introuvable")

    standard_added    = 0
    improved_added    = 0
    predictions_added = 0
    appointment_created = None

    if invoice.plan_code == "predictions_pack":
        user.prediction_credits = (user.prediction_credits or 0) + PREDICTIONS_PER_PACK
        predictions_added = PREDICTIONS_PER_PACK

    elif invoice.plan_code == "standard":
        user.standard_remaining = (user.standard_remaining or 0) + STANDARD_DIAGNOSTICS
        standard_added = STANDARD_DIAGNOSTICS

    elif invoice.plan_code == "improved":
        user.improved_remaining = (user.improved_remaining or 0) + IMPROVED_DIAGNOSTICS
        improved_added = IMPROVED_DIAGNOSTICS
        # Plan Amélioré : crée aussi un RDV d'intervention terrain
        m = invoice.meta or {}
        appointment_created = Appointment(
            user_id=user.id, invoice_id=invoice.id,
            status="scheduled",
            wilaya=m.get("wilaya"), commune=m.get("commune"),
            address=m.get("address"), crop_type=None,
            surface=m.get("surface"), issue_description=None,
        )
        db.add(appointment_created)

    elif invoice.plan_code == "complete":
        # Plan Complet : aucun crédit — uniquement un rendez-vous.
        # Le travail terrain est calculé par le technicien hors plateforme.
        m = invoice.meta or {}
        appointment_created = Appointment(
            user_id=user.id, invoice_id=invoice.id,
            status="scheduled",
            wilaya=m.get("wilaya"), commune=m.get("commune"),
            address=m.get("address"), crop_type=m.get("crop_type"),
            surface=m.get("surface"),
            issue_description=m.get("issue_description"),
        )
        db.add(appointment_created)

    else:
        raise HTTPException(400, f"Plan inconnu : {invoice.plan_code}")

    # Trace dans l'historique
    sub = Subscription(
        user_id=user.id, invoice_id=invoice.id,
        plan_code=invoice.plan_code, plan_name=invoice.plan_name,
        diagnostics_granted=standard_added + improved_added,
        predictions_granted=predictions_added,
        status="active", activated_at=datetime.utcnow(),
    )
    db.add(sub)

    invoice.status      = "approved"
    invoice.approved_at = datetime.utcnow()
    if note:
        invoice.admin_note = note

    db.add(AuditLog(
        user_id=admin.id, action="invoice_approved",
        entity="invoice", entity_id=invoice.id,
        details={
            "reference": invoice.reference,
            "amount": float(invoice.amount),
            "standard_added": standard_added,
            "improved_added": improved_added,
            "predictions_added": predictions_added,
            "appointment_created": appointment_created is not None,
            "for_user_id": user.id,
        },
    ))

    db.commit()
    db.refresh(invoice)
    db.refresh(user)

    return {
        "ok": True,
        "invoice_id": invoice.id,
        "status": invoice.status,
        "standard_added":    standard_added,
        "improved_added":    improved_added,
        "predictions_added": predictions_added,
        "user_credits_now": {
            "standard_remaining": user.standard_remaining,
            "improved_remaining": user.improved_remaining,
            "prediction_credits": user.prediction_credits,
        },
        "appointment_id": appointment_created.id if appointment_created else None,
    }


def reject_invoice(
    db: Session, admin: User, invoice: Invoice, note: str
) -> dict:
    """Rejette une facture avec un motif obligatoire."""
    if invoice.status != "pending":
        raise HTTPException(
            400, f"Facture déjà traitée (statut : {invoice.status})"
        )
    invoice.status     = "rejected"
    invoice.admin_note = note
    db.add(AuditLog(
        user_id=admin.id, action="invoice_rejected",
        entity="invoice", entity_id=invoice.id,
        details={"reference": invoice.reference, "reason": note},
    ))
    db.commit()
    return {"ok": True, "invoice_id": invoice.id, "status": "rejected"}
