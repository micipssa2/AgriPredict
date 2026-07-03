"""
Parcelles + Recommandations + Historique Farmer

NOUVEAU :
  • Stockage des données agronomiques sur la parcelle (sol + climat)
  • Création avec mode au choix : 'bd' (référence ITGC), 'manual', 'api'
  • Endpoint dédié pour rafraîchir les données via API (Open-Meteo + SoilGrids)
  • Endpoint dédié pour saisir/modifier le sol manuellement
"""
from pydantic import BaseModel, Field, field_validator
from typing import Optional, Literal, Dict, Any
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.database import get_db
from app.dependencies import require_farmer
from app.models.user import User
from app.models.business import Parcelle, DiagnosticReport, PredictionLog
from app.models.agro import Site, Climat, Sol
from app.services.geo_service import find_nearest_site, haversine
from app.services.ml_vocabulary import (
    TextureType, FertiliteType, TYPES_SOL, CLASSIFICATIONS_WRB,
)

router = APIRouter(prefix="/api/farmer", tags=["farmer"])


# ════════════════════════════════════════════════════════════════════════════
# SCHEMAS
# ════════════════════════════════════════════════════════════════════════════

class ParcelleIn(BaseModel):
    nom: str = Field(min_length=2, max_length=120)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    surface_ha: float = Field(default=1.0, gt=0, le=10000)
    notes: Optional[str] = None
    # Mode de remplissage des données agronomiques :
    #   'bd'     → utilise la BD du site ITGC le plus proche (ML-safe, défaut)
    #   'manual' → laisse vide, sera rempli ensuite via /sol-manual
    #   'api'    → fetch immédiat Open-Meteo + SoilGrids
    data_mode: Literal["bd", "manual", "api"] = "bd"


class SolManualIn(BaseModel):
    """Sol saisi manuellement — bornes et vocab v10 strict."""
    ph: float = Field(ge=5, le=9)
    salinite: float = Field(default=0.5, ge=0, le=6)
    matiere_organique: float = Field(default=2.0, ge=0, le=5)
    azote: float = Field(default=0.15, ge=0, le=0.25)
    phosphore: int = Field(default=20, ge=5, le=40)
    potassium: int = Field(default=140, ge=50, le=300)
    type_sol: Optional[str] = "Limoneux"
    texture: Optional[TextureType] = "Moyenne"
    classification: Optional[str] = "Cambisol"
    fertilite: Optional[FertiliteType] = "Moyen"

    @field_validator("type_sol")
    @classmethod
    def _validate_type_sol(cls, v):
        if v is None or v in TYPES_SOL:
            return v
        raise ValueError(f"type_sol doit être l'un de {TYPES_SOL}")

    @field_validator("classification")
    @classmethod
    def _validate_classification(cls, v):
        if v is None or v in CLASSIFICATIONS_WRB:
            return v
        raise ValueError(f"classification doit être l'une de {CLASSIFICATIONS_WRB}")


# ════════════════════════════════════════════════════════════════════════════
# HELPERS
# ════════════════════════════════════════════════════════════════════════════

def _build_sol_from_bd(db: Session, site: Site) -> Optional[dict]:
    """Construit un dict sol à partir de la BD pour un site donné."""
    if not site or not site.id_sol:
        return None
    sol = db.query(Sol).filter(Sol.id_sol == site.id_sol).first()
    if not sol:
        return None
    return {
        "ph": sol.ph, "salinite": sol.salinite,
        "matiere_organique": sol.matiere_organique,
        "azote": sol.azote, "phosphore": sol.phosphore, "potassium": sol.potassium,
        "type_sol": sol.type_sol, "texture": sol.texture,
        "classification": sol.classification, "fertilite": sol.fertilite,
        "source": "bd",
    }


