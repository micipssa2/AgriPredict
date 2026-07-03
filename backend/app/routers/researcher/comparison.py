"""
Router : comparaisons de génotypes et d'environnements.

Construit un radar Plotly + un tableau récap à partir d'une analyse existante.
"""
from typing import Dict, Any, List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import require_researcher
from app.models.user import User
from app.models.research import Analysis, Dataset
from app.schemas.research.analysis import ComparisonIn
from app.services.research.dataset_service import load_dataset_df


router = APIRouter(prefix="/api/research/comparison", tags=["research-comparison"])


def _get_owned(db: Session, user: User, analysis_id: int) -> Analysis:
    a = (
        db.query(Analysis)
        .filter(Analysis.id == analysis_id, Analysis.owner_id == user.id)
        .first()
    )
    if not a:
        raise HTTPException(404, "Analyse introuvable")
    return a


def _build_radar(rows: List[Dict[str, Any]], metric_keys: List[str], name_key: str) -> Dict:
    """Construit un radar Plotly. rows = liste de dicts."""
    # Normalisation min-max pour que tous les axes soient comparables
    mins = {k: min(r[k] for r in rows) for k in metric_keys}
    maxs = {k: max(r[k] for r in rows) for k in metric_keys}

    def norm(k, v):
        rng = maxs[k] - mins[k]
        return 0.5 if rng == 0 else (v - mins[k]) / rng

    traces = []
    for r in rows:
        traces.append({
            "type": "scatterpolar",
            "r": [norm(k, r[k]) for k in metric_keys] + [norm(metric_keys[0], r[metric_keys[0]])],
            "theta": metric_keys + [metric_keys[0]],
            "fill": "toself",
            "name": str(r[name_key]),
        })
    return {
        "data": traces,
        "layout": {
            "title": "Comparaison (radar)",
            "polar": {"radialaxis": {"visible": True, "range": [0, 1]}},
            "template": "plotly_white",
            "showlegend": True,
        },
    }


@router.post("/genotypes")
def compare_genotypes(
    payload: ComparisonIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_researcher),
):
    a = _get_owned(db, user, payload.analysis_id)

    # On utilise les scores stockés dans result_payload (selon la méthode)
    rp = a.result_payload or {}
    scores = rp.get("scores", {}).get("genotypes") or rp.get("scores", [])

    if not scores:
        raise HTTPException(400, "Cette analyse ne contient pas de scores génotypes exploitables")

    selected = [s for s in scores if str(s.get("code")) in payload.ids]
    if len(selected) < 2:
        raise HTTPException(400, "Au moins 2 génotypes valides requis")

    # Métriques disponibles : on prend toutes les clés numériques sauf 'code'
    metric_keys = [k for k in selected[0].keys()
                  if k != "code" and isinstance(selected[0][k], (int, float))]

    radar = _build_radar(selected, metric_keys, name_key="code")

    return {
        "table": selected,
        "radar": radar,
        "method": a.method,
        "trait": a.trait,
    }


@router.post("/environments")
def compare_environments(
    payload: ComparisonIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_researcher),
):
    a = _get_owned(db, user, payload.analysis_id)
    rp = a.result_payload or {}
    scores = rp.get("scores", {}).get("environments", [])
    if not scores:
        raise HTTPException(400, "Cette analyse ne contient pas de scores environnements")

    selected = [s for s in scores if str(s.get("code")) in payload.ids]
    if len(selected) < 2:
        raise HTTPException(400, "Au moins 2 environnements valides requis")

    metric_keys = [k for k in selected[0].keys()
                  if k != "code" and isinstance(selected[0][k], (int, float))]
    radar = _build_radar(selected, metric_keys, name_key="code")

    return {
        "table": selected,
        "radar": radar,
        "method": a.method,
        "trait": a.trait,
    }
