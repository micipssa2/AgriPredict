"""
Modèles SQLAlchemy pour le module Chercheur.

Dataset  : un fichier CSV G×E×M uploadé par un chercheur.
Analysis : une analyse AMMI / GGE / PCA exécutée sur un Dataset.

Le résultat brut (figure Plotly + tables + scores) est stocké dans
result_payload (JSON) pour garantir la reproductibilité même si le code
de calcul évolue plus tard.
"""
from datetime import datetime
from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey, JSON, Text, LargeBinary
from sqlalchemy.orm import relationship

from app.database import Base


class Dataset(Base):
    """Dataset G×E×M brut uploadé par un chercheur."""
    __tablename__ = "research_datasets"

    id            = Column(Integer, primary_key=True)
    owner_id      = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name          = Column(String(160), nullable=False)
    description   = Column(Text)
    file_path     = Column(String(500))           # backend/data/research/{owner_id}/{uuid}.csv
    original_filename = Column(String(255))

    # NEW v3 : copie du fichier en BDD pour téléchargement admin / portabilité.
    # NULL pour les datasets pré-migration (backfillés par migrate_v3).
    file_content  = Column(LargeBinary, nullable=True)

    n_rows         = Column(Integer)
    n_genotypes    = Column(Integer)
    n_environments = Column(Integer)
    n_years        = Column(Integer)

    # Mapping détecté ou validé manuellement :
    # ex: {"genotype_col":"genotype_code", "env_col":"site_code",
    #      "year_col":"annee", "rep_col":"repetition",
    #      "trait_cols":["rendement_t_ha","proteine_pct"]}
    schema_map    = Column(JSON)

    # Métadonnées par colonne (dtype, nb_nulls, min/max pour numériques)
    columns_meta  = Column(JSON)

    is_active     = Column(Boolean, default=True, nullable=False)
    created_at    = Column(DateTime, default=datetime.utcnow)

    analyses      = relationship(
        "Analysis",
        back_populates="dataset",
        cascade="all, delete-orphan",
    )


class Analysis(Base):
    """Analyse statistique sauvegardée (AMMI / GGE / PCA)."""
    __tablename__ = "research_analyses"

    id          = Column(Integer, primary_key=True)
    owner_id    = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    dataset_id  = Column(Integer, ForeignKey("research_datasets.id", ondelete="CASCADE"), index=True)

    method      = Column(String(20), index=True)   # "AMMI" | "GGE" | "PCA"
    trait       = Column(String(60))               # ex: "rendement_t_ha"
    params      = Column(JSON)                     # n_components, scope, traits, ...

    # Payload complet retourné au frontend (figure Plotly + tables + scores)
    result_payload = Column(JSON)

    notes       = Column(Text)
    created_at  = Column(DateTime, default=datetime.utcnow)

    dataset     = relationship("Dataset", back_populates="analyses")
