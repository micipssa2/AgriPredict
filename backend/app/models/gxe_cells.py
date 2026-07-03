"""
Modèle GxECell — table pré-agrégée pour les analyses G×E rapides.

Une ligne = un point G × S × année × M, avec :
  - les IDs (pour filtrage rapide)
  - les LABELS lisibles déjà dénormalisés (pas de jointure côté requête)
  - les agrégats (mean, count, sum, sum²) — assez pour recalculer SS

Cette table est peuplée UNE FOIS par `scripts/rebuild_gxe_cells.py` à partir
d'`observations_agg`. Elle remplace les requêtes SQL coûteuses (4 jointures
+ GROUP BY sur 12 colonnes) par des SELECT directs sur ~300k lignes.
"""
from sqlalchemy import Column, Integer, String, Float, Index
from app.database import Base


class GxECell(Base):
    """Cellule G×S×année×M pré-agrégée — utilisée par le dashboard G×E."""
    __tablename__ = "gxe_cells"

    id = Column(Integer, primary_key=True)

    # ─── Clés filtrables ───
    id_categorie  = Column(Integer, index=True, nullable=False)
    id_espece     = Column(Integer, index=True, nullable=False)
    id_genotype   = Column(Integer, index=True, nullable=False)
    id_site       = Column(Integer, index=True, nullable=False)
    id_management = Column(Integer, index=True, nullable=True)
    annee         = Column(Integer, index=True, nullable=False)

    # ─── Labels lisibles dénormalisés (zéro jointure) ───
    nom_categorie = Column(String(120))
    nom_espece    = Column(String(120))
    nom_variete   = Column(String(160))
    nom_site      = Column(String(120))
    mgmt_label    = Column(String(120))

    # ─── Agrégats ───
    n             = Column(Integer)         # nombre d'observations dans la cellule
    rendement_moy = Column(Float)
    qualite_moy   = Column(Float)


# Index composés pour les filtres typiques
Index("ix_gxe_cells_cat_esp_year",  GxECell.id_categorie, GxECell.id_espece, GxECell.annee)
Index("ix_gxe_cells_esp_year",      GxECell.id_espece, GxECell.annee)
