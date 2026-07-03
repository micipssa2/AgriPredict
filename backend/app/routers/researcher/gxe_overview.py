"""
Router : G×E sur la base AgriPredict — 2 endpoints distincts.

  GET  /api/research/base/categories
  GET  /api/research/base/especes?categorie_id=
  GET  /api/research/base/years?categorie_id=&espece_id=
  GET  /api/research/base/managements?espece_id=

  GET  /api/research/base/overview/run
       params : categorie_id?, espece_id?, annee_debut?, annee_fin?, bypass_cache?
       → Décomposition de variance G×E×M sur TOUTES les données filtrées

  GET  /api/research/base/stability/run
       params : espece_id (REQUIRED), annee_debut?, annee_fin?, mode (ge|gem),
                management_id?, bypass_cache?
       → AMMI + Finlay-Wilkinson + Wricke sur 1 espèce

  DELETE /api/research/base/cache  (vide le cache mémoire)
"""
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import require_researcher
from app.models.user import User

from app.services.research.gxe_overview_service import (
    run_overview, run_stability, clear_cache,
    list_categories_with_counts, list_especes_with_counts,
    list_years_available, list_managements_for_espece,
)


router = APIRouter(
    prefix="/api/research/base",
    tags=["research-base"],
)


# ════════════════ Listings (catégories, espèces, années, managements) ════════════════

@router.get("/categories")
def get_categories(
    db: Session = Depends(get_db),
    user: User = Depends(require_researcher),
):
    return list_categories_with_counts(db)


@router.get("/especes")
def get_especes(
    categorie_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    user: User = Depends(require_researcher),
):
    return list_especes_with_counts(db, categorie_id=categorie_id)


@router.get("/years")
def get_years(
    categorie_id: Optional[int] = Query(None),
    espece_id:    Optional[int] = Query(None),
    db: Session = Depends(get_db),
    user: User = Depends(require_researcher),
):
    return list_years_available(db, categorie_id=categorie_id, espece_id=espece_id)


@router.get("/managements")
def get_managements(
    espece_id: int = Query(..., description="ID de l'espèce"),
    db: Session = Depends(get_db),
    user: User = Depends(require_researcher),
):
    return list_managements_for_espece(db, espece_id=espece_id)


# ════════════════ Endpoint 1 : OVERVIEW (variance G×E×M, all data) ════════════════

@router.get("/overview/run")
def overview_run(
    categorie_id: Optional[int]  = Query(None),
    espece_id:    Optional[int]  = Query(None),
    annee_debut:  Optional[int]  = Query(None),
    annee_fin:    Optional[int]  = Query(None),
    bypass_cache: bool           = Query(False),
    db: Session = Depends(get_db),
    user: User = Depends(require_researcher),
):
    """
    Décomposition de variance G×E×M sur TOUTES les données filtrées.
    L'agrégation SQL fait que ça scale même sur 2M+ obs.
    """
    return run_overview(
        db,
        categorie_id=categorie_id, espece_id=espece_id,
        annee_debut=annee_debut, annee_fin=annee_fin,
        bypass_cache=bypass_cache,
    )


# ════════════════ Endpoint 2 : STABILITY (AMMI/FW/Wricke, 1 espèce) ════════════════

@router.get("/stability/run")
def stability_run(
    espece_id:     int           = Query(..., description="ID espèce — OBLIGATOIRE"),
    annee_debut:   Optional[int] = Query(None),
    annee_fin:     Optional[int] = Query(None),
    mode:          str           = Query("ge", pattern="^(ge|gem)$",
                                         description="ge = G×E (2 fact.) | gem = G×E×M"),
    management_id: Optional[int] = Query(None,
                                         description="Si mode=ge, filtre sur 1 management"),
    bypass_cache:  bool          = Query(False),
    db: Session = Depends(get_db),
    user: User = Depends(require_researcher),
):
    """
    Analyses de stabilité (AMMI, Finlay-Wilkinson, Wricke).
    Espèce obligatoire : on ne mélange jamais 2 espèces dans un biplot AMMI.
    """
    if espece_id is None:
        raise HTTPException(400, "espece_id est obligatoire pour l'analyse de stabilité.")
    return run_stability(
        db,
        espece_id=espece_id,
        annee_debut=annee_debut, annee_fin=annee_fin,
        mode=mode, management_id=management_id,
        bypass_cache=bypass_cache,
    )


# ════════════════ Cache ════════════════

@router.delete("/cache")
def clear_overview_cache(user: User = Depends(require_researcher)):
    n = clear_cache()
    return {"cleared": n, "message": f"{n} entrée(s) supprimée(s) du cache."}
