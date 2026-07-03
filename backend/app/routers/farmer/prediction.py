"""
prediction.py — Endpoint /api/farmer/predict — version 4 (multi-modèles ML).

Workflow :
  1. Lecture parcelle / point GPS
  2. Récupération climat (parcelle → BD → API Open-Meteo)
  3. Récupération sol (parcelle → BD → API SoilGrids)
  4. Lecture génotype BD → auto-remplit cycle, résistances, etc.
  5. Construction du dict de features adapté au schema du modèle ML
     correspondant à l'ESPÈCE choisie
  6. Appel MLModelRegistry.predict_dual(espece, features)
  7. Log + quota
"""
from pydantic import BaseModel, Field, field_validator
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from datetime import date

from app.database import get_db
from app.dependencies import require_farmer
from app.models.user import User
from app.models.agro import Genotype, Espece, Climat, Sol
from app.models.business import PredictionLog, Parcelle
from app.services.geo_service import find_nearest_site
from app.services.ml_model_registry import get_registry
from app.services.sampling_service import estimate_management_cost, practice_importance
from app.services.external_apis import fetch_climate_annual, fetch_soil_complete
from app.services.ml_vocabulary import (
    clamp,
    IrrigationType, SystemeCultureType, NiveauIntrantType,
    TextureType, FertiliteType,
    TYPES_SOL, CLASSIFICATIONS_WRB, TYPES_TRAITEMENT,
    normalize_classe_climatique, normalize_irrigation,
    normalize_systeme, normalize_intrant, normalize_texture, normalize_type_sol,
    normalize_classification, normalize_fertilite, zone_agro_from_lat,
    normalize_type_traitement, normalize_zone_agro,
)

router = APIRouter(prefix="/api/farmer/predict", tags=["farmer"])


# ════════════════════════════════════════════════════════════════════════════
# SCHEMA D'ENTRÉE
# ════════════════════════════════════════════════════════════════════════════

class PredictionInput(BaseModel):
    # Position
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)

    # Génotype (BD) → l'espèce est déduite via Genotype.id_espece
    id_genotype: int

    # Management
    type_irrigation:    IrrigationType = "Pluvial"
    quantite_irrigation: int = Field(default=0, ge=0, le=2000)
    freq_irrigation:    int = Field(default=0, ge=0, le=10)     # NEW v22
    fertilisation_azote: int = Field(default=0, ge=0, le=400)
    fertilisation_phosphore: int = Field(default=0, ge=0, le=300)
    fertilisation_potassium: int = Field(default=0, ge=0, le=300)
    nb_apports_N:       int = Field(default=1, ge=0, le=10)     # NEW v22
    type_traitement:    Optional[str] = "Aucun"                  # NEW v22
    dose_traitement:    float = Field(default=0.0, ge=0, le=10)  # NEW v22
    systeme_culture:    SystemeCultureType = "Standard"
    niveau_intrant:     NiveauIntrantType  = "Moyen"
    date_semis:         Optional[str] = None

    # Sol manuel optionnel
    ph:                 Optional[float] = Field(default=None, ge=5, le=9)
    salinite:           Optional[float] = Field(default=None, ge=0, le=6)
    matiere_organique:  Optional[float] = Field(default=None, ge=0, le=10)
    azote:              Optional[float] = Field(default=None, ge=0, le=1)
    phosphore:          Optional[int]   = Field(default=None, ge=5,  le=100)
    potassium:          Optional[int]   = Field(default=None, ge=50, le=500)
    texture:            Optional[TextureType]  = None
    type_sol:           Optional[str] = None
    classification:     Optional[str] = None
    fertilite:          Optional[FertiliteType] = None

    # Lien parcelle
    parcelle_id: Optional[int] = None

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
# HELPERS — récupération sol + climat avec fallback API
# ════════════════════════════════════════════════════════════════════════════

