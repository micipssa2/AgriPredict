"""
Router : datasets de recherche.

Routes :
  POST   /api/research/datasets                  upload CSV (stocké en BDD + disque)
  GET    /api/research/datasets                  liste
  GET    /api/research/datasets/{id}             détail + preview
  GET    /api/research/datasets/{id}/gxe         analyses G×E (4 figures)
  PATCH  /api/research/datasets/{id}/schema      corriger mapping colonnes
  DELETE /api/research/datasets/{id}             suppression logique
"""
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import require_researcher
from app.models.user import User
from app.models.research import Dataset

from app.schemas.research.dataset import (
    DatasetOut, DatasetDetailOut, SchemaMapIn,
)
from app.services.research.dataset_service import (
    save_uploaded_csv, load_dataset_df, load_dataset_df_any,
    auto_detect_schema, compute_columns_meta, summarize_dataset, preview_rows,
)
from app.services.research.gxe_overview_service import compute_gxe_figures

router = APIRouter(prefix="/api/research/datasets", tags=["research-datasets"])


@router.post("", response_model=DatasetOut, status_code=201)
def upload_dataset(
    file: UploadFile = File(...),
    name: str = Form(...),
    description: str = Form(""),
    db: Session = Depends(get_db),
    user: User = Depends(require_researcher),
):
    """Upload d'un CSV G×E×M : sauvegarde disque + BDD + auto-détection schéma."""
    stored = save_uploaded_csv(file, owner_id=user.id)
    df = load_dataset_df(stored["path"])

    schema = auto_detect_schema(df)
    summary = summarize_dataset(df, schema)
    cols_meta = compute_columns_meta(df)

    ds = Dataset(
        owner_id=user.id,
        name=name.strip() or stored["original_filename"],
        description=description.strip() or None,
        file_path=stored["path"],
        file_content=stored["content"],   # NEW v3 : BLOB en BDD
        original_filename=stored["original_filename"],
        n_rows=summary["n_rows"],
        n_genotypes=summary["n_genotypes"],
        n_environments=summary["n_environments"],
        n_years=summary["n_years"],
        schema_map=schema,
        columns_meta=cols_meta,
        is_active=True,
    )
    db.add(ds)
    db.commit()
    db.refresh(ds)
    return ds


@router.get("", response_model=List[DatasetOut])
def list_datasets(
    db: Session = Depends(get_db),
    user: User = Depends(require_researcher),
):
    rows = (
        db.query(Dataset)
        .filter(Dataset.owner_id == user.id, Dataset.is_active == True)  # noqa: E712
        .order_by(Dataset.created_at.desc())
        .all()
    )
    return rows


@router.get("/{dataset_id}", response_model=DatasetDetailOut)
def get_dataset(
    dataset_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_researcher),
):
    ds = (
        db.query(Dataset)
        .filter(Dataset.id == dataset_id, Dataset.owner_id == user.id)
        .first()
    )
    if not ds:
        raise HTTPException(404, "Dataset introuvable")

    # Preview à la volée — BDD prioritaire, fallback disque
    try:
        df = load_dataset_df_any(ds.file_path, ds.file_content)
        rows = preview_rows(df, n=50)
    except Exception:
        rows = []

    return DatasetDetailOut(
        id=ds.id,
        name=ds.name,
        description=ds.description,
        original_filename=ds.original_filename,
        n_rows=ds.n_rows,
        n_genotypes=ds.n_genotypes,
        n_environments=ds.n_environments,
        n_years=ds.n_years,
        is_active=ds.is_active,
        created_at=ds.created_at,
        schema_map=ds.schema_map,
        columns_meta=ds.columns_meta,
        preview_rows=rows,
    )


@router.get("/{dataset_id}/gxe")
def get_dataset_gxe(
    dataset_id: int,
    trait: Optional[str] = Query(None, description="Trait à analyser (défaut : 1er du schéma)"),
    q_trait: Optional[str] = Query(None, description="Trait qualité optionnel"),
    db: Session = Depends(get_db),
    user: User = Depends(require_researcher),
):
    """
    Lance les 4 analyses G×E (décomposition de variance, AMMI, Finlay–Wilkinson,
    Wricke) sur un dataset uploadé. Utilise le schéma sauvegardé.
    """
    ds = (
        db.query(Dataset)
        .filter(Dataset.id == dataset_id, Dataset.owner_id == user.id,
                Dataset.is_active == True)  # noqa: E712
        .first()
    )
    if not ds:
        raise HTTPException(404, "Dataset introuvable")
    schema = ds.schema_map or {}
    g_col = schema.get("genotype_col")
    e_col = schema.get("env_col")
    m_col = schema.get("management_col")
    traits = schema.get("trait_cols") or []

    if not g_col or not e_col:
        raise HTTPException(
            400,
            "Colonnes genotype/environnement non définies — corrige le mapping d'abord.",
        )

    # Trait principal : explicite, sinon premier du schéma
    main_trait = trait or (traits[0] if traits else None)
    if not main_trait:
        raise HTTPException(400, "Aucun trait défini — sélectionne au moins une colonne mesurée.")

    df = load_dataset_df_any(ds.file_path, ds.file_content)
    if main_trait not in df.columns:
        raise HTTPException(400, f"Trait '{main_trait}' introuvable dans le CSV.")
    if q_trait and q_trait not in df.columns:
        q_trait = None  # silencieusement ignoré

    result = compute_gxe_figures(
        df,
        geno_col=g_col,
        env_col=e_col,
        trait_col=main_trait,
        q_col=q_trait,
        mgmt_col=m_col,
        label=ds.name,
    )
    result["scope"] = {
        "dataset_id": ds.id,
        "dataset_name": ds.name,
        "trait": main_trait,
        "q_trait": q_trait,
        "genotype_col": g_col,
        "env_col": e_col,
        "management_col": m_col,
        "available_traits": traits,
    }
    return result


@router.patch("/{dataset_id}/schema", response_model=DatasetDetailOut)
def update_schema(
    dataset_id: int,
    payload: SchemaMapIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_researcher),
):
    ds = (
        db.query(Dataset)
        .filter(Dataset.id == dataset_id, Dataset.owner_id == user.id)
        .first()
    )
    if not ds:
        raise HTTPException(404, "Dataset introuvable")

    ds.schema_map = payload.model_dump()

    # Recalcul des compteurs basés sur le nouveau mapping
    try:
        df = load_dataset_df_any(ds.file_path, ds.file_content)
        summary = summarize_dataset(df, ds.schema_map)
        ds.n_genotypes = summary["n_genotypes"]
        ds.n_environments = summary["n_environments"]
        ds.n_years = summary["n_years"]
    except Exception:
        pass

    db.commit()
    db.refresh(ds)
    return get_dataset(dataset_id=ds.id, db=db, user=user)


@router.delete("/{dataset_id}", status_code=204)
def delete_dataset(
    dataset_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_researcher),
):
    ds = (
        db.query(Dataset)
        .filter(Dataset.id == dataset_id, Dataset.owner_id == user.id)
        .first()
    )
    if not ds:
        raise HTTPException(404, "Dataset introuvable")
    ds.is_active = False
    db.commit()
    return None
