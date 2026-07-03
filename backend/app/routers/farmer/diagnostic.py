"""Diagnostic à 3 plans : Standard / Amélioré / Complet

Plans :
  - Standard  : coordonnées GPS uniquement → données sol/climat automatiques
  - Amélioré  : saisie terrain manuelle + climat auto
  - Complet   : workflow labo en 2 étapes (visite technicien sur RDV)
                  Étape 1 : /complete/sampling-plan  → plan de prélèvement
                  Étape 2 : /complete/submit         → résultats labo + diagnostic
"""
from pydantic import BaseModel, Field
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database import get_db
from app.dependencies import require_farmer
from app.models.user import User
from app.models.business import DiagnosticReport
from app.services.diagnosis_service import run_diagnostic
from app.services.external_apis import fetch_full_environment, fetch_soil_complete
# zone_agro_from_lat + classify_climate + aridity_normalized : source unique (vocab v4)
from app.services.ml_vocabulary import (
    zone_agro_from_lat, classify_climate, aridity_normalized,
)

router = APIRouter(prefix="/api/farmer/diagnostic", tags=["farmer"])


# ════════════════ SCHEMAS ════════════════

class CoordsIn(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    parcelle_id: Optional[int] = None


class ImprovedIn(BaseModel):
    latitude: float
    longitude: float
    ph: float = Field(ge=3.0, le=10.0)
    salinite: float = Field(ge=0.0, le=10.0)
    matiere_organique: float = Field(ge=0.0, le=15.0)
    azote: float = Field(ge=0.0, le=1.0)
    phosphore: int = Field(ge=0, le=200)
    potassium: int = Field(ge=0, le=600)
    texture: str
    humidite_sol: Optional[float] = None
    parcelle_id: Optional[int] = None


class CompletePlanIn(BaseModel):
    """Étape 1 du plan Complet — génère le plan de prélèvement."""
    latitude: float
    longitude: float
    surface_ha: float = 1.0
    polygon: Optional[list[dict]] = None  # [{lat: ..., lng: ...}, ...]


class CompleteSubmitIn(BaseModel):
    """
    Étape 2 du plan Complet — le farmer soumet les résultats d'analyse labo.
    Ces valeurs sont plus précises que celles du plan Amélioré (saisie terrain)
    car elles proviennent d'un laboratoire accrédité.
    """
    latitude: float
    longitude: float
    surface_ha: float = 1.0

    # Résultats labo obligatoires
    ph: float = Field(ge=3.0, le=10.0, description="pH mesuré en labo")
    salinite: float = Field(ge=0.0, le=10.0, description="CE en dS/m")
    matiere_organique: float = Field(ge=0.0, le=15.0, description="% MO")
    azote: float = Field(ge=0.0, le=1.0, description="% N total Kjeldahl")
    phosphore: int = Field(ge=0, le=200, description="P assimilable Olsen (mg/kg)")
    potassium: int = Field(ge=0, le=600, description="K échangeable (mg/kg)")
    texture: str = Field(description="Classe texturale USDA")

    # Paramètres labo optionnels (enrichissent le diagnostic)
    humidite_sol: Optional[float] = Field(default=None, ge=0, le=100)
    calcaire_total: Optional[float] = Field(default=None, ge=0, le=80,
                                             description="% CaCO3 total")
    cec: Optional[float] = Field(default=None, ge=0,
                                  description="CEC (cmol+/kg)")
    # Pourcentages granulométriques (si fournis par le labo)
    clay_pct: Optional[float] = Field(default=None, ge=0, le=100)
    sand_pct: Optional[float] = Field(default=None, ge=0, le=100)
    silt_pct: Optional[float] = Field(default=None, ge=0, le=100)

    # Référence à la parcelle (optionnel, pour traçabilité)
    parcelle_id: Optional[int] = Field(default=None)

    # Référence au sampling_plan (optionnel, pour traçabilité)
    sampling_plan_id: Optional[int] = Field(
        default=None,
        description="ID du sampling-plan généré à l'étape 1 (optionnel, pour traçabilité)"
    )


# ════════════════ HELPER : calcul climat depuis env ════════════════

def _build_climat_from_env(env: dict, lat: float = None, lon: float = None) -> tuple[dict, list]:
    """Extrait et structure les données climatiques depuis fetch_full_environment.

    Corrections :
      - zone_agro réinjectée (sinon le moteur perd la zone : pas de seuil
        sahara, pas de malus zone, pas de bonus stratégique).
      - indice de De Martonne classé sur SA propre échelle (et non sur
        l'échelle FAO 0-1), pour rester cohérent avec la pluie affichée.
    """
    history = env.get("climate_history", {})
    months = history.get("months", [])
    if months:
        t_avg = sum(m["t_mean_avg"] for m in months) / len(months)
        t_max = max(m["t_max_avg"] for m in months)
        t_min = min(m["t_min_avg"] for m in months)
        precip = sum(m["precip_total"] for m in months)
    else:
        t_avg, t_max, t_min, precip = 18, 32, 6, 350

    precip = round(precip)

    # Indice de De Martonne (affichage uniquement) : I = P / (T + 10), P en mm/an.
    de_martonne = round(precip / (t_avg + 10), 2) if precip > 0 else 0.0

    # Classe climatique + score d'aridité : SOURCE UNIQUE (ml_vocabulary), pour
    # que l'affichage soit identique à ce que le modèle ML utilise réellement.
    classe = classify_climate(t_avg, precip)
    score_aridite = aridity_normalized(t_avg, precip)

    climat = {
        "temperature_moy": round(t_avg, 1),
        "temperature_max": round(t_max, 1),
        "temperature_min": round(t_min, 1),
        "precipitation_totale": precip,
        "humidite_moyenne": 60,
        "indice_de_martonne": de_martonne,   # valeur d'affichage
        "score_aridite": score_aridite,      # feature ML 0-1 (cohérente)
        "classe_climatique": classe,
    }
    # zone_agro : indispensable au moteur (seuils + malus + bonus stratégiques)
    if lat is not None:
        climat["zone_agro"] = zone_agro_from_lat(lat)
    return climat, months


# ════════════════ DIAGNOSTIC STANDARD (auto) ════════════════

@router.post("/standard")
async def diag_standard(
    payload: CoordsIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_farmer),
):
    """
    Diagnostic automatique depuis les coordonnées GPS.
    Données sol et climat récupérées depuis SoilGrids + Open-Meteo.
    Aucun envoi possible : données auto non certifiées.
    """
    # ── Vérification du crédit Standard (v6A — compteur dédié) ──
    from app.services.credit_service import can_diagnose_standard, consume_standard
    if not can_diagnose_standard(user):
        raise HTTPException(
            status_code=402,
            detail="Diagnostics Standard épuisés. "
                   "Achète le Plan Standard (2000 DA = 2 diagnostics) pour continuer.",
        )

    env = await fetch_full_environment(payload.latitude, payload.longitude)
    soil = await fetch_soil_complete(payload.latitude, payload.longitude)  # ← remplace env["soil"]

    sol_input = {
        "ph": soil["ph"],
        "salinite": soil["salinite"],
        "matiere_organique": soil["matiere_organique"],
        "azote": soil["azote"],
        "phosphore": soil["phosphore"],
        "potassium": soil["potassium"],
        "texture": soil["texture"],
        "clay_pct": soil.get("clay_pct"),
        "sand_pct": soil.get("sand_pct"),
        "silt_pct": soil.get("silt_pct"),
    }
    soil_source = soil.get("source", "Estimation régionale")
    climat, months = _build_climat_from_env(env, payload.latitude, payload.longitude)
    result = run_diagnostic(db, sol_input, climat)

    report = DiagnosticReport(
        user_id=user.id, plan_type="standard",
        latitude=payload.latitude, longitude=payload.longitude,
        sol_data=sol_input, climat_data=climat,
        score_global=result["verdict"]["score_global"],
        label=result["verdict"]["label"],
        problemes=result["problemes"],
        solutions=result["solutions"],
        cultures_adaptees=result["cultures_adaptees"],
        parcelle_id=payload.parcelle_id,
    )
    db.add(report)

    # Décrément du crédit Standard dans le même commit que le report
    consume_standard(db, user)
    db.commit()
    db.refresh(report)

    return {
        "id": report.id,
        "level": "standard",
        "coords": {"latitude": payload.latitude, "longitude": payload.longitude},
        "sol_input": sol_input,
        "climat_local": climat,
        "monthly_climate": months,
        "sources": {"soil": soil_source, "climate": "Open-Meteo Archive"},
        **result,
    }


