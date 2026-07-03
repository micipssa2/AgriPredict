"""
ml_vocabulary.py — SOURCE UNIQUE DE VÉRITÉ pour les modèles ML v4 (Kaggle).

Tout le code (external_apis.py, prediction.py, parcelles.py, frontend) doit
utiliser CE fichier comme référentiel pour :
  • les catégories admises (validation stricte)
  • les plages numériques (clamp)
  • la normalisation des anciennes valeurs (compatibilité BD legacy)
  • la classification automatique climat → classe_climat / zone_agro

⚠️ NE PAS MODIFIER SANS MAJ DU MODÈLE ML.
⚠️ Les listes correspondent à features_schema_*.json des 10 espèces Kaggle.
"""
from typing import Literal, Optional


# ════════════════════════════════════════════════════════════════════════════
# CATÉGORIES — vocabulaire EXACT du training v4
# ════════════════════════════════════════════════════════════════════════════

# Nominale : 5 catégories
CLIMAT_CLASSES = [
    "aride",
    "humide",
    "hyper_aride",
    "semi_aride",
    "sub_humide",
]

# Pas dans le modèle mais utilisé pour métadonnées climat
ZONE_AGRO = [
    "littoral", "sublittoral", "hauts_plateaux", "steppe", "sahara",
]

# Nominale : 11 catégories
TYPES_SOL = [
    "Argileux",
    "Calcaire",
    "Limoneux",
    "Rouge méditerranéen",
    "Sableux",
    "Sablo-argileux",
    "Sablo-limoneux",
    "Sol brun",
    "Sol forestier",
    "Sol salin",
    "Sol steppique",
]

# Nominale : 3 catégories
TEXTURES = ["Fine", "Grossière", "Moyenne"]

# Nominale : 9 catégories
CLASSIFICATIONS_WRB = [
    "Arenosol",
    "Calcisol",
    "Cambisol",
    "Fluvisol",
    "Kastanozem",
    "Luvisol",
    "Solonchak",
    "Umbrisol",
    "Vertisol",
]

# ⚠️ Ordinale ! Ordre IMPORTANT (du pire au meilleur)
FERTILITES = ["Pauvre", "Moyen", "Riche"]

# Nominale : 7 catégories
TYPES_IRRIGATION = [
    "Aspersion",
    "Aspersion pilotée",
    "Complément",
    "Goutte-à-goutte",
    "Goutte-à-goutte piloté",
    "Pluvial",
    "Raie",
]

# Nominale : 16 catégories
SYSTEMES_CULTURE = [
    "Biologique",
    "Compost 10t/ha",
    "Compost 5t/ha",
    "Economique",
    "Haute azote",
    "Haute intensité",
    "Intensif",
    "Minimal",
    "Precision farming",
    "Semi-direct",
    "Semi-intensif",
    "Sous serre",
    "Sous serre climatisée",
    "Standard",
    "Sécurisation",
    "Traditionnel",
]

# Nominale : 6 catégories — type de traitement phytosanitaire
TYPES_TRAITEMENT = [
    "Aucun",
    "Complet",
    "Complet+",
    "Complet+biostimulant",
    "Fongicide",
    "Herbicide",
]

# Nominale : 5 zones agro-écologiques algériennes
# (alias de ZONE_AGRO : une seule source pour éviter toute divergence — les
#  deux listes avaient les mêmes membres dans des ordres différents)
ZONES_AGRO = ZONE_AGRO

# ⚠️ Ordinale ! Ordre IMPORTANT (du moins au plus intensif)
NIVEAUX_INTRANT = ["Très faible", "Faible", "Moyen", "Élevé", "Très élevé"]


# ════════════════════════════════════════════════════════════════════════════
# Type aliases pour Pydantic Literal
# ════════════════════════════════════════════════════════════════════════════

ClimatClasseType = Literal[
    "aride", "humide", "hyper_aride", "semi_aride", "sub_humide"
]
ZoneAgroType = Literal[
    "littoral", "sublittoral", "hauts_plateaux", "steppe", "sahara"
]
TextureType = Literal["Fine", "Grossière", "Moyenne"]
FertiliteType = Literal["Pauvre", "Moyen", "Riche"]
IrrigationType = Literal[
    "Aspersion", "Aspersion pilotée", "Complément",
    "Goutte-à-goutte", "Goutte-à-goutte piloté", "Pluvial", "Raie",
]
SystemeCultureType = Literal[
    "Biologique", "Compost 10t/ha", "Compost 5t/ha", "Economique",
    "Haute azote", "Haute intensité", "Intensif", "Minimal",
    "Precision farming", "Semi-direct", "Semi-intensif", "Sous serre",
    "Sous serre climatisée", "Standard", "Sécurisation", "Traditionnel",
]
NiveauIntrantType = Literal[
    "Très faible", "Faible", "Moyen", "Élevé", "Très élevé"
]


