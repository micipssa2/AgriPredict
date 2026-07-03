"""Schémas Pydantic pour les endpoints de paiement."""
from typing import Optional, Literal
from datetime import datetime
from pydantic import BaseModel, Field


# ════════════════════════════════════════════════════════════════════════════
# REQUÊTES — création de factures
# ════════════════════════════════════════════════════════════════════════════

class ImprovedQuoteIn(BaseModel):
    """Demande de devis Plan Amélioré (sans création de facture)."""
    latitude:  float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


class ImprovedInvoiceIn(BaseModel):
    """Création d'une facture Plan Amélioré."""
    latitude:  float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    wilaya:    str   = Field(min_length=2, max_length=80)
    commune:   str   = Field(min_length=2, max_length=80)
    address:   str   = Field(min_length=2, max_length=255)
    surface:   float = Field(ge=0, le=10000)
    phone:     str   = Field(min_length=8, max_length=20)


class CompleteInvoiceIn(BaseModel):
    full_name: str
    phone: str
    wilaya: str
    commune: str
    address: str
    crop_type: str
    surface: float
    issue_description: str
    latitude: Optional[float] = None  
    longitude: Optional[float] = None  


# ════════════════════════════════════════════════════════════════════════════
# ADMIN — actions de validation
# ════════════════════════════════════════════════════════════════════════════

class AdminApproveIn(BaseModel):
    note: Optional[str] = Field(default=None, max_length=500)


class AdminRejectIn(BaseModel):
    note: str = Field(min_length=2, max_length=500)


class AppointmentUpdateIn(BaseModel):
    status: Optional[Literal[
        "scheduled", "field_visit", "analysis", "completed", "cancelled"
    ]] = None
    appointment_date: Optional[datetime] = None
    admin_note: Optional[str] = Field(default=None, max_length=1000)


# ════════════════════════════════════════════════════════════════════════════
# RÉPONSES
# ════════════════════════════════════════════════════════════════════════════

class InvoiceOut(BaseModel):
    id:         int
    reference:  str
    plan_code:  str
    plan_name:  str
    amount:     float
    status:     str
    breakdown:  list = []
    metadata_:  dict = {}
    receipt_path: Optional[str] = None
    admin_note: Optional[str] = None
    created_at: datetime
    approved_at: Optional[datetime] = None
