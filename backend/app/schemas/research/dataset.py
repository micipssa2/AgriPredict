"""Schemas Pydantic pour les datasets de recherche."""
from datetime import datetime
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field


class ColumnMeta(BaseModel):
    name: str
    dtype: str
    n_nulls: int = 0
    n_unique: Optional[int] = None
    min: Optional[float] = None
    max: Optional[float] = None
    sample_values: List[Any] = []


class SchemaMapIn(BaseModel):
    """Mapping colonnes : ce que l'utilisateur ou l'auto-détection définit."""
    genotype_col: str
    env_col: str
    year_col: Optional[str] = None
    rep_col: Optional[str] = None
    management_col: Optional[str] = None
    trait_cols: List[str] = Field(default_factory=list)


class DatasetOut(BaseModel):
    id: int
    name: str
    description: Optional[str] = None
    original_filename: Optional[str] = None
    n_rows: Optional[int] = None
    n_genotypes: Optional[int] = None
    n_environments: Optional[int] = None
    n_years: Optional[int] = None
    is_active: bool
    created_at: datetime

    class Config:
        from_attributes = True


class DatasetDetailOut(DatasetOut):
    schema_map: Optional[Dict[str, Any]] = None
    columns_meta: Optional[List[ColumnMeta]] = None
    preview_rows: List[Dict[str, Any]] = []   # 50 premières lignes