# ════════════════════════════════════════════════════════════════════════════
# PLAGES NUMÉRIQUES — bornes alignées sur les schemas Kaggle
# ════════════════════════════════════════════════════════════════════════════

RANGES = {
    # Climat
    "temperature_moy":       (12.0, 25.0),
    "temperature_min":       (0.0, 17.0),
    "temperature_max":       (22.0, 50.0),
    "precipitation_totale":  (10.0, 1000.0),
    "humidite_moyenne":      (15.0, 90.0),
    "rayonnement_solaire":   (10.0, 30.0),
    "vent_moyen":            (0.0, 6.0),
    "score_aridite":         (0.00, 1.00),     # NORMALISÉ 0-1

    # Sol
    "ph":                    (5.0, 9.0),
    "salinite":              (0.0, 6.0),
    "matiere_organique":     (0.0, 5.0),
    "azote":                 (0.00, 0.25),
    "phosphore":             (5, 40),
    "potassium":             (50, 300),

    # Génotype
    "cycle_theorique_jours": (48, 275),
    "rust_resistance":       (5.0, 9.0),
    "tolerance_secheresse":  (5.5, 9.5),
    "tolerance_chaleur":     (5.0, 9.5),
    "potentiel_rendement":   (13.0, 85.0),
    "annee_inscription":     (1960, 2017),

    # Management (Quantité d'irrigation alignée sur schema : 0-1500)
    "quantite_irrigation":     (0, 1500),
    "freq_irrigation":         (0, 5),
    "fertilisation_azote":     (0, 150),
    "fertilisation_phosphore": (0, 110),
    "fertilisation_potassium": (0, 120),
    "nb_apports_N":            (0, 4),
    "dose_traitement":         (0.0, 3.0),

    # Géo / altitude
    "altitude_m":              (0, 1500),
}


def clamp(value, key: str):
    """Borne une valeur numérique selon RANGES."""
    if value is None:
        return None
    if key not in RANGES:
        return value
    lo, hi = RANGES[key]
    try:
        return max(lo, min(float(value), hi))
    except (TypeError, ValueError):
        return None


# ════════════════════════════════════════════════════════════════════════════
# NORMALISATION — anciens libellés BD → vocabulaire strict v4
# ════════════════════════════════════════════════════════════════════════════

# Fertilité : 3 valeurs (ORDINALE — ordre = Pauvre < Moyen < Riche)
_FERTILITE_LEGACY = {
    "riche": "Riche", "élevée": "Riche", "élevé": "Riche",
    "elevee": "Riche", "eleve": "Riche", "bonne": "Riche",
    "très bonne": "Riche", "tres bonne": "Riche", "haute": "Riche",
    "moyenne": "Moyen", "moyen": "Moyen", "medium": "Moyen", "normale": "Moyen",
    "pauvre": "Pauvre", "faible": "Pauvre", "très faible": "Pauvre",
    "tres faible": "Pauvre", "tf": "Pauvre", "mauvaise": "Pauvre",
    "low": "Pauvre",
}

# Classe climat : 5 valeurs nominales
_CLIMAT_CLASSE_LEGACY = {
    "humide": "humide", "tempéré": "humide", "tempere": "humide",
    "sub-humide": "sub_humide", "sub_humide": "sub_humide", "subhumide": "sub_humide",
    "méditerranéen": "sub_humide", "mediterraneen": "sub_humide",
    "semi-aride": "semi_aride", "semi_aride": "semi_aride", "semi aride": "semi_aride",
    "aride": "aride", "aride méditerranéen": "aride", "aride mediterraneen": "aride",
    "hyper-aride": "hyper_aride", "hyper_aride": "hyper_aride", "hyperaride": "hyper_aride",
    "saharien": "hyper_aride", "désertique": "hyper_aride", "desertique": "hyper_aride",
}

# Irrigation : 7 valeurs nominales (attention au tiret cadratin)
_IRRIGATION_LEGACY = {
    "goutte": "Goutte-à-goutte",
    "goutte-à-goutte": "Goutte-à-goutte",
    "goutte a goutte": "Goutte-à-goutte",
    "gouttes": "Goutte-à-goutte",
    "drip": "Goutte-à-goutte",
    "goutte-à-goutte piloté": "Goutte-à-goutte piloté",
    "goutte pilote": "Goutte-à-goutte piloté",
    "drip pilote": "Goutte-à-goutte piloté",
    "aspersion": "Aspersion", "sprinkler": "Aspersion",
    "aspersion pilotée": "Aspersion pilotée",
    "aspersion pilote": "Aspersion pilotée",
    "pivot": "Aspersion pilotée",
    "pluvial": "Pluvial", "pluviale": "Pluvial", "sec": "Pluvial",
    "complément": "Complément", "complement": "Complément", "appoint": "Complément",
    "raie": "Raie", "submersion": "Raie", "gravitaire": "Raie",
}

