"""
Services métier liés au paiement :
- génération de références de factures uniques et lisibles
- calcul de distance (Haversine) pour le Plan Amélioré
- calcul du devis Amélioré (déplacement + travail terrain + expert)
"""
import math
import random
from datetime import datetime
from sqlalchemy.orm import Session

from app.constants import (
    BASE_LATITUDE, BASE_LONGITUDE,
    PRICE_IMPROVED_TRAVEL_PER_100KM,
    PRICE_IMPROVED_FIELD_WORK,
)
from app.models.payment import Invoice


# ════════════════════════════════════════════════════════════════════════════
# RÉFÉRENCE FACTURE
# ════════════════════════════════════════════════════════════════════════════
def generate_invoice_reference(db: Session) -> str:
    """
    Génère une référence unique au format : FAC-YYYYMM-XXXX
    où XXXX est un compteur séquentiel pour le mois courant.

    On utilise un fallback aléatoire en cas de collision (très improbable).
    """
    now = datetime.utcnow()
    prefix = f"FAC-{now.year}{now.month:02d}"

    # Compter combien de factures existent déjà ce mois-ci
    count_this_month = (
        db.query(Invoice)
        .filter(Invoice.reference.like(f"{prefix}-%"))
        .count()
    )
    seq = count_this_month + 1
    ref = f"{prefix}-{seq:04d}"

    # Sécurité : si collision (parallélisme), on ajoute un suffixe aléatoire
    if db.query(Invoice).filter(Invoice.reference == ref).first():
        ref = f"{prefix}-{seq:04d}{random.randint(10, 99)}"

    return ref


# ════════════════════════════════════════════════════════════════════════════
# DISTANCE (Haversine)
# ════════════════════════════════════════════════════════════════════════════
def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """
    Distance entre deux points GPS, en kilomètres (formule de Haversine).
    Rapide et sans dépendance externe — précision largement suffisante
    pour estimer un déplacement routier.
    """
    R = 6371.0  # rayon Terre en km
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi    = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)

    a = (math.sin(dphi / 2) ** 2
         + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2)
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return R * c


def distance_from_base_km(latitude: float, longitude: float) -> float:
    """Distance entre la base Agripredict et le point demandé."""
    return haversine_km(BASE_LATITUDE, BASE_LONGITUDE, latitude, longitude)


# ════════════════════════════════════════════════════════════════════════════
# CALCUL DEVIS — PLAN AMÉLIORÉ
# ════════════════════════════════════════════════════════════════════════════
def compute_improved_quote(distance_km: float) -> dict:
    """
    Calcule le détail d'une facture Plan Amélioré.

    Règles (extraites du cahier des charges) :
      - Déplacement : ceil(distance / 100) * 500 DA
      - Travail terrain : 2000 DA forfait

    Retourne :
      {
        "distance_km": 234,
        "travel_cost": 1500,        # 3 tranches de 100 km
        "field_cost":  2000,
        "total":       5500,
        "breakdown":   [...]        # liste prête pour la facture
      }
    """
    distance_km = max(0.0, float(distance_km))
    tranches = math.ceil(distance_km / 100) if distance_km > 0 else 0

    travel_cost = tranches * PRICE_IMPROVED_TRAVEL_PER_100KM
    field_cost  = PRICE_IMPROVED_FIELD_WORK
    total       = travel_cost + field_cost

    breakdown = [
        {
            "label": f"Déplacement ({distance_km:.0f} km — "
                     f"{tranches} × 100 km)",
            "amount": travel_cost,
        },
        {"label": "Travail terrain (forfait)",      "amount": field_cost}
    ]

    return {
        "distance_km":   round(distance_km, 1),
        "tranches":      tranches,
        "travel_cost":   travel_cost,
        "field_cost":    field_cost,
        "total":         total,
        "breakdown":     breakdown,
    }