def _build_climat_from_bd(db: Session, site: Site) -> Optional[dict]:
    """Construit un dict climat à partir de la BD pour un site donné."""
    if not site:
        return None
    climat = (
        db.query(Climat).filter(Climat.id_site == site.id_site)
        .order_by(Climat.annee.desc()).first()
    )
    if not climat:
        return None
    return {
        "temperature_moy":      climat.temperature_moy,
        "temperature_min":      climat.temperature_min,
        "temperature_max":      climat.temperature_max,
        "precipitation_totale": climat.precipitation_totale,
        "humidite_moyenne":     climat.humidite_moyenne,
        "rayonnement_solaire":  climat.rayonnement_solaire,
        "vent_moyen":           climat.vent_moyen,
        "score_aridite":        climat.score_aridite,
        "classe_climatique":    climat.classe_climatique,
        "annee":                climat.annee,
        "source":               "bd",
    }


async def _fetch_data_from_api(lat: float, lon: float) -> Dict[str, Any]:
    """Récupère sol + climat via les APIs externes."""
    from app.services.external_apis import fetch_climate_annual, fetch_soil_complete
    import asyncio
    climat, sol = await asyncio.gather(
        fetch_climate_annual(lat, lon),
        fetch_soil_complete(lat, lon),
        return_exceptions=True,
    )
    out = {}
    if not isinstance(climat, Exception) and climat:
        out["climat"] = {**climat, "source": "api"}
    if not isinstance(sol, Exception) and sol:
        out["sol"] = {**sol, "source": "api"}
    return out


def _enrich_parcelle(db: Session, p: Parcelle) -> dict:
    """Sérialise une parcelle avec ses infos métier."""
    site_info = None
    distance_km = None
    if p.nearest_site_id:
        s = db.query(Site).filter(Site.id_site == p.nearest_site_id).first()
        if s and s.latitude is not None and s.longitude is not None:
            site_info = {
                "id_site": s.id_site, "nom_site": s.nom_site, "region": s.region,
            }
            distance_km = round(haversine(p.latitude, p.longitude, s.latitude, s.longitude), 2)

    last_diag = (
        db.query(DiagnosticReport)
        .filter(DiagnosticReport.parcelle_id == p.id)
        .order_by(DiagnosticReport.created_at.desc())
        .first()
    )
    last_diag_info = None
    if last_diag:
        last_diag_info = {
            "id": last_diag.id,
            "score_global": last_diag.score_global,
            "label": last_diag.label,
            "plan_type": last_diag.plan_type,
            "created_at": last_diag.created_at.isoformat(),
        }

    n_diag = db.query(func.count(DiagnosticReport.id))\
              .filter(DiagnosticReport.parcelle_id == p.id).scalar() or 0
    n_pred = db.query(func.count(PredictionLog.id))\
              .filter(PredictionLog.parcelle_id == p.id).scalar() or 0

    # Données agronomiques sauvegardées
    agro = p.agronomic_data or {}
    sol_status = "vide"
    climat_status = "vide"
    if agro.get("sol"):
        sol_status = agro["sol"].get("source", "?")
    if agro.get("climat"):
        climat_status = agro["climat"].get("source", "?")

    return {
        "id": p.id, "nom": p.nom,
        "latitude": p.latitude, "longitude": p.longitude,
        "surface_ha": p.surface_ha,
        "nearest_site_id": p.nearest_site_id,
        "nearest_site": site_info,
        "distance_to_site_km": distance_km,
        "notes": p.notes,
        "last_diagnostic": last_diag_info,
        "n_diagnostics": n_diag,
        "n_predictions": n_pred,
        "agronomic_data": agro,
        "sol_source": sol_status,
        "climat_source": climat_status,
        "data_refreshed_at": p.data_refreshed_at.isoformat() if p.data_refreshed_at else None,
        "created_at": p.created_at.isoformat(),
    }


# ════════════════════════════════════════════════════════════════════════════
# ENDPOINTS PARCELLES
# ════════════════════════════════════════════════════════════════════════════

