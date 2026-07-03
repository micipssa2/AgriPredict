"""
Modèles métier liés au paiement :
- Invoice    : facture émise (en attente, approuvée, rejetée)
- Subscription : trace de chaque activation de plan (audit + historique)
- Appointment : rendez-vous lié à un plan Amélioré ou Complet
"""
from datetime import datetime
from sqlalchemy import (
    Column, Integer, String, Float, DateTime, ForeignKey, Text, JSON, Numeric
)
from sqlalchemy.orm import relationship
from app.database import Base


# ════════════════════════════════════════════════════════════════════════════
# INVOICE — Facture
# ════════════════════════════════════════════════════════════════════════════
class Invoice(Base):
    """
    Une facture est créée dès que l'utilisateur clique sur "Acheter".
    Elle reste en `pending` jusqu'à validation manuelle de l'admin
    (après que l'utilisateur ait payé via CCP/BaridiMob et envoyé son reçu).
    """
    __tablename__ = "invoices"

    id        = Column(Integer, primary_key=True)
    user_id   = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"),
                       nullable=False, index=True)

    # Référence unique lisible humain — ex: FAC-202605-0042
    reference = Column(String(40), unique=True, nullable=False, index=True)

    # 'predictions_pack' | 'standard' | 'improved' | 'complete'
    plan_code = Column(String(40), nullable=False)
    plan_name = Column(String(120), nullable=False)

    # Montant total TTC en DA
    amount    = Column(Numeric(10, 2), nullable=False)

    # Détail des lignes (utile surtout pour Amélioré : déplacement / terrain / expert)
    # Format : [{"label": "Déplacement (210 km)", "amount": 1050}, ...]
    breakdown = Column(JSON, default=list)

    # 'pending' | 'approved' | 'rejected'
    status      = Column(String(20), nullable=False, default="pending", index=True)

    # Chemin du reçu uploadé par l'utilisateur (optionnel — il peut aussi
    # passer par WhatsApp et l'admin valide manuellement)
    receipt_path = Column(String(500), nullable=True)

    # Commentaire libre de l'admin lors de l'approbation/rejet
    admin_note   = Column(Text, nullable=True)

    # Métadonnées spécifiques au plan (adresse RDV, surface, culture, etc.)
    # Pour Amélioré : {wilaya, commune, address, surface, phone, distance_km}
    # Pour Complet  : {wilaya, commune, address, crop_type, surface, issue}
    meta = Column("metadata", JSON, default=dict)

    created_at  = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at  = Column(DateTime, default=datetime.utcnow,
                         onupdate=datetime.utcnow, nullable=False)
    approved_at = Column(DateTime, nullable=True)

    user         = relationship("User", lazy="joined")


# ════════════════════════════════════════════════════════════════════════════
# SUBSCRIPTION — Trace d'activation
# ════════════════════════════════════════════════════════════════════════════
class Subscription(Base):
    """
    Trace immuable de chaque activation de plan suite à une approbation.
    L'état "courant" des crédits utilisateur vit sur `User`
    (diagnostics_remaining, prediction_credits) pour des raisons de
    performance et de simplicité ; cette table sert d'historique/audit.
    """
    __tablename__ = "subscriptions"

    id              = Column(Integer, primary_key=True)
    user_id         = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"),
                             nullable=False, index=True)
    invoice_id      = Column(Integer, ForeignKey("invoices.id", ondelete="CASCADE"),
                             nullable=False, index=True)

    plan_code       = Column(String(40), nullable=False)
    plan_name       = Column(String(120), nullable=False)

    # Combien d'unités ont été créditées au moment de l'activation
    diagnostics_granted = Column(Integer, default=0, nullable=False)
    predictions_granted = Column(Integer, default=0, nullable=False)

    status          = Column(String(20), default="active", nullable=False)
    activated_at    = Column(DateTime, default=datetime.utcnow, nullable=False)

    user            = relationship("User", lazy="joined", foreign_keys=[user_id])
    invoice         = relationship("Invoice", lazy="joined")


# ════════════════════════════════════════════════════════════════════════════
# APPOINTMENT — Rendez-vous (Plan Amélioré et Plan Complet)
# ════════════════════════════════════════════════════════════════════════════
class Appointment(Base):
    """
    Un rendez-vous est attaché à une facture de type 'improved' ou 'complete'.
    Il porte le workflow de visite terrain → analyse → rapport.
    """
    __tablename__ = "appointments"

    id          = Column(Integer, primary_key=True)
    user_id     = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"),
                         nullable=False, index=True)
    invoice_id  = Column(Integer, ForeignKey("invoices.id", ondelete="CASCADE"),
                         nullable=False, index=True)

    # 'scheduled' | 'field_visit' | 'analysis' | 'completed' | 'cancelled'
    status      = Column(String(20), default="scheduled", nullable=False, index=True)

    appointment_date  = Column(DateTime, nullable=True)

    wilaya            = Column(String(80))
    commune           = Column(String(80))
    address           = Column(String(255))
    crop_type         = Column(String(80))
    surface           = Column(Float)   # en hectares
    issue_description = Column(Text)

    admin_note  = Column(Text)
    created_at  = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at  = Column(DateTime, default=datetime.utcnow,
                         onupdate=datetime.utcnow, nullable=False)

    user        = relationship("User", lazy="joined")
    invoice     = relationship("Invoice", lazy="joined")
