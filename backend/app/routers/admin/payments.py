"""
Endpoints administrateur pour la validation des paiements.

Workflow :
  1. L'utilisateur crée une facture (status = pending)
  2. Il paie via CCP/BaridiMob et upload son reçu (ou l'envoie via WhatsApp)
  3. L'admin consulte la liste des factures pending, voit le reçu, et
     soit approuve (→ crédits activés), soit rejette (avec motif).
"""
from pathlib import Path
from typing import Optional
import io
import mimetypes

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse, FileResponse
from sqlalchemy.orm import Session
from sqlalchemy import desc, func

from app.database import get_db
from app.dependencies import require_admin
from app.models.user import User
from app.models.payment import Invoice
from app.schemas.payment import AdminApproveIn, AdminRejectIn
from app.services.credit_service import approve_invoice, reject_invoice
from app.services.invoice_pdf import build_invoice_pdf


router = APIRouter(prefix="/api/admin/payments", tags=["admin"])


def _admin_invoice_dict(inv: Invoice) -> dict:
    u = inv.user
    return {
        "id":         inv.id,
        "reference":  inv.reference,
        "plan_code":  inv.plan_code,
        "plan_name":  inv.plan_name,
        "amount":     float(inv.amount),
        "status":     inv.status,
        "breakdown":  inv.breakdown or [],
        "metadata":   inv.meta or {},
        "receipt_uploaded": bool(inv.receipt_path),
        "admin_note": inv.admin_note,
        "created_at":  inv.created_at.isoformat() if inv.created_at else None,
        "approved_at": inv.approved_at.isoformat() if inv.approved_at else None,
        "user": {
            "id":        u.id,
            "full_name": u.full_name,
            "email":     u.email,
            "phone":     u.phone,
            "standard_remaining": u.standard_remaining or 0,
            "improved_remaining": u.improved_remaining or 0,
            "prediction_credits": u.prediction_credits or 0,
        } if u else None,
    }


# ════════════════════════════════════════════════════════════════════════════
# DASHBOARD STATS PAIEMENTS
# ════════════════════════════════════════════════════════════════════════════
@router.get("/stats")
def payment_stats(db: Session = Depends(get_db),
                  admin: User = Depends(require_admin)):
    pending  = db.query(func.count(Invoice.id)).filter(Invoice.status == "pending").scalar() or 0
    approved = db.query(func.count(Invoice.id)).filter(Invoice.status == "approved").scalar() or 0
    rejected = db.query(func.count(Invoice.id)).filter(Invoice.status == "rejected").scalar() or 0

    # Chiffre d'affaires des factures approuvées
    revenue = (db.query(func.coalesce(func.sum(Invoice.amount), 0))
                 .filter(Invoice.status == "approved").scalar()) or 0

    return {
        "pending":  pending,
        "approved": approved,
        "rejected": rejected,
        "revenue_da": float(revenue),
    }


# ════════════════════════════════════════════════════════════════════════════
# LISTE DES FACTURES (filtre par statut)
# ════════════════════════════════════════════════════════════════════════════
@router.get("")
def list_invoices(
    status: Optional[str] = Query(None, pattern="^(pending|approved|rejected)$"),
    plan:   Optional[str] = Query(None),
    limit:  int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    q = db.query(Invoice).join(User, Invoice.user_id == User.id)
    if status:
        q = q.filter(Invoice.status == status)
    if plan:
        q = q.filter(Invoice.plan_code == plan)
    rows = q.order_by(desc(Invoice.created_at)).limit(limit).all()
    return [_admin_invoice_dict(i) for i in rows]


# ════════════════════════════════════════════════════════════════════════════
# DÉTAIL D'UNE FACTURE
# ════════════════════════════════════════════════════════════════════════════
@router.get("/{invoice_id}")
def get_invoice(invoice_id: int,
                db: Session = Depends(get_db),
                admin: User = Depends(require_admin)):
    inv = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not inv:
        raise HTTPException(404, "Facture introuvable")
    return _admin_invoice_dict(inv)


# ════════════════════════════════════════════════════════════════════════════
# APPROUVER / REJETER
# ════════════════════════════════════════════════════════════════════════════
@router.post("/{invoice_id}/approve")
def approve(invoice_id: int,
            payload: AdminApproveIn,
            db: Session = Depends(get_db),
            admin: User = Depends(require_admin)):
    inv = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not inv:
        raise HTTPException(404, "Facture introuvable")
    return approve_invoice(db, admin, inv, payload.note)


@router.post("/{invoice_id}/reject")
def reject(invoice_id: int,
           payload: AdminRejectIn,
           db: Session = Depends(get_db),
           admin: User = Depends(require_admin)):
    inv = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not inv:
        raise HTTPException(404, "Facture introuvable")
    return reject_invoice(db, admin, inv, payload.note)


# ════════════════════════════════════════════════════════════════════════════
# PDF + REÇU (consultation admin)
# ════════════════════════════════════════════════════════════════════════════
@router.get("/{invoice_id}/pdf")
def admin_invoice_pdf(invoice_id: int,
                      db: Session = Depends(get_db),
                      admin: User = Depends(require_admin)):
    inv = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not inv:
        raise HTTPException(404, "Facture introuvable")
    u = inv.user
    customer = {
        "full_name": u.full_name if u else "—",
        "phone":     u.phone if u else None,
        "email":     u.email if u else None,
    }
    m = inv.meta or {}
    extra: list = []
    if inv.created_at:
        extra.append(("Date d'émission", inv.created_at.strftime("%d/%m/%Y")))
    if m.get("address"):
        extra.append(("Adresse",
                      f"{m.get('address')}, {m.get('commune','')}, "
                      f"{m.get('wilaya','')}"))
    if m.get("surface"):
        extra.append(("Surface", f"{m['surface']} ha"))
    if m.get("crop_type"):
        extra.append(("Type de culture", m["crop_type"]))
    if m.get("latitude") is not None and m.get("longitude") is not None:
        extra.append(("Coordonnées GPS",
                      f"{m['latitude']}, {m['longitude']}"))
    if m.get("maps_url"):
        extra.append(("Itinéraire Google Maps", m["maps_url"]))
    if m.get("distance_km") is not None:
        extra.append(("Distance", f"{m['distance_km']} km"))

    pdf = build_invoice_pdf(
        reference=inv.reference,
        plan_name=inv.plan_name,
        amount=float(inv.amount),
        breakdown=inv.breakdown,
        customer=customer,
        extra_info=extra,
    )
    return StreamingResponse(
        io.BytesIO(pdf), media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{inv.reference}.pdf"'},
    )


@router.get("/{invoice_id}/receipt")
def view_receipt(invoice_id: int,
                 db: Session = Depends(get_db),
                 admin: User = Depends(require_admin)):
    """Sert le reçu uploadé par l'utilisateur (image ou PDF)."""
    inv = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not inv:
        raise HTTPException(404, "Facture introuvable")
    if not inv.receipt_path:
        raise HTTPException(404, "Aucun reçu n'a encore été uploadé")
    p = Path(inv.receipt_path)
    if not p.exists():
        raise HTTPException(404, "Le fichier de reçu est introuvable sur le disque")
    mime, _ = mimetypes.guess_type(p)
    return FileResponse(p, media_type=mime or "application/octet-stream",
                        filename=p.name)