@router.get("/parcelles")
def list_parcelles(db: Session = Depends(get_db),
                    user: User = Depends(require_farmer)):
    rows = db.query(Parcelle).filter(Parcelle.user_id == user.id)\
            .order_by(Parcelle.created_at.desc()).all()
    return [_enrich_parcelle(db, p) for p in rows]


@router.get("/parcelles/{parcelle_id}")
def get_parcelle(parcelle_id: int, db: Session = Depends(get_db),
                  user: User = Depends(require_farmer)):
    p = db.query(Parcelle).filter(
        Parcelle.id == parcelle_id, Parcelle.user_id == user.id,
    ).first()
    if not p:
        raise HTTPException(404, "Parcelle introuvable")
    return _enrich_parcelle(db, p)


@router.post("/parcelles")
async def create_parcelle(payload: ParcelleIn,
                            db: Session = Depends(get_db),
                            user: User = Depends(require_farmer)):
    """
    Création d'une parcelle avec choix du mode de données :
      - 'bd'     : utilise la BD du site ITGC le plus proche (ML-safe, défaut)
      - 'manual' : laisse vide → farmer remplira via PUT /parcelles/{id}/sol
      - 'api'    : appelle Open-Meteo + SoilGrids et stocke (compatible BD à l'inférence)
    """
    site, _ = find_nearest_site(db, payload.latitude, payload.longitude)
    p = Parcelle(
        user_id=user.id, nom=payload.nom,
        latitude=payload.latitude, longitude=payload.longitude,
        surface_ha=payload.surface_ha, notes=payload.notes,
        nearest_site_id=(site.id_site if site else None),
        agronomic_data={},
    )

    if payload.data_mode == "bd":
        data = {}
        sol = _build_sol_from_bd(db, site)
        clim = _build_climat_from_bd(db, site)
        if sol:  data["sol"] = sol
        if clim: data["climat"] = clim
        p.agronomic_data = data
        p.data_refreshed_at = datetime.utcnow()

    elif payload.data_mode == "api":
        data = await _fetch_data_from_api(payload.latitude, payload.longitude)
        p.agronomic_data = data
        p.data_refreshed_at = datetime.utcnow()

    elif payload.data_mode == "manual":
        # Laisser vide — sera rempli via PUT /parcelles/{id}/sol
        p.agronomic_data = {}

    db.add(p); db.commit(); db.refresh(p)
    return _enrich_parcelle(db, p)


@router.put("/parcelles/{parcelle_id}")
def update_parcelle(parcelle_id: int, payload: ParcelleIn,
                     db: Session = Depends(get_db),
                     user: User = Depends(require_farmer)):
    """Édite les métadonnées d'une parcelle. Les données agronomiques restent intactes."""
    p = db.query(Parcelle).filter(
        Parcelle.id == parcelle_id, Parcelle.user_id == user.id,
    ).first()
    if not p:
        raise HTTPException(404, "Parcelle introuvable")

    p.nom = payload.nom
    p.surface_ha = payload.surface_ha
    p.notes = payload.notes

    coords_changed = (
        abs(p.latitude - payload.latitude) > 1e-6 or
        abs(p.longitude - payload.longitude) > 1e-6
    )
    if coords_changed:
        p.latitude = payload.latitude
        p.longitude = payload.longitude
        site, _ = find_nearest_site(db, payload.latitude, payload.longitude)
        p.nearest_site_id = site.id_site if site else None

    db.commit(); db.refresh(p)
    return _enrich_parcelle(db, p)


