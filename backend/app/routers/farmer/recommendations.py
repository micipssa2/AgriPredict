"""
Endpoints farmer pour consulter et télécharger les recommandations PDF
reçues de l'administrateur.

  GET    /api/farmer/recommendations            : liste de mes recos reçues
  GET    /api/farmer/recommendations/{id}/pdf   : télécharger le PDF
  DELETE /api/farmer/recommendations/{id}       : marquer comme lu/supprimer
                                                  (côté farmer uniquement)
"""
import io
import os
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import require_farmer
from app.models.user import User
from app.models.recommendation_pdf import FarmerRecommendation

router = APIRouter(prefix="/api/farmer/recommendations", tags=["farmer"])


def _to_dict(r: FarmerRecommendation) -> dict:
    return {
        "id":          r.id,
        "title":       r.title,
        "description": r.description,
        "filename":    r.pdf_filename,
        "size_kb":     int((r.pdf_size or 0) / 1024),
        "sender": {
            "id":        r.admin.id,
            "full_name": r.admin.full_name,
        } if r.admin else {"id": None, "full_name": "Agripredict"},
        "created_at":  r.created_at.isoformat() if r.created_at else None,
    }


@router.get("")
def my_recommendations(db: Session = Depends(get_db),
                       user: User = Depends(require_farmer)):
    rows = (db.query(FarmerRecommendation)
              .filter(FarmerRecommendation.user_id == user.id)
              .order_by(desc(FarmerRecommendation.created_at))
              .all())
    return [_to_dict(r) for r in rows]


@router.get("/{reco_id}/pdf")
def download_pdf(reco_id: int,
                 db: Session = Depends(get_db),
                 user: User = Depends(require_farmer)):
    r = (db.query(FarmerRecommendation)
           .filter(FarmerRecommendation.id == reco_id,
                   FarmerRecommendation.user_id == user.id)
           .first())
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
def delete_my_recommendation(reco_id: int,
                             db: Session = Depends(get_db),
                             user: User = Depends(require_farmer)):
    """Le farmer peut retirer une recommandation de sa liste."""
    r = (db.query(FarmerRecommendation)
           .filter(FarmerRecommendation.id == reco_id,
                   FarmerRecommendation.user_id == user.id)
           .first())
    if not r:
        raise HTTPException(404, "Recommandation introuvable")
    # On supprime aussi le fichier — la reco est privée à ce farmer
    try:
        if os.path.exists(r.pdf_path):
            os.remove(r.pdf_path)
    except Exception as e:
        print(f"⚠️  Erreur suppression fichier {r.pdf_path} : {e}")
    db.delete(r); db.commit()
    return {"ok": True, "deleted": reco_id}
