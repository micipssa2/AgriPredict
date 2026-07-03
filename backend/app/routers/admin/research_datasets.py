"""
Router admin : gestion des datasets de recherche.

Routes :
  GET  /api/admin/research-datasets                    liste de TOUS les datasets (tous chercheurs)
  GET  /api/admin/research-datasets/{id}/download      télécharge le CSV brut
  GET  /api/admin/research-datasets/{id}/download-zip  télécharge ZIP (CSV + métadonnées JSON)
"""
import io
import json
import zipfile
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.database import get_db
from app.dependencies import require_admin
from app.models.user import User
from app.models.research import Dataset, Analysis
from app.services.research.dataset_service import load_dataset_df_any


router = APIRouter(
    prefix="/api/admin/research-datasets",
    tags=["admin-research-datasets"],
)


@router.get("")
def list_all_datasets(
    owner_id: Optional[int] = Query(None, description="Filtrer par chercheur"),
    include_deleted: bool = Query(False),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """
    Liste tous les datasets uploadés, tous chercheurs confondus.
    Inclut le nom du propriétaire et le nb d'analyses associées.
    """
    q = (
        db.query(
            Dataset,
            User.full_name.label("owner_name"),
            User.email.label("owner_email"),
            func.count(Analysis.id).label("n_analyses"),
        )
        .join(User, User.id == Dataset.owner_id)
        .outerjoin(Analysis, Analysis.dataset_id == Dataset.id)
        .group_by(Dataset.id, User.full_name, User.email)
    )
    if not include_deleted:
        q = q.filter(Dataset.is_active == True)  # noqa: E712
    if owner_id is not None:
        q = q.filter(Dataset.owner_id == owner_id)

    rows = q.order_by(Dataset.created_at.desc()).all()
    return [
        {
            "id": r.Dataset.id,
            "name": r.Dataset.name,
            "description": r.Dataset.description,
            "original_filename": r.Dataset.original_filename,
            "owner_id": r.Dataset.owner_id,
            "owner_name": r.owner_name,
            "owner_email": r.owner_email,
            "n_rows": r.Dataset.n_rows,
            "n_genotypes": r.Dataset.n_genotypes,
            "n_environments": r.Dataset.n_environments,
            "n_years": r.Dataset.n_years,
            "n_analyses": int(r.n_analyses or 0),
            "is_active": r.Dataset.is_active,
            "has_blob": (
                r.Dataset.file_content is not None
                and len(r.Dataset.file_content) > 0
            ),
            "size_bytes": (
                len(r.Dataset.file_content) if r.Dataset.file_content else 0
            ),
            "created_at": r.Dataset.created_at.isoformat(),
        }
        for r in rows
    ]


@router.get("/{dataset_id}/download")
def admin_download_csv(
    dataset_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Télécharge le CSV brut. BDD en priorité, fallback disque."""
    ds = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not ds:
        raise HTTPException(404, "Dataset introuvable")

    if ds.file_content is not None and len(ds.file_content) > 0:
        content = ds.file_content
    elif ds.file_path:
        from pathlib import Path
        p = Path(ds.file_path)
        if not p.exists():
            raise HTTPException(404, "Fichier introuvable (BDD vide, disque absent)")
        content = p.read_bytes()
    else:
        raise HTTPException(404, "Aucun contenu pour ce dataset")

    fname = ds.original_filename or f"dataset_{ds.id}.csv"
    return StreamingResponse(
        io.BytesIO(content),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


@router.get("/{dataset_id}/download-zip")
def admin_download_zip(
    dataset_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """
    Télécharge un ZIP contenant :
      - data.csv        : le CSV brut
      - metadata.json   : owner, schéma, métadonnées colonnes, compteurs
    """
    ds = (
        db.query(Dataset)
        .filter(Dataset.id == dataset_id)
        .first()
    )
    if not ds:
        raise HTTPException(404, "Dataset introuvable")

    # Récupérer le CSV
    if ds.file_content is not None and len(ds.file_content) > 0:
        csv_bytes = ds.file_content
    elif ds.file_path:
        from pathlib import Path
        p = Path(ds.file_path)
        if not p.exists():
            raise HTTPException(404, "Fichier introuvable")
        csv_bytes = p.read_bytes()
    else:
        raise HTTPException(404, "Aucun contenu pour ce dataset")

    # Récupérer propriétaire
    owner = db.query(User).filter(User.id == ds.owner_id).first()
    owner_info = (
        {
            "id": owner.id,
            "full_name": owner.full_name,
            "email": owner.email,
        } if owner else {"id": ds.owner_id}
    )

    metadata = {
        "dataset": {
            "id": ds.id,
            "name": ds.name,
            "description": ds.description,
            "original_filename": ds.original_filename,
            "created_at": ds.created_at.isoformat(),
            "is_active": ds.is_active,
        },
        "owner": owner_info,
        "stats": {
            "n_rows": ds.n_rows,
            "n_genotypes": ds.n_genotypes,
            "n_environments": ds.n_environments,
            "n_years": ds.n_years,
        },
        "schema_map": ds.schema_map,
        "columns_meta": ds.columns_meta,
        "exported_at": datetime.utcnow().isoformat(),
        "exported_by": {"id": admin.id, "email": admin.email},
    }

    # Création du ZIP en mémoire
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("data.csv", csv_bytes)
        zf.writestr("metadata.json",
                    json.dumps(metadata, ensure_ascii=False, indent=2).encode("utf-8"))
    buf.seek(0)

    safe_name = (ds.name or f"dataset_{ds.id}").replace(" ", "_").replace("/", "_")[:60]
    fname = f"{safe_name}_id{ds.id}.zip"
    return StreamingResponse(
        buf,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )
