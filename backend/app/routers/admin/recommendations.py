"""
Endpoints administrateur pour l'envoi de recommandations PDF aux farmers.

L'admin upload un PDF (bilan d'analyse sol + recommandations) et l'envoie
à un farmer spécifique. Le farmer le voit dans son espace personnel et
peut le télécharger.

Endpoints :
  - GET    /api/admin/recommendations           : liste de toutes les recos envoyées
  - GET    /api/admin/recommendations/farmers   : liste des farmers (dropdown)
  - POST   /api/admin/recommendations           : envoyer une nouvelle reco (multipart)
  - GET    /api/admin/recommendations/{id}/pdf  : prévisualiser/télécharger
  - DELETE /api/admin/recommendations/{id}      : supprimer (fichier + ligne BD)
"""
import io
import os
from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import require_admin
from app.models.user import User, Role
from app.models.business import AuditLog
from app.models.recommendation_pdf import FarmerRecommendation

router = APIRouter(prefix="/api/admin/recommendations", tags=["admin"])

# Dossier de stockage des PDFs (créé au démarrage)
RECOS_DIR = Path(__file__).resolve().parent.parent.parent / "data" / "recommendations"
RECOS_DIR.mkdir(parents=True, exist_ok=True)

MAX_PDF_SIZE = 10 * 1024 * 1024  # 10 MB
ALLOWED_MIME = {"application/pdf"}


def _reco_to_dict(r: FarmerRecommendation) -> dict:
    return {
        "id":          r.id,
        "user_id":     r.user_id,
        "admin_id":    r.admin_id,
        "user": {
            "id":        r.user.id,
            "full_name": r.user.full_name,
            "email":     r.user.email,
        } if r.user else None,
        "admin": {
            "id":        r.admin.id,
            "full_name": r.admin.full_name,
        } if r.admin else None,
        "title":       r.title,
        "description": r.description,
        "filename":    r.pdf_filename,
        "size_kb":     int((r.pdf_size or 0) / 1024),
        "created_at":  r.created_at.isoformat() if r.created_at else None,
    }


# ════════════════════════════════════════════════════════════════════════════
@router.get("")
def list_recommendations(db: Session = Depends(get_db),
                         admin: User = Depends(require_admin)):
    rows = (db.query(FarmerRecommendation)
              .order_by(desc(FarmerRecommendation.created_at))
              .all())
    return [_reco_to_dict(r) for r in rows]


@router.get("/farmers")
def list_farmers(db: Session = Depends(get_db),
                 admin: User = Depends(require_admin)):
    """Retourne la liste des farmers actifs pour le dropdown."""
    farmers = (db.query(User)
                 .filter(User.roles.any(Role.name == "farmer"),
                         User.is_active == True)         # noqa: E712
                 .order_by(User.full_name)
                 .all())
    return [{
        "id":        u.id,
        "full_name": u.full_name,
        "email":     u.email,
        "phone":     u.phone,
    } for u in farmers]


@router.post("")
async def send_recommendation(
    user_id:     int  = Form(..., description="ID du farmer destinataire"),
    title:       str  = Form(..., min_length=2, max_length=200),
    description: str  = Form("", max_length=4000),
    file:        UploadFile = File(...),
    db:          Session = Depends(get_db),
    admin:       User    = Depends(require_admin),
):
    farmer = db.query(User).filter(User.id == user_id).first()
    if not farmer:
        raise HTTPException(404, "Farmer introuvable")
    if not farmer.has_role("farmer"):
        raise HTTPException(400, "L'utilisateur sélectionné n'est pas un farmer")

    if file.content_type not in ALLOWED_MIME:
        raise HTTPException(400, "Le fichier doit être un PDF")
    content = await file.read()
    if not content:
        raise HTTPException(400, "Fichier vide")
    if len(content) > MAX_PDF_SIZE:
        raise HTTPException(400, "Fichier trop volumineux (max 10 MB)")

    ts = datetime.utcnow().strftime("%Y%m%d%H%M%S")
    safe_name = (file.filename or "recommandation.pdf").replace("/", "_").replace("\\", "_")
    disk_name = f"reco_{farmer.id}_{ts}_{safe_name}"
    disk_path = RECOS_DIR / disk_name
    with open(disk_path, "wb") as f:
        f.write(content)

    reco = FarmerRecommendation(
        user_id=farmer.id, admin_id=admin.id,
        title=title.strip(),
        description=(description or "").strip() or None,
        pdf_filename=safe_name,
        pdf_path=str(disk_path),
        pdf_size=len(content),
    )
    db.add(reco); db.commit(); db.refresh(reco)

    db.add(AuditLog(
        user_id=admin.id, action="recommendation_sent",
        entity="farmer_recommendation", entity_id=reco.id,
        details={"farmer_id": farmer.id, "title": title,
                 "filename": safe_name, "size_kb": len(content) // 1024},
    ))
    db.commit()
    return _reco_to_dict(reco)


@router.get("/{reco_id}/pdf")
def download_pdf(reco_id: int,
                 db: Session = Depends(get_db),
                 admin: User = Depends(require_admin)):
    r = db.query(FarmerRecommendation).filter(
        FarmerRecommendation.id == reco_id).first()
    if not r:
        raise HTTPException(404, "Recommandation introuvable")
    if not os.path.exists(r.pdf_path):
        raise HTTPException(404, "Fichier PDF disparu du disque")
    with open(r.pdf_path, "rb") as f:
        content = f.read()
    return StreamingResponse(
        io.BytesIO(content), media_type="application/pdf",
        headers={"Content-Disposition":
                 f'inline; filename="{r.pdf_filename}"'},
    )


@router.delete("/{reco_id}")
def delete_recommendation(reco_id: int,
                          db: Session = Depends(get_db),
                          admin: User = Depends(require_admin)):
    r = db.query(FarmerRecommendation).filter(
        FarmerRecommendation.id == reco_id).first()
    if not r:
        raise HTTPException(404, "Recommandation introuvable")

    try:
        if os.path.exists(r.pdf_path):
            os.remove(r.pdf_path)
    except Exception as e:
        print(f"⚠️  Erreur suppression fichier {r.pdf_path} : {e}")

    db.add(AuditLog(
        user_id=admin.id, action="recommendation_deleted",
        entity="farmer_recommendation", entity_id=reco_id,
        details={"title": r.title, "filename": r.pdf_filename,
                 "farmer_id": r.user_id},
    ))
    db.delete(r); db.commit()
    return {"ok": True, "deleted": reco_id}