async def _get_climat(lat, lon, parcelle_data, site, db):
    climat = parcelle_data.get("climat")
    if climat:
        return climat, "parcelle"
    if site:
        c_bd = (
            db.query(Climat).filter(Climat.id_site == site.id_site)
            .order_by(Climat.annee.desc()).first()
        )
        if c_bd:
            return {
                "temperature_moy":      c_bd.temperature_moy,
                "temperature_min":      c_bd.temperature_min,
                "temperature_max":      c_bd.temperature_max,
                "precipitation_totale": c_bd.precipitation_totale,
                "humidite_moyenne":     c_bd.humidite_moyenne,
                "rayonnement_solaire":  c_bd.rayonnement_solaire,
                "vent_moyen":           c_bd.vent_moyen,
                "score_aridite":        c_bd.score_aridite,
                "classe_climatique":    c_bd.classe_climatique,
                "zone_agro":            getattr(c_bd, "zone_agro", None) or zone_agro_from_lat(lat),
                "annee":                c_bd.annee,
                "source":               "bd",
            }, f"BD (site {site.nom_site}, {c_bd.annee})"
    print(f"[predict] BD climat vide → fallback Open-Meteo ({lat}, {lon})")
    climat_api = await fetch_climate_annual(lat, lon)
    climat_api["source"] = "api"
    return climat_api, f"Open-Meteo Archive ({climat_api.get('year', 'N/A')})"


async def _get_sol(lat, lon, parcelle_data, site, db):
    sol = parcelle_data.get("sol")
    if sol:
        return sol, f"parcelle ({sol.get('source', '?')})"
    if site and site.id_sol:
        s_bd = db.query(Sol).filter(Sol.id_sol == site.id_sol).first()
        if s_bd:
            return {
                "ph":                s_bd.ph,
                "salinite":          s_bd.salinite,
                "matiere_organique": s_bd.matiere_organique,
                "azote":             s_bd.azote,
                "phosphore":         s_bd.phosphore,
                "potassium":         s_bd.potassium,
                "type_sol":          s_bd.type_sol,
                "texture":           s_bd.texture,
                "classification":    s_bd.classification,
                "fertilite":         s_bd.fertilite,
                "source":            "bd",
            }, f"BD (site {site.nom_site})"
    print(f"[predict] BD sol vide → fallback SoilGrids ({lat}, {lon})")
    sol_api = await fetch_soil_complete(lat, lon)
    sol_api["source"] = "api"
    return sol_api, f"SoilGrids ISRIC{' (fallback)' if sol_api.get('error') else ''}"


# ════════════════════════════════════════════════════════════════════════════
# BUILDER — dict de features adapté au schema des modèles v4
# ════════════════════════════════════════════════════════════════════════════
# Les modèles v4 attendent 30 features (21 num + 2 ord + 7 nom) avec ce
# vocabulaire :
#   • cycle_theorique_j, resistance_rouille, tolerance_secheresse,
#     tolerance_chaleur, potentiel_rendement_q_ha
#   • temp_moy_C, precipitations_mm, humidite_pct, score_aridite
#   • pH_sol, matiere_organique_pct, irrigation_mm, N_kg_ha, P_kg_ha, K_kg_ha
#   • niveau_intrant, fertilite_sol
#   • variete, classe_climat, type_sol, texture_sol, classification_sol,
#     irrigation_type, systeme_culture
#   • date_semis → mois_semis, jour_annee_semis, mois_sin/cos, jour_sin/cos
#     (fait dans le registry)
# ════════════════════════════════════════════════════════════════════════════

