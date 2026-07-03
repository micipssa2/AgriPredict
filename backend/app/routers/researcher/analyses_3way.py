"""
Router : endpoint AMMI 3-way (G × E × M).

Routes :
  POST /api/research/analyses/ammi3way   Lance une analyse AMMI 3-way
  GET  /api/research/analyses/ammi3way/{id}  Détail (alias pratique)

Le détail standard /api/research/analyses/{id} (méthode existante) renvoie
aussi correctement les analyses AMMI3W puisqu'elles sont stockées dans la
même table research_analyses. Cet endpoint séparé n'est qu'une commodité.
"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import require_researcher
from app.models.user import User
from app.models.research import Dataset, Analysis

from app.schemas.research.analysis_3way import Ammi3WayRunIn, Ammi3WayDetailOut
from app.services.research.dataset_service import load_dataset_df
from app.services.research.ammi3way_service import run_ammi_3way


router = APIRouter(prefix="/api/research/analyses", tags=["research-analyses-3way"])


@router.post("/ammi3way", response_model=Ammi3WayDetailOut, status_code=201)
def create_ammi_3way(
    payload: Ammi3WayRunIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_researcher),
):
    """Lance une analyse AMMI 3-way (G × E × M) sur un dataset."""
    ds = (
        db.query(Dataset)
        .filter(Dataset.id == payload.dataset_id,
                Dataset.owner_id == user.id,
                Dataset.is_active == True)  # noqa: E712
        .first()
    )
    if not ds:
        raise HTTPException(404, "Dataset introuvable")
    if not ds.schema_map:
        raise HTTPException(400, "Schéma de colonnes non défini pour ce dataset")

    g_col = ds.schema_map.get("genotype_col")
    e_col = ds.schema_map.get("env_col")
    m_col = ds.schema_map.get("management_col")

    missing = []
    if not g_col: missing.append("genotype_col")
    if not e_col: missing.append("env_col")
    if not m_col: missing.append("management_col")
    if missing:
        raise HTTPException(
            400,
            f"Colonnes manquantes dans le schéma du dataset : {', '.join(missing)}. "
            "L'AMMI 3-way exige que les 3 colonnes G, E et M soient définies."
        )

    df = load_dataset_df(ds.file_path)
    if payload.trait not in df.columns:
        raise HTTPException(400, f"Trait '{payload.trait}' introuvable dans le CSV")

    try:
        result = run_ammi_3way(df, g_col, e_col, m_col, payload.trait, payload.n_components)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        raise HTTPException(500, f"Erreur d'exécution AMMI 3-way : {e}")

    a = Analysis(
        owner_id=user.id, dataset_id=ds.id,
        method="AMMI3W", trait=payload.trait,
        params={
            "n_components": payload.n_components,
            "genotype_col": g_col,
            "env_col": e_col,
            "management_col": m_col,
        },
        result_payload=result,
        notes=payload.notes,
    )
    db.add(a); db.commit(); db.refresh(a)
    return a