# Système de culture : 16 valeurs nominales
_SYSTEME_LEGACY = {
    "biologique": "Biologique", "bio": "Biologique",
    "precision farming": "Precision farming", "précision": "Precision farming",
    "standard": "Standard", "conventionnel": "Standard", "normal": "Standard",
    "traditionnel": "Traditionnel",
    "semi-intensif": "Semi-intensif", "semi_intensif": "Semi-intensif",
    "intensif": "Intensif",
    "haute intensité": "Haute intensité", "haute intensite": "Haute intensité",
    "haute azote": "Haute azote", "haut azote": "Haute azote",
    "minimal": "Minimal", "extensif": "Minimal",
    "economique": "Economique", "économique": "Economique",
    "sous serre": "Sous serre", "serre": "Sous serre",
    "sous serre climatisée": "Sous serre climatisée",
    "sous serre climatisee": "Sous serre climatisée",
    "semi-direct": "Semi-direct", "semi_direct": "Semi-direct", "no-till": "Semi-direct",
    "sécurisation": "Sécurisation", "securisation": "Sécurisation",
    "compost 5t/ha": "Compost 5t/ha", "compost 5": "Compost 5t/ha", "compost 5t": "Compost 5t/ha",
    "compost 10t/ha": "Compost 10t/ha", "compost 10": "Compost 10t/ha", "compost 10t": "Compost 10t/ha",
}

# Niveau d'intrant : 5 valeurs ordinales
_INTRANT_LEGACY = {
    "moyen": "Moyen", "moyenne": "Moyen", "medium": "Moyen", "normal": "Moyen",
    "faible": "Faible", "low": "Faible", "bas": "Faible",
    "élevé": "Élevé", "élevée": "Élevé", "eleve": "Élevé", "elevee": "Élevé",
    "high": "Élevé", "fort": "Élevé",
    "très élevé": "Très élevé", "tres eleve": "Très élevé",
    "très élevée": "Très élevé", "very high": "Très élevé",
    "très faible": "Très faible", "tres faible": "Très faible", "very low": "Très faible",
    "nul": "Très faible", "aucun": "Très faible",
}


def _normalize_with_table(value: Optional[str], table: dict, default: str) -> str:
    """Normalise une chaîne via une table de correspondance (case-insensitive)."""
    if not value:
        return default
    key = str(value).strip().lower()
    return table.get(key, default)


def normalize_fertilite(v: Optional[str]) -> str:
    if v in FERTILITES:
        return v
    return _normalize_with_table(v, _FERTILITE_LEGACY, "Moyen")


def normalize_classe_climatique(v: Optional[str]) -> str:
    if v in CLIMAT_CLASSES:
        return v
    return _normalize_with_table(v, _CLIMAT_CLASSE_LEGACY, "semi_aride")


def normalize_irrigation(v: Optional[str]) -> str:
    if v in TYPES_IRRIGATION:
        return v
    return _normalize_with_table(v, _IRRIGATION_LEGACY, "Pluvial")


def normalize_systeme(v: Optional[str]) -> str:
    if v in SYSTEMES_CULTURE:
        return v
    return _normalize_with_table(v, _SYSTEME_LEGACY, "Standard")


def normalize_intrant(v: Optional[str]) -> str:
    if v in NIVEAUX_INTRANT:
        return v
    return _normalize_with_table(v, _INTRANT_LEGACY, "Moyen")


def normalize_type_traitement(v: Optional[str]) -> str:
    """Type de traitement phytosanitaire — défaut 'Aucun'."""
    if v in TYPES_TRAITEMENT:
        return v
    return "Aucun"


def normalize_zone_agro(v: Optional[str]) -> str:
    """Zone agro-écologique — défaut 'hauts_plateaux' (la plus représentée)."""
    if v in ZONES_AGRO:
        return v
    return "hauts_plateaux"


def normalize_texture(v: Optional[str]) -> str:
    """Texture admet 3 valeurs strictes (Fine, Grossière, Moyenne)."""
    if v in TEXTURES:
        return v
    if not v:
        return "Moyenne"
    s = str(v).strip().lower()
    if s in ("fine", "argileuse"):       return "Fine"
    if s in ("grossière", "grossiere", "sableuse", "sablo-limoneux", "sablo-limoneuse"):
        return "Grossière"
    if s in ("moyenne", "limoneuse"):    return "Moyenne"
    return "Moyenne"


