"""
Endpoints utilisateur pour le paiement (v6A).
"""
from pathlib import Path
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from sqlalchemy import desc
import io

from app.database import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.models.payment import Invoice, Appointment
from app.schemas.payment import (
    ImprovedQuoteIn, ImprovedInvoiceIn, CompleteInvoiceIn,
)
from app.services.payment_service import (
    generate_invoice_reference, distance_from_base_km, compute_improved_quote,
)
from app.services.invoice_pdf import build_invoice_pdf, google_maps_url
from app.constants import (
    PRICE_PREDICTIONS_PACK, PREDICTIONS_PER_PACK,
    PRICE_STANDARD, STANDARD_DIAGNOSTICS, IMPROVED_DIAGNOSTICS,
    PRICE_COMPLETE,
    PLAN_CODES,
    COMPANY_NAME, COMPANY_PHONE, COMPANY_WHATSAPP, COMPANY_WHATSAPP_DIGITS,
    COMPANY_CCP, COMPANY_BARIDIMOB,
)

router = APIRouter(prefix="/api/payments", tags=["payments"])

RECEIPTS_DIR = Path(__file__).resolve().parent.parent / "data" / "receipts"
RECEIPTS_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_RECEIPT_TYPES = {
    "image/jpeg", "image/jpg", "image/png", "image/webp", "application/pdf"
}
MAX_RECEIPT_SIZE = 5 * 1024 * 1024


def _invoice_to_dict(inv: Invoice) -> dict:
    return {
        "id":          inv.id,
        "reference":   inv.reference,
        "plan_code":   inv.plan_code,
        "plan_name":   inv.plan_name,
        "amount":      float(inv.amount),
        "status":      inv.status,
        "breakdown":   inv.breakdown or [],
        "metadata":    inv.meta or {},
        "receipt_uploaded": bool(inv.receipt_path),
        "admin_note":  inv.admin_note,
        "created_at":  inv.created_at.isoformat() if inv.created_at else None,
        "approved_at": inv.approved_at.isoformat() if inv.approved_at else None,
    }


def _get_my_invoice(db: Session, user: User, invoice_id: int) -> Invoice:
    inv = (db.query(Invoice)
             .filter(Invoice.id == invoice_id, Invoice.user_id == user.id)
             .first())
    if not inv:
        raise HTTPException(404, "Facture introuvable")
    return inv


# ════════════════════════════════════════════════════════════════════════════
@router.get("/me")
def my_credits(db: Session = Depends(get_db),
               user: User = Depends(get_current_user)):
    """Solde des 3 compteurs + factures pending + infos paiement."""
    from app.services.credit_service import has_active_complete_appointment
    pending = (
        db.query(Invoice)
        .filter(Invoice.user_id == user.id, Invoice.status == "pending")
        .order_by(desc(Invoice.created_at))
        .all()
    )
    is_admin = user.has_role("admin")
    return {
        "user_id": user.id,
        "is_admin": is_admin,
        "credits": {
            "standard_remaining": user.standard_remaining or 0,
            "improved_remaining": user.improved_remaining or 0,
            "prediction_credits": user.prediction_credits or 0,
        },
        # Exposé séparément pour le gating frontend Plan Complet
        "has_complete_appointment": is_admin or has_active_complete_appointment(db, user),
        "pending_invoices": [_invoice_to_dict(i) for i in pending],
        "company": {
            "name": COMPANY_NAME,
            "phone": COMPANY_PHONE,
            "whatsapp": COMPANY_WHATSAPP,
            "whatsapp_link": f"https://wa.me/{COMPANY_WHATSAPP_DIGITS}",
            "ccp": COMPANY_CCP,
            "baridimob": COMPANY_BARIDIMOB,
        },
    }


