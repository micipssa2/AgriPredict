"""Schemas Pydantic pour l'analyse AMMI 3-way (G × E × M)."""
from typing import Optional, Dict, Any
from datetime import datetime
from pydantic import BaseModel, Field


class Ammi3WayRunIn(BaseModel):
    dataset_id: int
    trait: str = Field(..., description="Nom de la colonne du caractère mesuré")
    n_components: int = Field(2, ge=1, le=5)
    notes: Optional[str] = None


class Ammi3WayDetailOut(BaseModel):
    id: int
    dataset_id: int
    method: str
    trait: Optional[str] = None
    notes: Optional[str] = None
    created_at: datetime
    params: Optional[Dict[str, Any]] = None
    result_payload: Dict[str, Any]

    class Config:
        from_attributes = True