@router.delete("/parcelles/{parcelle_id}")
def delete_parcelle(parcelle_id: int, db: Session = Depends(get_db),
                     user: User = Depends(require_farmer)):
    p = db.query(Parcelle).filter(
        Parcelle.id == parcelle_id, Parcelle.user_id == user.id,
    ).first()
    if not p:
        raise HTTPException(404, "Parcelle introuvable")
    n_diag = db.query(func.count(DiagnosticReport.id))\
              .filter(DiagnosticReport.parcelle_id == parcelle_id).scalar() or 0
    n_pred = db.query(func.count(PredictionLog.id))\
              .filter(PredictionLog.parcelle_id == parcelle_id).scalar() or 0
    db.delete(p); db.commit()
    return {
        "deleted": True, "id": parcelle_id,
        "diagnostics_unlinked": n_diag,
        "predictions_unlinked": n_pred,
    }


# ════════════════════════════════════════════════════════════════════════════
# ENDPOINTS DONNÉES AGRONOMIQUES
# ════════════════════════════════════════════════════════════════════════════

@router.put("/parcelles/{parcelle_id}/sol")
def set_sol_manual(parcelle_id: int, payload: SolManualIn,
                    db: Session = Depends(get_db),
                    user: User = Depends(require_farmer)):
    """Met à jour le SOL avec saisie manuelle (analyses pédologiques)."""
    p = db.query(Parcelle).filter(
        Parcelle.id == parcelle_id, Parcelle.user_id == user.id,
    ).first()
    if not p:
        raise HTTPException(404, "Parcelle introuvable")

    data = dict(p.agronomic_data or {})
    data["sol"] = {
        **payload.model_dump(),
        "source": "manual",
    }
    p.agronomic_data = data
    p.data_refreshed_at = datetime.utcnow()
    # Important pour SQLAlchemy : signaler que le JSON a changé
    from sqlalchemy.orm.attributes import flag_modified
    flag_modified(p, "agronomic_data")
    db.commit(); db.refresh(p)
    return _enrich_parcelle(db, p)


@router.post("/parcelles/{parcelle_id}/refresh")
async def refresh_data_from_api(parcelle_id: int,
                                  db: Session = Depends(get_db),
                                  user: User = Depends(require_farmer)):
    """Re-fetch sol + climat via Open-Meteo + SoilGrids."""
    p = db.query(Parcelle).filter(
        Parcelle.id == parcelle_id, Parcelle.user_id == user.id,
    ).first()
    if not p:
        raise HTTPException(404, "Parcelle introuvable")

    api_data = await _fetch_data_from_api(p.latitude, p.longitude)

    # On préserve le sol manuel s'il existe (le farmer ne veut pas l'écraser)
    current = dict(p.agronomic_data or {})
    if current.get("sol", {}).get("source") == "manual":
        # Garder le sol manuel, ne mettre à jour que le climat
        if "climat" in api_data:
            current["climat"] = api_data["climat"]
    else:
        # Tout remplacer
        current = api_data

    p.agronomic_data = current
    p.data_refreshed_at = datetime.utcnow()
    from sqlalchemy.orm.attributes import flag_modified
    flag_modified(p, "agronomic_data")
    db.commit(); db.refresh(p)
    return _enrich_parcelle(db, p)


@router.post("/parcelles/{parcelle_id}/use-bd")
def reset_to_bd(parcelle_id: int,
                 db: Session = Depends(get_db),
                 user: User = Depends(require_farmer)):
    """Remet les données agronomiques sur le référentiel BD du site ITGC le plus proche."""
    p = db.query(Parcelle).filter(
        Parcelle.id == parcelle_id, Parcelle.user_id == user.id,
    ).first()
    if not p:
        raise HTTPException(404, "Parcelle introuvable")

    site = db.query(Site).filter(Site.id_site == p.nearest_site_id).first() if p.nearest_site_id else None
    if not site:
        site, _ = find_nearest_site(db, p.latitude, p.longitude)
        if site:
            p.nearest_site_id = site.id_site

    data = {}
    sol = _build_sol_from_bd(db, site)
    clim = _build_climat_from_bd(db, site)
    if sol:  data["sol"] = sol
    if clim: data["climat"] = clim

    p.agronomic_data = data
    p.data_refreshed_at = datetime.utcnow()
    from sqlalchemy.orm.attributes import flag_modified
    flag_modified(p, "agronomic_data")
    db.commit(); db.refresh(p)
    return _enrich_parcelle(db, p)