def _build_features_v4(
    payload: PredictionInput,
    geno: Genotype,
    espece: Espece,
    climat: dict,
    sol: dict,
) -> dict:
    """Convertit nos données internes vers le vocabulaire v22 des modèles (48 features)."""
    return {
        # ─── Génotype (depuis BD) ─────────────────────────────────────
        "cycle_theorique_j":       int(clamp(geno.cycle_theorique_jours, "cycle_theorique_jours") or 100),
        "resistance_rouille":      float(clamp(geno.rust_resistance,      "rust_resistance") or 0.5),
        "tolerance_secheresse":    float(clamp(geno.tolerance_secheresse, "tolerance_secheresse") or 0.5),
        "tolerance_chaleur":       float(clamp(geno.tolerance_chaleur,    "tolerance_chaleur") or 0.5),
        "potentiel_rendement_q_ha": float(clamp(geno.potentiel_rendement, "potentiel_rendement") or 35.0),

        # Variété (nominale)
        "variete": geno.nom_variete,

        # ─── Climat ──────────────────────────────────────────────────
        "temp_moy_C":         float(clamp(climat.get("temperature_moy"),      "temperature_moy") or 18.0),
        "temp_max_C":         float(clamp(climat.get("temperature_max"),      "temperature_max") or 28.0),
        "temp_min_C":         float(clamp(climat.get("temperature_min"),      "temperature_min") or 8.0),
        "precipitations_mm":  float(clamp(climat.get("precipitation_totale"), "precipitation_totale") or 400.0),
        "humidite_pct":       float(clamp(climat.get("humidite_moyenne"),     "humidite_moyenne") or 60.0),
        "rayonnement_solaire": float(clamp(climat.get("rayonnement_solaire"), "rayonnement_solaire") or 18.0),
        "vent_moy":           float(clamp(climat.get("vent_moyen"),           "vent_moyen") or 3.5),
        "score_aridite":      float(clamp(climat.get("score_aridite"),        "score_aridite") or 0.5),
        "classe_climat":      normalize_classe_climatique(climat.get("classe_climatique")),
        "zone_agro":          normalize_zone_agro(climat.get("zone_agro") or zone_agro_from_lat(payload.latitude)),
        "altitude_m":         int(clamp(climat.get("altitude_m"), "altitude_m") or 500),

        # ─── Sol ─────────────────────────────────────────────────────
        "pH_sol":                  float(clamp(sol.get("ph"),                "ph") or 7.0),
        "salinite":                float(clamp(sol.get("salinite"),          "salinite") or 0.5),
        "matiere_organique_pct":   float(clamp(sol.get("matiere_organique"), "matiere_organique") or 1.5),
        "N_sol":                   float(clamp(sol.get("azote"),             "azote") or 0.15),
        "P_sol":                   int(clamp(sol.get("phosphore"),           "phosphore") or 20),
        "K_sol":                   int(clamp(sol.get("potassium"),           "potassium") or 140),
        "type_sol":                normalize_type_sol(sol.get("type_sol")),
        "texture_sol":             normalize_texture(sol.get("texture")),
        "classification_sol":      normalize_classification(sol.get("classification")),
        "fertilite_sol":           normalize_fertilite(sol.get("fertilite")),

        # ─── Management (saisi par utilisateur) ─────────────────────
        "irrigation_mm":      int(clamp(payload.quantite_irrigation,     "quantite_irrigation") or 0),
        "freq_irrigation":    int(clamp(payload.freq_irrigation,         "freq_irrigation") or 0),
        "N_kg_ha":            int(clamp(payload.fertilisation_azote,     "fertilisation_azote") or 0),
        "P_kg_ha":            int(clamp(payload.fertilisation_phosphore, "fertilisation_phosphore") or 0),
        "K_kg_ha":            int(clamp(payload.fertilisation_potassium, "fertilisation_potassium") or 0),
        "nb_apports_N":       int(clamp(payload.nb_apports_N,            "nb_apports_N") or 1),
        "type_traitement":    normalize_type_traitement(payload.type_traitement),
        "dose_traitement":    float(clamp(payload.dose_traitement,       "dose_traitement") or 0.0),
        "irrigation_type":    normalize_irrigation(payload.type_irrigation),
        "systeme_culture":    normalize_systeme(payload.systeme_culture),
        "niveau_intrant":     normalize_intrant(payload.niveau_intrant),

        # Date (le registry fera sin/cos + extraction mois/doy + features dérivées)
        "date_semis":         payload.date_semis or f"{date.today().year}-10-15",
    }


