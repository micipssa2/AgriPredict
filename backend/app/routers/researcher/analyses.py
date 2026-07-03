"""
Router : lancement et consultation des analyses (AMMI / GGE / PCA).
"""
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import require_researcher
from app.models.user import User
from app.models.research import Dataset, Analysis

from app.schemas.research.analysis import (
    AmmiRunIn, GgeRunIn, PcaRunIn,
    AnalysisListOut, AnalysisDetailOut,
)
from app.services.research.dataset_service import load_dataset_df
from app.services.research.ammi_service import run_ammi
from app.services.research.gge_service import run_gge
from app.services.research.pca_service import run_pca


router = APIRouter(prefix="/api/research/analyses", tags=["research-analyses"])


def _get_dataset(db: Session, user: User, dataset_id: int) -> Dataset:
    ds = (
        db.query(Dataset)
        .filter(Dataset.id == dataset_id, Dataset.owner_id == user.id,
                Dataset.is_active == True)  # noqa: E712
        .first()
    )
    if not ds:
        raise HTTPException(404, "Dataset introuvable")
    if not ds.schema_map:
        raise HTTPException(400, "Schéma de colonnes non défini pour ce dataset")
    return ds


# ──────────── AMMI ────────────

@router.post("/ammi", response_model=AnalysisDetailOut, status_code=201)
def create_ammi(
    payload: AmmiRunIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_researcher),
):
    ds = _get_dataset(db, user, payload.dataset_id)
    df = load_dataset_df(ds.file_path)

    g_col = ds.schema_map.get("genotype_col")
    e_col = ds.schema_map.get("env_col")
    if not g_col or not e_col:
        raise HTTPException(400, "Colonnes genotype/environnement non définies")
    if payload.trait not in df.columns:
        raise HTTPException(400, f"Trait '{payload.trait}' introuvable dans le CSV")

    try:
        result = run_ammi(df, g_col, e_col, payload.trait, payload.n_components)
    except ValueError as e:
        raise HTTPException(400, str(e))

    a = Analysis(
        owner_id=user.id, dataset_id=ds.id,
        method="AMMI", trait=payload.trait,
        params={"n_components": payload.n_components,
                "genotype_col": g_col, "env_col": e_col},
        result_payload=result, notes=payload.notes,
    )
    db.add(a); db.commit(); db.refresh(a)
    return a


# ──────────── GGE ────────────

@router.post("/gge", response_model=AnalysisDetailOut, status_code=201)
def create_gge(
    payload: GgeRunIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_researcher),
):
    ds = _get_dataset(db, user, payload.dataset_id)
    df = load_dataset_df(ds.file_path)

    g_col = ds.schema_map.get("genotype_col")
    e_col = ds.schema_map.get("env_col")
    if not g_col or not e_col:
        raise HTTPException(400, "Colonnes genotype/environnement non définies")
    if payload.trait not in df.columns:
        raise HTTPException(400, f"Trait '{payload.trait}' introuvable")

    try:
        result = run_gge(df, g_col, e_col, payload.trait,
                        payload.n_components, payload.centering)
    except ValueError as e:
        raise HTTPException(400, str(e))

    a = Analysis(
        owner_id=user.id, dataset_id=ds.id,
        method="GGE", trait=payload.trait,
        params={"n_components": payload.n_components,
                "centering": payload.centering,
                "genotype_col": g_col, "env_col": e_col},
        result_payload=result, notes=payload.notes,
    )
    db.add(a); db.commit(); db.refresh(a)
    return a


# ──────────── PCA ────────────

@router.post("/pca", response_model=AnalysisDetailOut, status_code=201)
def create_pca(
    payload: PcaRunIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_researcher),
):
    ds = _get_dataset(db, user, payload.dataset_id)
    df = load_dataset_df(ds.file_path)

    if payload.scope == "genotype":
        group_col = ds.schema_map.get("genotype_col")
    else:
        group_col = ds.schema_map.get("env_col")
    if not group_col:
        raise HTTPException(400, f"Colonne pour scope='{payload.scope}' non définie")

    missing = [t for t in payload.traits if t not in df.columns]
    if missing:
        raise HTTPException(400, f"Traits introuvables : {missing}")

    try:
        result = run_pca(df, group_col, payload.traits, payload.n_components)
    except ValueError as e:
        raise HTTPException(400, str(e))

    a = Analysis(
        owner_id=user.id, dataset_id=ds.id,
        method="PCA", trait=",".join(payload.traits)[:60],
        params={"scope": payload.scope,
                "group_col": group_col,
                "traits": payload.traits,
                "n_components": payload.n_components},
        result_payload=result, notes=payload.notes,
    )
    db.add(a); db.commit(); db.refresh(a)
    return a


# ──────────── Liste / détail / suppression ────────────

@router.get("", response_model=List[AnalysisListOut])
def list_analyses(
    method: Optional[str] = Query(None, description="AMMI | GGE | PCA"),
    dataset_id: Optional[int] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_researcher),
):
    q = db.query(Analysis).filter(Analysis.owner_id == user.id)
    if method:
        q = q.filter(Analysis.method == method.upper())
    if dataset_id:
        q = q.filter(Analysis.dataset_id == dataset_id)
    return q.order_by(Analysis.created_at.desc()).all()


@router.get("/{analysis_id}", response_model=AnalysisDetailOut)
def get_analysis(
    analysis_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_researcher),
):
    a = (
        db.query(Analysis)
        .filter(Analysis.id == analysis_id, Analysis.owner_id == user.id)
        .first()
    )
    if not a:
        raise HTTPException(404, "Analyse introuvable")
    return a


@router.delete("/{analysis_id}", status_code=204)
def delete_analysis(
    analysis_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_researcher),
):
    a = (
        db.query(Analysis)
        .filter(Analysis.id == analysis_id, Analysis.owner_id == user.id)
        .first()
    )
    if not a:
        raise HTTPException(404, "Analyse introuvable")
    db.delete(a); db.commit()
    return None