# ════════════════ DIAGNOSTIC AMÉLIORÉ (saisie terrain) ════════════════

@router.post("/improved")
async def diag_improved(
    payload: ImprovedIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_farmer),
):
    """
    Diagnostic avec saisie terrain manuelle.
    Données sol fournies par le farmer + climat auto.
    """
    # ── Vérification du crédit Amélioré (v6A — compteur dédié) ──
    from app.services.credit_service import can_diagnose_improved, consume_improved
    if not can_diagnose_improved(user):
        raise HTTPException(
            status_code=402,
            detail="Diagnostics Amélioré épuisés. "
                   "Souscris au Plan Amélioré (déplacement + 3 diagnostics) pour continuer.",
        )

    env = await fetch_full_environment(payload.latitude, payload.longitude)
    climat, months = _build_climat_from_env(env, payload.latitude, payload.longitude)

    # Enrichir avec les pourcentages USDA depuis SoilGrids (pour détection type de sol)
    soil_external = env.get("soil", {})
    sol_input = {
        "ph": payload.ph, "salinite": payload.salinite,
        "matiere_organique": payload.matiere_organique,
        "azote": payload.azote, "phosphore": payload.phosphore,
        "potassium": payload.potassium, "texture": payload.texture,
        "humidite_sol": payload.humidite_sol,
        "clay_pct": soil_external.get("clay_pct"),
        "sand_pct": soil_external.get("sand_pct"),
        "silt_pct": soil_external.get("silt_pct"),
    }

    result = run_diagnostic(db, sol_input, climat)

    report = DiagnosticReport(
        user_id=user.id, plan_type="improved",
        latitude=payload.latitude, longitude=payload.longitude,
        sol_data=sol_input, climat_data=climat,
        score_global=result["verdict"]["score_global"],
        label=result["verdict"]["label"],
        problemes=result["problemes"],
        solutions=result["solutions"],
        cultures_adaptees=result["cultures_adaptees"],
        parcelle_id=payload.parcelle_id,
    )
    db.add(report)

    # Décrément du crédit Amélioré dans le même commit que le report
    consume_improved(db, user)
    db.commit()
    db.refresh(report)

    return {
        "id": report.id,
        "level": "improved",
        "coords": {"latitude": payload.latitude, "longitude": payload.longitude},
        "sol_input": sol_input,
        "climat_local": climat,
        "monthly_climate": months,
        "sources": {"soil": "Saisie manuelle terrain", "climate": "Open-Meteo Archive"},
        **result,
    }