# ════════════════════════════════════════════════════════════════════════════
# ENDPOINT PRINCIPAL
# ════════════════════════════════════════════════════════════════════════════

@router.post("")
async def make_prediction(
    payload: PredictionInput,
    db: Session = Depends(get_db),
    user: User = Depends(require_farmer),
):
    # ── 1. Quota ─────────────────────────────────────────────────────────
    from app.services.credit_service import can_predict
    if not can_predict(user):
        raise HTTPException(
            status_code=402,
            detail="Crédits prédictions épuisés. "
                   "Achète le pack pour continuer.",
        )

    # ── 2. Parcelle ──────────────────────────────────────────────────────
    parcelle = None
    parcelle_data = {}
    if payload.parcelle_id:
        parcelle = db.query(Parcelle).filter(
            Parcelle.id == payload.parcelle_id,
            Parcelle.user_id == user.id,
        ).first()
        if not parcelle:
            raise HTTPException(404, "Parcelle introuvable")
        parcelle_data = parcelle.agronomic_data or {}

    # ── 3. Site ITGC ─────────────────────────────────────────────────────
    site, distance_site_km = find_nearest_site(db, payload.latitude, payload.longitude)

    # ── 4. SOL ───────────────────────────────────────────────────────────
    if payload.ph is not None:
        sol = {
            "ph":                payload.ph,
            "salinite":          payload.salinite or 0.5,
            "matiere_organique": payload.matiere_organique or 2.0,
            "azote":             payload.azote or 0.15,
            "phosphore":         payload.phosphore or 20,
            "potassium":         payload.potassium or 140,
            "type_sol":          payload.type_sol or "Limoneux",
            "texture":           payload.texture or "Moyenne",
            "classification":    payload.classification or "Cambisol",
            "fertilite":         payload.fertilite or "Moyen",
        }
        sol_source = "saisie manuelle"
    else:
        sol, sol_source = await _get_sol(
            payload.latitude, payload.longitude, parcelle_data, site, db
        )

    # ── 5. CLIMAT ────────────────────────────────────────────────────────
    climat, climat_source = await _get_climat(
        payload.latitude, payload.longitude, parcelle_data, site, db
    )

    # ── 6. Génotype + Espèce ─────────────────────────────────────────────
    rows = (
        db.query(Genotype, Espece)
        .join(Espece, Genotype.id_espece == Espece.id_espece)
        .filter(Genotype.id_genotype == payload.id_genotype)
        .first()
    )
    if not rows:
        raise HTTPException(404, "Génotype introuvable")
    geno, espece = rows

    # ── 7. Vérification modèle ML disponible pour cette espèce ──────────
    registry = get_registry()
    if not registry.has_model(espece.nom_commun):
        available = [e["espece"] for e in registry.list_especes()]
        raise HTTPException(
            404,
            detail={
                "message": f"Aucun modèle ML entraîné pour l'espèce '{espece.nom_commun}'.",
                "especes_disponibles": available,
            },
        )

    # ── 8. Construction features v4 ──────────────────────────────────────
    features = _build_features_v4(payload, geno, espece, climat, sol)

    # ── 9. Prédiction registry ───────────────────────────────────────────
    try:
        dual = registry.predict_dual(espece.nom_commun, features)
    except Exception as e:
        raise HTTPException(500, f"Erreur prédiction ML : {e}")

    rdt_res = dual.get("rendement", {})
    q_res = dual.get("qualite", {})
    rdt = float(rdt_res.get("valeur", 0))
    q = float(q_res.get("valeur", 0))

    # ── 10. Risk level ───────────────────────────────────────────────────
    if rdt < 20 or q < 0.4:
        risk = "Élevé"
    elif rdt < 35 or q < 0.6:
        risk = "Moyen"
    else:
        risk = "Faible"

    # ── 11. Coûts + practice importance ──────────────────────────────────
    cost = estimate_management_cost({
        "fertilisation_azote":     features["N_kg_ha"],
        "fertilisation_phosphore": features["P_kg_ha"],
        "fertilisation_potassium": features["K_kg_ha"],
        "quantite_irrigation":     features["irrigation_mm"],
        "frequence_irrigation":    getattr(payload, "frequence_irrigation", 0) or 0,
        "dose_traitement":         getattr(payload, "dose_traitement", 0) or 0,
        "systeme_culture":         features["systeme_culture"],
    })
    importance = practice_importance({
        "quantite_irrigation":     features["irrigation_mm"],
        "fertilisation_azote":     features["N_kg_ha"],
        "fertilisation_phosphore": features["P_kg_ha"],
        "fertilisation_potassium": features["K_kg_ha"],
        "systeme_culture":         features["systeme_culture"],
    }, rdt)

    # ── 12. Réponse harmonisée (compat frontend existant) ────────────────
    result = {
        "rendement_qha":      round(rdt, 2),
        "qualite_globale":    round(q, 3),
        "risk_level":         risk,
        "confidence":         round((rdt_res.get("r2", 0) + q_res.get("r2", 0)) / 2, 3),
        "model_version_rendement": rdt_res.get("algo", "?"),
        "model_version_qualite":   q_res.get("algo", "?"),

        # Détails v4 (intervalles, R², RMSE par cible)
        "rendement_detail":   rdt_res,
        "qualite_detail":     q_res,
        "espece":             espece.nom_commun,
        "espece_key":         dual.get("espece"),

        "cost_estimate":      cost,
        "practice_importance": importance,
        "data_sources": {
            "climat":   climat_source,
            "sol":      sol_source,
            "genotype": "BD",
            "parcelle": ({"id": parcelle.id, "nom": parcelle.nom} if parcelle else None),
            "site_proche": (
                {"id": site.id_site, "nom": site.nom_site, "distance_km": distance_site_km}
                if site else None
            ),
        },
    }

    # ── 13. Log + quota ──────────────────────────────────────────────────
    log = PredictionLog(
        user_id=user.id, parcelle_id=payload.parcelle_id,
        model_version=f"{rdt_res.get('algo','?')}|{q_res.get('algo','?')}",
        input_features={**features, "espece": espece.nom_commun},
        rendement_predicted=rdt,
        qualite_predicted=q,
        risk_level=risk,
        cost_estimate=cost,
    )
    db.add(log)
    from app.services.credit_service import consume_prediction
    consume_prediction(db, user)
    db.commit()

    return result


# ════════════════════════════════════════════════════════════════════════════
# PREVIEW — données qui seront utilisées (sol + climat) AVANT prédiction
# ════════════════════════════════════════════════════════════════════════════

@router.get("/preview")
async def preview_data(
    latitude: float, longitude: float,
    parcelle_id: Optional[int] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_farmer),
):
    site, distance = find_nearest_site(db, latitude, longitude)

    parcelle = None
    parcelle_data = {}
    if parcelle_id:
        parcelle = db.query(Parcelle).filter(
            Parcelle.id == parcelle_id,
            Parcelle.user_id == user.id,
        ).first()
        if parcelle and parcelle.agronomic_data:
            parcelle_data = parcelle.agronomic_data

    climat, climat_source = await _get_climat(latitude, longitude, parcelle_data, site, db)
    sol, sol_source = await _get_sol(latitude, longitude, parcelle_data, site, db)

    return {
        "sol":     sol,
        "climat":  climat,
        "sources": {"sol": sol_source, "climat": climat_source},
        "site": (
            {"id": site.id_site, "nom": site.nom_site,
             "region": site.region, "distance_km": distance}
            if site else None
        ),
        "parcelle": (
            {"id": parcelle.id, "nom": parcelle.nom} if parcelle else None
        ),
    }

