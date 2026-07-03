"""Schemas Pydantic pour les analyses."""
from datetime import datetime
from typing import Optional, List, Dict, Any, Literal
from pydantic import BaseModel, Field


# ─────────── Inputs ───────────

class AmmiRunIn(BaseModel):
    dataset_id: int
    trait: str = Field(..., description="Nom de la colonne du caractère mesuré (ex: rendement_t_ha)")
    n_components: int = Field(2, ge=1, le=5)
    notes: Optional[str] = None


class GgeRunIn(BaseModel):
    dataset_id: int
    trait: str
    n_components: int = Field(2, ge=1, le=5)
    centering: Literal["env", "double"] = "env"  # GGE classique = centré par env
    notes: Optional[str] = None


class PcaRunIn(BaseModel):
    dataset_id: int
    scope: Literal["genotype", "environment"] = "genotype"
    traits: List[str] = Field(..., min_length=2,
                              description="Au moins 2 caractères numériques")
    n_components: int = Field(2, ge=2, le=5)
    notes: Optional[str] = None


# ─────────── Outputs ───────────

class AnalysisListOut(BaseModel):
    id: int
    dataset_id: int
    method: str
    trait: Optional[str] = None
    notes: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


class AnalysisDetailOut(AnalysisListOut):
    params: Optional[Dict[str, Any]] = None
    result_payload: Dict[str, Any]
