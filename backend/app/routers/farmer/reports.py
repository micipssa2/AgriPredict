"""
Endpoints farmer pour consulter et télécharger les rapports historiques.

  GET /api/farmer/diagnostics/{id}        — détail complet d'un diagnostic
  GET /api/farmer/diagnostics/{id}/pdf    — PDF du diagnostic
  GET /api/farmer/predictions/{id}        — détail complet d'une prédiction
  GET /api/farmer/predictions/{id}/pdf    — PDF de la prédiction
"""
import io
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import require_farmer
from app.models.user import User
from app.models.business import DiagnosticReport, PredictionLog, Parcelle
from app.services.report_pdf import build_diagnostic_pdf, build_prediction_pdf

router = APIRouter(prefix="/api/farmer", tags=["farmer"])


def _parcelle_nom(db: Session, parcelle_id) -> str | None:
    """Résout le nom d'une parcelle depuis son id (None si introuvable)."""
    if not parcelle_id:
        return None
    p = db.query(Parcelle).filter(Parcelle.id == parcelle_id).first()
    return p.nom if p else None


def _diag_to_dict(d: DiagnosticReport, db: Session = None) -> dict:
    return {
        "id": d.id,
        "plan_type": d.plan_type,
        "latitude":  d.latitude,
        "longitude": d.longitude,
        "parcelle_id": d.parcelle_id,
        "parcelle_nom": _parcelle_nom(db, d.parcelle_id) if db else None,
        "sol_data":   d.sol_data or {},
        "climat_data": d.climat_data or {},
        "score_global": d.score_global,
        "label": d.label,
        "problemes":  d.problemes or [],
        "solutions":  d.solutions or [],
        "cultures_adaptees": d.cultures_adaptees or [],
        "maps_url": (f"https://maps.google.com/?q={d.latitude},{d.longitude}"
                     if d.latitude is not None and d.longitude is not None else None),
        "created_at": d.created_at.isoformat() if d.created_at else None,
    }


def _pred_to_dict(p: PredictionLog, db: Session = None) -> dict:
    return {
        "id": p.id,
        # model_version retiré volontairement de la réponse (info technique
        # non destinée à l'utilisateur final)
        "parcelle_id":   p.parcelle_id,
        "parcelle_nom":  _parcelle_nom(db, p.parcelle_id) if db else None,
        "input_features": p.input_features or {},
        "rendement_predicted": p.rendement_predicted,
        "qualite_predicted":   p.qualite_predicted,
        "risk_level":          p.risk_level,
        "cost_estimate":       p.cost_estimate or {},
        "created_at": p.created_at.isoformat() if p.created_at else None,
    }


# ════════════════════════════════════════════════════════════════════════════
# DIAGNOSTIC — détail
# ════════════════════════════════════════════════════════════════════════════
@router.get("/diagnostics/{diag_id}")
def get_diagnostic(diag_id: int,
                   db: Session = Depends(get_db),
                   user: User = Depends(require_farmer)):
    d = (db.query(DiagnosticReport)
           .filter(DiagnosticReport.id == diag_id,
                   DiagnosticReport.user_id == user.id)
           .first())
    if not d:
        raise HTTPException(404, "Diagnostic introuvable")
    return _diag_to_dict(d, db)


@router.get("/diagnostics/{diag_id}/pdf")
def get_diagnostic_pdf(diag_id: int,
                       db: Session = Depends(get_db),
                       user: User = Depends(require_farmer)):
    d = (db.query(DiagnosticReport)
           .filter(DiagnosticReport.id == diag_id,
                   DiagnosticReport.user_id == user.id)
           .first())
    if not d:
        raise HTTPException(404, "Diagnostic introuvable")
    customer = {
        "full_name": user.full_name,
        "email":     user.email,
        "phone":     user.phone,
    }
    pdf = build_diagnostic_pdf(_diag_to_dict(d, db), customer)
    return StreamingResponse(
        io.BytesIO(pdf), media_type="application/pdf",
        headers={"Content-Disposition":
                 f'inline; filename="diagnostic_{d.id}.pdf"'},
    )


# ════════════════════════════════════════════════════════════════════════════
# PRÉDICTION — détail
# ════════════════════════════════════════════════════════════════════════════
@router.get("/predictions/{pred_id}")
def get_prediction(pred_id: int,
                   db: Session = Depends(get_db),
                   user: User = Depends(require_farmer)):
    p = (db.query(PredictionLog)
           .filter(PredictionLog.id == pred_id,
                   PredictionLog.user_id == user.id)
           .first())
    if not p:
        raise HTTPException(404, "Prédiction introuvable")
    return _pred_to_dict(p, db)


@router.get("/predictions/{pred_id}/pdf")
def get_prediction_pdf(pred_id: int,
                       db: Session = Depends(get_db),
                       user: User = Depends(require_farmer)):
    p = (db.query(PredictionLog)
           .filter(PredictionLog.id == pred_id,
                   PredictionLog.user_id == user.id)
           .first())
    if not p:
        raise HTTPException(404, "Prédiction introuvable")
    customer = {
        "full_name": user.full_name,
        "email":     user.email,
        "phone":     user.phone,
    }
    pdf = build_prediction_pdf(_pred_to_dict(p, db), customer)
    return StreamingResponse(
        io.BytesIO(pdf), media_type="application/pdf",
        headers={"Content-Disposition":
                 f'inline; filename="prediction_{p.id}.pdf"'},
    )