@router.get("/plans")
def list_plans():
    return {
        "plans": [
            {
                "code": "predictions_pack",
                "name": PLAN_CODES["predictions_pack"],
                "price_da": PRICE_PREDICTIONS_PACK,
                "price_label": f"{PRICE_PREDICTIONS_PACK} DA",
                "description": f"{PREDICTIONS_PER_PACK} prédictions supplémentaires",
                "features": [
                    f"{PREDICTIONS_PER_PACK} crédits prédictions ML",
                    "Crédits permanents — pas d'expiration",
                ],
            },
            {
                "code": "standard",
                "name": PLAN_CODES["standard"],
                "price_da": PRICE_STANDARD,
                "price_label": f"{PRICE_STANDARD} DA",
                "description": f"{STANDARD_DIAGNOSTICS} diagnostics Standard",
                "features": [
                    f"{STANDARD_DIAGNOSTICS} diagnostics Standard",
                    "Climat + sol depuis satilite",
                    "Recommandations automatiques",
                ],
            },
            {
                "code": "improved",
                "name": PLAN_CODES["improved"],
                "price_da": None,
                "price_label": "Variable selon distance",
                "description": f"{IMPROVED_DIAGNOSTICS} diagnostics Amélioré + visite terrain",
                "features": [
                    f"{IMPROVED_DIAGNOSTICS} diagnostics Amélioré",
                    "Déplacement et collecte terrain",
                    "Recommandations automatique",
                    "Rendez-vous planifié automatiquement",
                ],
            },
            {
                "code": "complete",
                "name": PLAN_CODES["complete"],
                "price_da": PRICE_COMPLETE,
                "price_label": f"{PRICE_COMPLETE} DA",
                "description": "Prise de rendez-vous — travail facturé sur devis",
                "features": [
                    "Frais de prise de rendez-vous",
                    "Visite du technicien agricole",
                    "Travail terrain calculé sur place (paiement hors plateforme)",
                ],
            },
        ]
    }


# ════════════════════════════════════════════════════════════════════════════
@router.post("/predictions")
def buy_predictions(db: Session = Depends(get_db),
                    user: User = Depends(get_current_user)):
    inv = Invoice(
        user_id=user.id, reference=generate_invoice_reference(db),
        plan_code="predictions_pack", plan_name=PLAN_CODES["predictions_pack"],
        amount=PRICE_PREDICTIONS_PACK,
        breakdown=[{"label": f"{PREDICTIONS_PER_PACK} crédits prédictions",
                    "amount": PRICE_PREDICTIONS_PACK}],
        status="pending", meta={},
    )
    db.add(inv); db.commit(); db.refresh(inv)
    return _invoice_to_dict(inv)


@router.post("/standard")
def buy_standard(db: Session = Depends(get_db),
                 user: User = Depends(get_current_user)):
    inv = Invoice(
        user_id=user.id, reference=generate_invoice_reference(db),
        plan_code="standard", plan_name=PLAN_CODES["standard"],
        amount=PRICE_STANDARD,
        breakdown=[{"label": f"{STANDARD_DIAGNOSTICS} diagnostics Standard IA",
                    "amount": PRICE_STANDARD}],
        status="pending", meta={},
    )
    db.add(inv); db.commit(); db.refresh(inv)
    return _invoice_to_dict(inv)


@router.post("/improved/quote")
def quote_improved(payload: ImprovedQuoteIn,
                   user: User = Depends(get_current_user)):
    distance = distance_from_base_km(payload.latitude, payload.longitude)
    return compute_improved_quote(distance)


@router.post("/improved")
def buy_improved(payload: ImprovedInvoiceIn,
                 db: Session = Depends(get_db),
                 user: User = Depends(get_current_user)):
    distance = distance_from_base_km(payload.latitude, payload.longitude)
    q = compute_improved_quote(distance)

    inv = Invoice(
        user_id=user.id, reference=generate_invoice_reference(db),
        plan_code="improved", plan_name=PLAN_CODES["improved"],
        amount=q["total"], breakdown=q["breakdown"], status="pending",
        meta={
            "wilaya":      payload.wilaya,
            "commune":     payload.commune,
            "address":     payload.address,
            "surface":     payload.surface,
            "phone":       payload.phone,
            "latitude":    payload.latitude,
            "longitude":   payload.longitude,
            "distance_km": q["distance_km"],
            # Lien Google Maps prêt à cliquer
            "maps_url":    google_maps_url(payload.latitude, payload.longitude),
        },
    )
    db.add(inv); db.commit(); db.refresh(inv)
    return _invoice_to_dict(inv)