# ════════════════════════════════════════════════════════════════════════════
# HISTORIQUE FARMER (inchangé)
# ════════════════════════════════════════════════════════════════════════════

@router.get("/history")
def my_history(db: Session = Depends(get_db), user: User = Depends(require_farmer)):
    diags = db.query(DiagnosticReport).filter(DiagnosticReport.user_id == user.id)\
        .order_by(DiagnosticReport.created_at.desc()).limit(30).all()
    preds = db.query(PredictionLog).filter(PredictionLog.user_id == user.id)\
        .order_by(PredictionLog.created_at.desc()).limit(30).all()

    # Résolution des noms de parcelles en une seule requête
    pids = {d.parcelle_id for d in diags if d.parcelle_id} | \
           {p.parcelle_id for p in preds if p.parcelle_id}
    noms = {}
    if pids:
        for pa in db.query(Parcelle).filter(Parcelle.id.in_(pids)).all():
            noms[pa.id] = pa.nom

    def _qualite_100(v):
        """Normalise la qualité en /100 (gère les valeurs 0-1 ou 0-100)."""
        if v is None:
            return None
        return round(v * 100, 1) if v <= 1 else round(v, 1)

    return {
        "diagnostics": [{
            "id": d.id, "plan_type": d.plan_type, "label": d.label,
            "score_global": d.score_global,
            "latitude": d.latitude, "longitude": d.longitude,
            "parcelle_id": d.parcelle_id,
            "parcelle_nom": noms.get(d.parcelle_id),
            "created_at": d.created_at.isoformat(),
        } for d in diags],
        "predictions": [{
            "id": p.id, "rendement": p.rendement_predicted,
            "qualite": _qualite_100(p.qualite_predicted), "risk_level": p.risk_level,
            "parcelle_id": p.parcelle_id,
            "parcelle_nom": noms.get(p.parcelle_id),
            "created_at": p.created_at.isoformat(),
        } for p in preds],
    }


# v7B — l'ancien endpoint /recommendations (placeholder vide) a été déplacé
# dans le nouveau router farmer/recommendations.py qui gère l'affichage des
# PDFs envoyés par l'admin.


@router.delete("/diagnostics/{diag_id}")
def delete_diagnostic(diag_id: int, db: Session = Depends(get_db),
                       user: User = Depends(require_farmer)):
    d = db.query(DiagnosticReport).filter(
        DiagnosticReport.id == diag_id, DiagnosticReport.user_id == user.id,
    ).first()
    if not d:
        raise HTTPException(404, "Diagnostic introuvable")
    db.delete(d); db.commit()
    return {"deleted": True, "id": diag_id}


@router.delete("/predictions/{pred_id}")
def delete_prediction(pred_id: int, db: Session = Depends(get_db),
                       user: User = Depends(require_farmer)):
    p = db.query(PredictionLog).filter(
        PredictionLog.id == pred_id, PredictionLog.user_id == user.id,
    ).first()
    if not p:
        raise HTTPException(404, "Prédiction introuvable")
    db.delete(p); db.commit()
    return {"deleted": True, "id": pred_id}


@router.delete("/history/all")
def delete_all_history(db: Session = Depends(get_db),
                        user: User = Depends(require_farmer)):
    n_diag = db.query(DiagnosticReport).filter(
        DiagnosticReport.user_id == user.id,
    ).delete(synchronize_session=False)
    n_pred = db.query(PredictionLog).filter(
        PredictionLog.user_id == user.id,
    ).delete(synchronize_session=False)
    db.commit()
    return {"deleted": True, "diagnostics_supprimes": n_diag, "predictions_supprimees": n_pred}