# ════════════════ DIAGNOSTIC COMPLET — ÉTAPE 1 : plan de prélèvement ════════════════

@router.post("/complete/sampling-plan")
def diag_complete_plan(
    payload: CompletePlanIn,
    user: User = Depends(require_farmer),
):
    """
    Étape 1 — Génère le plan de prélèvement pour l'analyse labo.
    Retourne les points GPS à prélever + instructions + laboratoires proches.
    Après analyse labo, le farmer soumet les résultats via /complete/submit.
    """
    from app.services.sampling_service import (
        generate_sampling_grid, sampling_instructions, nearby_labs,
    )
    surface = max(0.1, payload.surface_ha or 1.0)
    points = generate_sampling_grid(
        payload.latitude, payload.longitude, surface,
        polygon=payload.polygon if payload.polygon else None,
    )
    return {
        "level": "complete",
        "step": "sampling_plan",
        "next_step": "Après analyse labo → POST /api/farmer/diagnostic/complete/submit",
        "center": {"lat": payload.latitude, "lon": payload.longitude},
        "surface_ha": surface,
        "n_points": len(points),
        "sampling_points": points,
        "instructions": sampling_instructions(),
        "laboratories": nearby_labs(payload.latitude, payload.longitude),
    }



# ════════════════ HELPERS ════════════════

@router.get("/genotypes")
def list_genotypes(db: Session = Depends(get_db), user: User = Depends(require_farmer)):
    """Liste pour autocomplétion : Catégorie → Espèce → Variété"""
    from app.models.agro import Genotype, Espece, Categorie
    rows = (
        db.query(Genotype, Espece, Categorie)
        .join(Espece, Genotype.id_espece == Espece.id_espece)
        .outerjoin(Categorie, Espece.id_categorie == Categorie.id_categorie)
        .order_by(Genotype.nom_variete).all()
    )
    return [{
        "id_genotype": g.id_genotype, "nom_variete": g.nom_variete,
        "id_espece": g.id_espece, "nom_commun": e.nom_commun,
        "id_categorie": (c.id_categorie if c else None),
        "nom_categorie": (c.nom if c else None),
        "tolerance_secheresse": g.tolerance_secheresse,
        "tolerance_chaleur": g.tolerance_chaleur,
        "potentiel_rendement": g.potentiel_rendement,
    } for g, e, c in rows]