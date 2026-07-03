"""Module models — exporte tous les modèles SQLAlchemy"""
from app.models.user import User, Role
from app.models.agro import Categorie, Espece, Genotype, Site, Sol, Climat, Management
from app.models.business import (
    Parcelle, DiagnosticReport, PredictionLog, MLModel,
    AuditLog, ObservationAgg,
)
from app.models.payment import Invoice, Subscription, Appointment
from app.models.recommendation_pdf import FarmerRecommendation
from app.models.research import Dataset, Analysis
from app.models.gxe_cells import GxECell   # NEW v7 — table pré-agrégée pour analyses rapides

__all__ = [
    "User", "Role",
    "Categorie", "Espece", "Genotype", "Site", "Sol", "Climat", "Management",
    "Parcelle", "DiagnosticReport", "PredictionLog", "MLModel",
    "AuditLog", "ObservationAgg",
    "Invoice", "Subscription", "Appointment",
    "FarmerRecommendation",
    "Dataset", "Analysis",
    "GxECell",  # NEW v7
]