def normalize_type_sol(v: Optional[str]) -> str:
    """Type de sol admet 11 valeurs strictes du modèle v4."""
    if v in TYPES_SOL:
        return v
    if not v:
        return "Limoneux"
    s = str(v).strip().lower()
    # Heuristique : essayer de matcher par mots-clés
    if "sablo-lim" in s or "sablo lim" in s: return "Sablo-limoneux"
    if "sablo-arg" in s or "sablo arg" in s: return "Sablo-argileux"
    if "rouge" in s or "med" in s:           return "Rouge méditerranéen"
    if "argil" in s:                         return "Argileux"
    if "calc" in s:                          return "Calcaire"
    if "sabl" in s:                          return "Sableux"
    if "sal" in s:                           return "Sol salin"
    if "forest" in s:                        return "Sol forestier"
    if "stepp" in s:                         return "Sol steppique"
    if "brun" in s:                          return "Sol brun"
    if "limon" in s:                         return "Limoneux"
    return "Limoneux"


def normalize_classification(v: Optional[str]) -> str:
    """Classification WRB admet 9 valeurs strictes."""
    if v in CLASSIFICATIONS_WRB:
        return v
    if not v:
        return "Cambisol"
    s = str(v).strip().lower()
    for cls in CLASSIFICATIONS_WRB:
        if cls.lower() in s:
            return cls
    return "Cambisol"


# ════════════════════════════════════════════════════════════════════════════
# CLASSIFICATION AUTO — calculs depuis valeurs brutes
# ════════════════════════════════════════════════════════════════════════════

def aridity_de_martonne(t_moy: float, p_total: float) -> float:
    if t_moy is None or p_total is None:
        return 0.5
    return round(p_total / max(t_moy + 10, 1), 2)


def aridity_normalized(t_moy: float, p_total: float) -> float:
    """Score d'aridité normalisé 0-1 (convention agronomique standard) :
       - 0.0 = humide   (climat favorable, beaucoup d'eau)
       - 1.0 = hyper-aride (climat sec, désertique)

    Basé sur l'indice de De Martonne I = P / (T + 10), aligné sur les seuils
    de classification De Martonne :
       I = 0   (désert)      → score 1.0
       I = 5   (hyper-aride) → score ~0.87
       I = 10  (aride)       → score ~0.75
       I = 20  (semi-aride)  → score 0.5
       I = 30  (sub-humide)  → score ~0.25
       I = 40+ (humide)      → score ~0.0

    ⚠️ C'EST CETTE valeur (0-1) qui est la feature ML `score_aridite`,
       PAS l'indice De Martonne brut renvoyé par aridity_de_martonne().
       Ne jamais stocker le De Martonne brut sous la clé `score_aridite`
       (c'était l'origine du « 0.38 » incohérent côté diagnostic).
    """
    i = aridity_de_martonne(t_moy, p_total)
    # Normalisation : seuil "humide pur" calé sur I=40
    humidity = min(max(i / 40.0, 0.0), 1.0)
    return round(1.0 - humidity, 3)


def classify_climate(t_moy: float, p_total: float) -> str:
    """Classification De Martonne → vocabulaire strict v4 (5 classes)."""
    i = aridity_de_martonne(t_moy, p_total)
    if i >= 30:  return "humide"
    if i >= 20:  return "sub_humide"
    if i >= 10:  return "semi_aride"
    if i >= 5:   return "aride"
    return "hyper_aride"


def zone_agro_from_lat(lat: float) -> str:
    """Zone agro-climatique algérienne d'après la latitude."""
    if lat is None:
        return "hauts_plateaux"
    if lat >= 36.3:  return "littoral"
    if lat >= 35.0:  return "sublittoral"
    if lat >= 33.5:  return "hauts_plateaux"
    if lat >= 32.0:  return "steppe"
    return "sahara"


def fertilite_from_soil(ph: float, mo: float, n: float) -> str:
    """Estime la fertilité depuis pH, MO et azote → vocabulaire v4 (Pauvre/Moyen/Riche)."""
    score = 0
    # pH optimal 6-7.5
    if ph is not None and 6.0 <= ph <= 7.5:   score += 2
    elif ph is not None and 5.5 <= ph <= 8.0: score += 1
    # MO élevé bon
    if mo is not None and mo >= 3:             score += 2
    elif mo is not None and mo >= 1.5:         score += 1
    # Azote
    if n is not None and n >= 0.15:            score += 2
    elif n is not None and n >= 0.08:          score += 1

    if score >= 5: return "Riche"
    if score >= 2: return "Moyen"
    return "Pauvre"