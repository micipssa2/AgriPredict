"""
ml_prediction.py — Schémas Pydantic v2 pour endpoints /api/ml/*
"""
from typing import Any, Optional
from pydantic import BaseModel, Field


# ════════════════════════════════════════════════════════════════════════════
# RÉPONSES — listing espèces
# ════════════════════════════════════════════════════════════════════════════

class EspeceInfo(BaseModel):
    """Une espèce dispo + métriques résumées pour les 2 cibles."""
    espece: str
    cibles_disponibles: list[str]
    r2_rendement_q_ha: Optional[float] = None
    r2_Q_global: Optional[float] = None
    algo_rendement_q_ha: Optional[str] = None
    algo_Q_global: Optional[str] = None


# ════════════════════════════════════════════════════════════════════════════
# RÉPONSES — schema (pour formulaire dynamique éventuel)
# ════════════════════════════════════════════════════════════════════════════

class FeatureSchemaResponse(BaseModel):
    dataset: str
    cible: str
    n_features_in: int
    features: dict[str, Any]
    colonnes_input_ordre: list[str]


# ════════════════════════════════════════════════════════════════════════════
# RÉPONSES — métadonnées d'un modèle
# ════════════════════════════════════════════════════════════════════════════

class ModelMetadata(BaseModel):
    espece: str
    cible: str
    best_model: Optional[str] = None
    r2_test: Optional[float] = Field(default=None, alias="R²_test")
    rmse_test: Optional[float] = Field(default=None, alias="RMSE_test")
    mae_test: Optional[float] = Field(default=None, alias="MAE_test")
    chemin_model: Optional[str] = None
    chemin_schema: Optional[str] = None

    model_config = {"populate_by_name": True, "extra": "allow"}


# ════════════════════════════════════════════════════════════════════════════
# REQUÊTE — prédiction
# ════════════════════════════════════════════════════════════════════════════

class PredictionRequest(BaseModel):
    """
    Requête de prédiction directe via /api/ml/predict/dual.
    Features : dict ouvert (validé par le schema du modèle, pas par Pydantic).
    """
    espece: str
    features: dict[str, Any]


# ════════════════════════════════════════════════════════════════════════════
# RÉPONSES — prédiction
# ════════════════════════════════════════════════════════════════════════════

class PredictionResult(BaseModel):
    valeur: float
    intervalle: list[float]  # [min, max] = [pred-rmse, pred+rmse]
    algo: str
    r2: float
    rmse: float
    mae: float
    espece: str
    cible: str


class DualPredictionResponse(BaseModel):
    espece: str
    rendement: Optional[PredictionResult] = None
    qualite: Optional[PredictionResult] = None
    model_info: dict[str, Any]


# ════════════════════════════════════════════════════════════════════════════
# RÉPONSE — admin dashboard modèles
# ════════════════════════════════════════════════════════════════════════════

class AdminModelRow(BaseModel):
    """Une ligne du tableau admin (1 espèce × 1 cible)."""
    espece: str
    cible: str
    available: bool
    best_model: Optional[str] = None
    r2: Optional[float] = None
    rmse: Optional[float] = None
    mae: Optional[float] = None
    file_path: Optional[str] = None
    file_size_mb: Optional[float] = None
    loaded_in_cache: bool = False
