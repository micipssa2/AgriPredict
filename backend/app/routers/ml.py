"""
ml.py — Router /api/ml/* — endpoints généraux pour le registry ML.

Endpoints :
  GET  /api/ml/especes              → liste espèces dispo + R² (utilisé par dropdown frontend ET admin)
  GET  /api/ml/schema/{espece}/{cible}  → schema features (pour debug / formulaire dynamique)
  GET  /api/ml/metadata/{espece}/{cible} → métadonnées d'un modèle
  POST /api/ml/predict/dual         → prédit rendement + qualité (utilisé en interne par farmer/prediction)
  GET  /api/ml/cache/info           → état du cache LRU (admin debug)
"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.services.ml_model_registry import get_registry
from app.services.credit_service import consume_prediction
from app.schemas.ml_prediction import (
    EspeceInfo, FeatureSchemaResponse, PredictionRequest,
    DualPredictionResponse,
)

router = APIRouter(prefix="/api/ml", tags=["ml"])


# ════════════════════════════════════════════════════════════════════════════
# LISTING
# ════════════════════════════════════════════════════════════════════════════

@router.get("/especes", response_model=list[EspeceInfo])
def list_especes(user: User = Depends(get_current_user)):
    """
    Liste des espèces avec modèle ML entraîné.
    Utilisé par :
      - dropdown frontend Prediction (filtre les espèces sans modèle)
      - tableau admin Models
    """
    registry = get_registry()
    if not registry.loaded:
        return []
    items = registry.list_especes()
    # Renommer les clés r2_<cible> et algo_<cible> pour matcher le schema Pydantic
    return [
        EspeceInfo(
            espece=it["espece"],
            cibles_disponibles=it["cibles_disponibles"],
            r2_rendement_q_ha=it.get("r2_rendement_q_ha"),
            r2_Q_global=it.get("r2_Q_global"),
            algo_rendement_q_ha=it.get("algo_rendement_q_ha"),
            algo_Q_global=it.get("algo_Q_global"),
        )
        for it in items
    ]


@router.get("/schema/{espece}/{cible}", response_model=FeatureSchemaResponse)
def get_feature_schema(
    espece: str, cible: str,
    user: User = Depends(get_current_user),
):
    """Schema features pour formulaire dynamique éventuel."""
    registry = get_registry()
    try:
        schema = registry.get_schema(espece, cible)
    except KeyError as e:
        raise HTTPException(404, str(e))
    except FileNotFoundError as e:
        raise HTTPException(404, str(e))
    return FeatureSchemaResponse(
        dataset=schema.get("dataset", espece),
        cible=schema.get("cible", cible),
        n_features_in=schema.get("n_features_in", 0),
        features=schema.get("features", {}),
        colonnes_input_ordre=schema.get("colonnes_input_ordre", []),
    )


@router.get("/metadata/{espece}/{cible}")
def get_model_metadata(
    espece: str, cible: str,
    user: User = Depends(get_current_user),
):
    """Métadonnées brutes d'un modèle (R², RMSE, MAE, algo, etc.)."""
    registry = get_registry()
    try:
        return registry.get_metadata(espece, cible)
    except KeyError as e:
        raise HTTPException(404, str(e))


# ════════════════════════════════════════════════════════════════════════════
# PRÉDICTION DIRECTE (avec features pré-calculées)
# ════════════════════════════════════════════════════════════════════════════

@router.post("/predict/dual", response_model=DualPredictionResponse)
def predict_dual(
    req: PredictionRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Prédiction rendement + qualité.

    Cet endpoint est BRUT : features doivent être déjà préparées (climat,
    sol, génotype, management dans un seul dict). Pour le workflow farmer
    classique (clic sur carte + parcelle), utiliser /api/farmer/predict
    qui se charge de récupérer climat + sol + génotype puis appelle ce
    registry en interne.

    Quota Free/Pro appliqué ici aussi.
    """
    # Quota
    try:
        consume_prediction(db, user)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(403, f"Quota : {e}")

    registry = get_registry()
    if not registry.has_model(req.espece):
        raise HTTPException(
            404,
            f"Aucun modèle ML pour l'espèce '{req.espece}'. "
            f"Espèces dispo : {[e['espece'] for e in registry.list_especes()]}",
        )

    try:
        result = registry.predict_dual(req.espece, req.features)
    except KeyError as e:
        raise HTTPException(404, str(e))
    except FileNotFoundError as e:
        raise HTTPException(500, f"Fichier modèle manquant : {e}")
    except Exception as e:
        raise HTTPException(500, f"Erreur prédiction : {e}")

    db.commit()
    return DualPredictionResponse(**result)


# ════════════════════════════════════════════════════════════════════════════
# CACHE INFO (debug)
# ════════════════════════════════════════════════════════════════════════════

@router.get("/cache/info")
def cache_info(user: User = Depends(get_current_user)):
    """État du cache LRU (admin debug)."""
    return get_registry().cache_info()
