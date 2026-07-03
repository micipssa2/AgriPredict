"""
Modèle pour les recommandations PDF envoyées par l'admin au farmer.

Représente un document PDF (bilan d'analyse sol + recommandations) que
l'admin upload et adresse à un agriculteur spécifique. Le farmer le voit
dans son espace /farmer/recommendations et peut le télécharger.
"""
from datetime import datetime
from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from app.database import Base


class FarmerRecommendation(Base):
    __tablename__ = "farmer_recommendations"

    id        = Column(Integer, primary_key=True)
    # Destinataire (le farmer)
    user_id   = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"),
                       index=True, nullable=False)
    # Auteur (l'admin) — SET NULL si l'admin est supprimé
    admin_id  = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"),
                       nullable=True)

    title       = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)

    # Métadonnées du fichier PDF
    pdf_filename = Column(String(255), nullable=False)   # nom original
    pdf_path     = Column(String(500), nullable=False)   # chemin disque
    pdf_size     = Column(Integer, nullable=True)        # taille en bytes

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    user  = relationship("User", foreign_keys=[user_id])
    admin = relationship("User", foreign_keys=[admin_id])
