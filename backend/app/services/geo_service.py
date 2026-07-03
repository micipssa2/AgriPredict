"""
Calcul de proximité géographique + zone agro-climatique.

Les fonctions historiques (haversine, find_nearest_site) sont conservées
pour ne RIEN casser. Les nouvelles fonctions (zone_agro_climatique,
aptitude_culturale, haversine_km, bearing_deg) sont ajoutées pour le
dashboard v3.
"""
import math
from sqlalchemy.orm import Session
from app.models.agro import Site


# ════════════════ FONCTIONS HISTORIQUES (inchangées) ════════════════

def haversine(lat1, lon1, lat2, lon2):
    """Distance grand-cercle en km entre deux points GPS."""
    R = 6371
    lat1, lon1, lat2, lon2 = map(math.radians, [lat1, lon1, lat2, lon2])
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    a = math.sin(dlat / 2)**2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2)**2
    return 2 * R * math.asin(math.sqrt(a))


def find_nearest_site(db: Session, lat: float, lon: float):
    sites = db.query(Site).all()
    if not sites:
        return None, None
    best = None
    best_d = float("inf")
    for s in sites:
        if s.latitude is None or s.longitude is None:
            continue
        d = haversine(lat, lon, s.latitude, s.longitude)
        if d < best_d:
            best_d = d
            best = s
    return best, round(best_d, 2) if best else (None, None)


# ════════════════ NOUVELLES FONCTIONS (additives) ════════════════

# Alias explicite « km » pour éviter toute ambiguïté côté appelant
haversine_km = haversine


def bearing_deg(lat1, lon1, lat2, lon2):
    """Cap (azimut) en degrés du point 1 vers le point 2."""
    φ1, φ2 = math.radians(lat1), math.radians(lat2)
    Δλ = math.radians(lon2 - lon1)
    y = math.sin(Δλ) * math.cos(φ2)
    x = math.cos(φ1) * math.sin(φ2) - math.sin(φ1) * math.cos(φ2) * math.cos(Δλ)
    θ = math.atan2(y, x)
    return (math.degrees(θ) + 360) % 360


def zone_agro_climatique(lat: float, lon: float) -> str:
    """
    Classification simplifiée des zones agro-climatiques d'Algérie selon
    la latitude. Modèle empirique éprouvé (Tell / Hauts Plateaux / Steppe / Sahara).
    """
    if lat is None:
        return ""
    if lat >= 36.5:
        return "Littoral — Méditerranéen humide"
    elif lat >= 35.0:
        return "Hauts Plateaux — Semi-aride"
    elif lat >= 33.5:
        return "Steppe — Aride"
    else:
        return "Saharien — Désertique"


def aptitude_culturale(zone: str) -> list:
    """Cultures recommandées par zone agro-climatique."""
    mapping = {
        "Littoral — Méditerranéen humide": [
            "Blé tendre", "Orge", "Olivier", "Vigne", "Agrumes",
            "Tomate", "Pomme de terre", "Légumineuses",
        ],
        "Hauts Plateaux — Semi-aride": [
            "Blé dur", "Orge", "Triticale", "Lentille",
            "Pois chiche", "Tournesol", "Sorgho",
        ],
        "Steppe — Aride": [
            "Orge", "Alfa", "Atriplex",
            "Pistachier", "Amandier résistant", "Cactus opuntia",
        ],
        "Saharien — Désertique": [
            "Dattier", "Henné",
            "Cultures sous serre", "Maraîchage irrigué",
        ],
    }
    return mapping.get(zone, [])