@router.post("/complete")
def buy_complete(payload: CompleteInvoiceIn,
                 db: Session = Depends(get_db),
                 user: User = Depends(get_current_user)):
    meta = {
        "full_name":         payload.full_name,
        "phone":             payload.phone,
        "wilaya":            payload.wilaya,
        "commune":           payload.commune,
        "address":           payload.address,
        "crop_type":         payload.crop_type,
        "surface":           payload.surface,
        "issue_description": payload.issue_description,
    }
    # Coordonnées GPS (optionnelles — pré-remplies depuis la parcelle)
    if payload.latitude is not None and payload.longitude is not None:
        meta["latitude"]  = payload.latitude
        meta["longitude"] = payload.longitude
        meta["maps_url"]  = google_maps_url(payload.latitude, payload.longitude)

    inv = Invoice(
        user_id=user.id, reference=generate_invoice_reference(db),
        plan_code="complete", plan_name=PLAN_CODES["complete"],
        amount=PRICE_COMPLETE,
        breakdown=[{"label": "Frais de prise de rendez-vous", "amount": PRICE_COMPLETE}],
        status="pending",
        meta=meta,
    )
    db.add(inv); db.commit(); db.refresh(inv)
    return _invoice_to_dict(inv)


# ════════════════════════════════════════════════════════════════════════════
@router.get("/invoices")
def my_invoices(
    status: Optional[str] = Query(None, pattern="^(pending|approved|rejected)$"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    q = db.query(Invoice).filter(Invoice.user_id == user.id)
    if status:
        q = q.filter(Invoice.status == status)
    rows = q.order_by(desc(Invoice.created_at)).all()
    return [_invoice_to_dict(i) for i in rows]


@router.get("/invoices/{invoice_id}")
def get_invoice(invoice_id: int,
                db: Session = Depends(get_db),
                user: User = Depends(get_current_user)):
    return _invoice_to_dict(_get_my_invoice(db, user, invoice_id))


@router.get("/invoices/{invoice_id}/pdf")
def download_invoice_pdf(invoice_id: int,
                         db: Session = Depends(get_db),
                         user: User = Depends(get_current_user)):
    inv = _get_my_invoice(db, user, invoice_id)
    customer = {
        "full_name": user.full_name, "phone": user.phone, "email": user.email,
    }
    extra: list[tuple[str, str]] = [
        ("Date d'émission",
         inv.created_at.strftime("%d/%m/%Y") if inv.created_at else "—"),
    ]
    m = inv.meta or {}
    if m.get("address"):
        extra.append(("Adresse intervention",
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
        extra.append(("Distance depuis la base", f"{m['distance_km']} km"))

    pdf_bytes = build_invoice_pdf(
        reference=inv.reference, plan_name=inv.plan_name,
        amount=float(inv.amount), breakdown=inv.breakdown,
        customer=customer, extra_info=extra,
    )
    return StreamingResponse(
        io.BytesIO(pdf_bytes), media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{inv.reference}.pdf"'},
    )


@router.post("/invoices/{invoice_id}/receipt")
async def upload_receipt(invoice_id: int, file: UploadFile = File(...),
                         db: Session = Depends(get_db),
                         user: User = Depends(get_current_user)):
    inv = _get_my_invoice(db, user, invoice_id)
    if inv.status != "pending":
        raise HTTPException(400, "Cette facture n'est plus en attente.")
    if file.content_type not in ALLOWED_RECEIPT_TYPES:
        raise HTTPException(400,
            f"Format non supporté ({file.content_type}). "
            "Utilise JPG, PNG, WEBP ou PDF.")
    content = await file.read()
    if len(content) > MAX_RECEIPT_SIZE:
        raise HTTPException(400, "Fichier trop volumineux (max 5 MB).")
    ext_map = {"image/jpeg": ".jpg", "image/jpg": ".jpg",
               "image/png": ".png", "image/webp": ".webp",
               "application/pdf": ".pdf"}
    ext = ext_map.get(file.content_type, ".bin")
    filename = f"recu_{inv.reference}_{datetime.utcnow().strftime('%Y%m%d%H%M%S')}{ext}"
    dest = RECEIPTS_DIR / filename
    with open(dest, "wb") as f:
        f.write(content)
    inv.receipt_path = str(dest)
    db.commit()
    return {"ok": True, "receipt_uploaded": True, "filename": filename}


@router.get("/appointments")
def my_appointments(db: Session = Depends(get_db),
                    user: User = Depends(get_current_user)):
    rows = (db.query(Appointment)
              .filter(Appointment.user_id == user.id)
              .order_by(desc(Appointment.created_at)).all())
    return [{
        "id":         a.id,
        "invoice_id": a.invoice_id,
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
    } for a in rows]