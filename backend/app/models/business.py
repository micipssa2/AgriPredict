"""Modèles métier"""
from datetime import datetime
from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, ForeignKey, Text, JSON
from app.database import Base


class Parcelle(Base):
    __tablename__ = "parcelles"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    nom = Column(String(120), nullable=False)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    surface_ha = Column(Float, default=1.0)
    nearest_site_id = Column(Integer, ForeignKey("sites.id_site"), nullable=True)
    notes = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)

    # Données agronomiques sauvegardées (sol + climat)
    agronomic_data = Column(JSON, default=dict)
    data_refreshed_at = Column(DateTime, nullable=True)


class DiagnosticReport(Base):
    __tablename__ = "diagnostic_reports"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    parcelle_id = Column(Integer, ForeignKey("parcelles.id", ondelete="SET NULL"), nullable=True)
    plan_type = Column(String(40))
    latitude = Column(Float)
    longitude = Column(Float)
    sol_data = Column(JSON)
    climat_data = Column(JSON)
    score_global = Column(Integer)
    label = Column(String(40))
    problemes = Column(JSON)
    solutions = Column(JSON)
    cultures_adaptees = Column(JSON)
    created_at = Column(DateTime, default=datetime.utcnow)


class PredictionLog(Base):
    __tablename__ = "prediction_logs"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    parcelle_id = Column(Integer, ForeignKey("parcelles.id", ondelete="SET NULL"), nullable=True)
    model_version = Column(String(40))
    input_features = Column(JSON)
    rendement_predicted = Column(Float)
    qualite_predicted = Column(Float)
    risk_level = Column(String(40))
    cost_estimate = Column(JSON)
    created_at = Column(DateTime, default=datetime.utcnow)


class MLModel(Base):
    """
    Modèle ML stocké en BD.

    file_path  : chemin du fichier .pkl sur disque (chargé par ml_service)
    is_current : modèle actuellement actif pour ce target
    is_active  : (legacy) gardé pour compat avec ancien code
    """
    __tablename__ = "ml_models"
    id         = Column(Integer, primary_key=True)
    target     = Column(String(40))            # ex: "rendement" ou "qualite"
    name       = Column(String(80))            # ex: "xgboost_rendement"
    version    = Column(String(40))            # ex: "1.0", "v10"
    file_path  = Column(String(500))           # chemin .pkl
    metrics    = Column(JSON)
    is_active  = Column(Boolean, default=False)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True)

    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True
    )

    action = Column(String(80))

    entity = Column(String(40))
    entity_id = Column(Integer)

    details = Column(JSON)

    created_at = Column(DateTime, default=datetime.utcnow)


class ObservationAgg(Base):
    __tablename__ = "observations_agg"
    id = Column(Integer, primary_key=True)
    id_genotype = Column(Integer, ForeignKey("genotypes.id_genotype"))
    id_site = Column(Integer, ForeignKey("sites.id_site"))
    # NEW v3 : management — granularité G × S × année × M
    id_management = Column(
        Integer,
        ForeignKey("managements.id_management"),
        nullable=True, index=True,
    )
    annee = Column(Integer)
    n_obs = Column(Integer)
    rendement_moy = Column(Float)
    rendement_std = Column(Float)
    qualite_moy = Column(Float)
    qualite_std = Column(Float)
    score_global_moy = Column(Float)
