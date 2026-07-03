"""
Moteur de diagnostic agronomique — version 4
Améliorations vs v3 :
  - Zones agro-écologiques algériennes calibrées (+ oasis)
  - Bonus espèces stratégiques algériennes
  - Module oasis : flag mode_oasis + salinité eau d'irrigation
  - Gel printanier pour hauts_plateaux / sublittoral
  - Warning salinisation secondaire (irrigation en zone aride)
  - default_texture_for_zone() comme fallback SoilGrids
  - Facteur sirocco / érosion éolienne (indicatif)
  - Raisons lisibles pour le fellah
"""
from typing import Tuple
import logging
logger = logging.getLogger(__name__)

# ════════════════════════════════════════════════════════════
# ZONES AGRO-ÉCOLOGIQUES ALGÉRIENNES
# ════════════════════════════════════════════════════════════

ZONES_ALGERIE = {
    "littoral":      {"label": "Littoral",       "pluvio_mm": (600, 900),  "regions": ["Alger", "Oran", "Annaba", "Béjaïa", "Tizi Ouzou"]},
    "sublittoral":   {"label": "Sublittoral",    "pluvio_mm": (400, 600),  "regions": ["Mitidja", "Chélif", "Souk Ahras"]},
    "hauts_plateaux":{"label": "Hauts Plateaux", "pluvio_mm": (250, 400),  "regions": ["Sétif", "Tiaret", "Mascara", "Tlemcen", "Constantine"]},
    "steppe":        {"label": "Steppe",         "pluvio_mm": (150, 300),  "regions": ["Djelfa", "Laghouat", "M'Sila", "Biskra nord"]},
    "sahara":        {"label": "Sahara",         "pluvio_mm": (0,   150),  "regions": ["Ouargla", "Ghardaïa", "Tamanrasset", "Adrar", "Biskra"]},
    "oasis":         {"label": "Oasis",          "pluvio_mm": (0,   100),  "regions": ["Touat", "Gourara", "M'Zab", "Ziban", "Souf"]},
}


# ════════════════════════════════════════════════════════════
# DÉTECTION TYPE DE SOL
# ════════════════════════════════════════════════════════════

def detect_soil_type(clay_pct=None, sand_pct=None, silt_pct=None,
                     mo_pct=None, ph=None) -> str:
    clay = clay_pct if clay_pct is not None else 25
    sand = sand_pct if sand_pct is not None else 45
    silt = silt_pct if silt_pct is not None else 30
    mo   = mo_pct   if mo_pct   is not None else 2.0
    ph_v = ph       if ph       is not None else 7.0
    if mo >= 5.0:                  return "Humifère"
    if ph_v >= 8.0 and clay < 30: return "Calcaire"
    if sand >= 70:                 return "Sableux"
    if clay >= 40:                 return "Argileux"
    if silt >= 50:                 return "Limoneux"
    return "Franc"


def default_texture_for_zone(zone: str) -> str:
    """Texture pédologique dominante par zone — fallback si SoilGrids indisponible."""
    _map = {
        "littoral":       "Argileux",
        "sublittoral":    "Limoneux",
        "hauts_plateaux": "Franc",
        "steppe":         "Sablo-limoneux",
        "sahara":         "Sableux",
        "oasis":          "Sableux",
    }
    return _map.get(zone, "Franc")


SOIL_TYPE_INFO = {
    "Sableux":  {
        "icone": "🟡", "description": "Léger, draine vite, peu fertile",
        "facteur": 0.75,
        "qualites": ["Drainage rapide", "Facile à travailler"],
        "defauts":  ["Retient peu l'eau", "Lessivage des nutriments"],
    },
    "Argileux": {
        "icone": "🟤", "description": "Lourd, retient l'eau, riche en éléments",
        "facteur": 0.95,
        "qualites": ["Bonne réserve d'eau", "Riche en minéraux"],
        "defauts":  ["Difficile à travailler", "Asphyxie en hiver"],
    },
    "Limoneux": {
        "icone": "🟠", "description": "Fertile et doux, idéal pour cultures",
        "facteur": 1.00,
        "qualites": ["Bonne fertilité", "Facile à cultiver"],
        "defauts":  ["Sensible à la battance"],
    },
    "Humifère": {
        "icone": "⚫", "description": "Très riche en matière organique",
        "facteur": 1.05,
        "qualites": ["Excellente fertilité", "Vie biologique intense"],
        "defauts":  ["Peut être acide"],
    },
    "Calcaire": {
        "icone": "⚪", "description": "Alcalin, riche en calcaire",
        "facteur": 0.85,
        "qualites": ["pH stable", "Bonne structure"],
        "defauts":  ["Fixation du phosphore", "Carences en fer/manganèse"],
    },
    "Franc": {
        "icone": "🟢", "description": "Équilibré, idéal pour la plupart des cultures",
        "facteur": 1.00,
        "qualites": ["Texture équilibrée", "Polyvalent"],
        "defauts":  [],
    },
}


# ════════════════════════════════════════════════════════════
# SCORE SOL
# ════════════════════════════════════════════════════════════

def compute_soil_score(sol: dict) -> int:
    score = 100

    ph = sol.get("ph", 7.0)
    if   ph < 5.0 or ph > 9.0: score -= 25
    elif ph < 5.5 or ph > 8.5: score -= 18
    elif ph < 6.0 or ph > 8.0: score -= 10
    elif ph < 6.5 or ph > 7.5: score -= 4

    sal = sol.get("salinite", 0.5)
    if   sal > 8.0: score -= 30
    elif sal > 4.0: score -= 22
    elif sal > 2.0: score -= 12
    elif sal > 1.0: score -= 5

    mo = sol.get("matiere_organique", 2.0)
    # MO = facteur limitant majeur de la fertilité → pénalités renforcées
    if   mo < 0.5: score -= 25
    elif mo < 1.0: score -= 18
    elif mo < 1.5: score -= 10
    elif mo < 2.0: score -= 4

    n = sol.get("azote", sol.get("azote_pct", 0.1))
    if   n < 0.03: score -= 12
    elif n < 0.05: score -= 8
    elif n < 0.08: score -= 4

    p = sol.get("phosphore", 20)
    if   p < 5:  score -= 10
    elif p < 10: score -= 6
    elif p < 15: score -= 3

    k = sol.get("potassium", 140)
    if   k < 60:  score -= 10
    elif k < 80:  score -= 6
    elif k < 120: score -= 3

    return max(0, min(100, score))


# ════════════════════════════════════════════════════════════
# FACTEUR CLIMAT
# ════════════════════════════════════════════════════════════

def climate_factor(climat: dict) -> Tuple[float, str]:
    if not climat:
        return 0.7, "climat inconnu"
    prec = climat.get("precipitation_totale", 400)
    tmax = climat.get("temperature_max", 30)

    if   prec < 150: fw, zone = 0.35, "saharien"
    elif prec < 250: fw, zone = 0.50, "aride"
    elif prec < 400: fw, zone = 0.70, "semi-aride"
    elif prec < 600: fw, zone = 0.87, "sub-humide"
    else:            fw, zone = 1.00, "humide"

    if   tmax > 45: ft, chaud = 0.45, "chaleur extrême"
    elif tmax > 40: ft, chaud = 0.68, "très chaud"
    elif tmax > 35: ft, chaud = 0.85, "chaud"
    else:           ft, chaud = 1.00, ""

    factor = fw * ft
    label  = zone if not chaud else f"{zone}, {chaud}"
    return round(factor, 3), label


def soil_type_factor(type_sol: str) -> Tuple[float, str]:
    info = SOIL_TYPE_INFO.get(type_sol, SOIL_TYPE_INFO["Franc"])
    return info["facteur"], info["description"]


# ════════════════════════════════════════════════════════════
# SCORE GLOBAL
# ════════════════════════════════════════════════════════════

def compute_global_score(sol: dict, climat: dict, type_sol: str = None) -> dict:
    soil_score = compute_soil_score(sol)
    clim_f, clim_label = climate_factor(climat)
    if not type_sol:
        type_sol = detect_soil_type(
            clay_pct=sol.get("clay_pct"), sand_pct=sol.get("sand_pct"),
            silt_pct=sol.get("silt_pct"), mo_pct=sol.get("matiere_organique"),
            ph=sol.get("ph"),
        )
    soil_f, _ = soil_type_factor(type_sol)
    final = max(0, min(100, int(round(soil_score * clim_f * soil_f))))
    return {
        "score_global":      final,
        "soil_score":        soil_score,
        "climate_factor":    round(clim_f, 2),
        "soil_type_factor":  round(soil_f, 2),
        "climate_label":     clim_label,
        "type_sol":          type_sol,
    }


def score_to_label(score: int) -> str:
    if score >= 85: return "Excellent"
    if score >= 70: return "Bon"
    if score >= 50: return "Moyen"
    if score >= 30: return "Mauvais"
    return "Critique"


# ════════════════════════════════════════════════════════════
# ARIDITÉ — COUCHE AFFICHAGE (indépendante du ML)
# ════════════════════════════════════════════════════════════
# IMPORTANT : ne PAS confondre avec `score_aridite` (feature ML alignée
# training, calculée dans ml_vocabulary.aridity_normalized). Ici on produit
# une CLASSE lisible et TOUJOURS cohérente avec la pluie affichée, pour
# supprimer la contradiction « 14 mm/an mais indice 0.38 = modéré ».

def aridity_class(precipitation_mm: float, temperature_moy: float = None) -> dict:
    p = precipitation_mm if precipitation_mm is not None else 400.0
    # Indice de De Martonne I = P / (T + 10) : transparent, reproductible
    de_martonne = None
    if temperature_moy is not None:
        de_martonne = round(p / (temperature_moy + 10.0), 2)

    if   p < 100: classe, pluvial = "Hyper-aride (désertique)", False
    elif p < 250: classe, pluvial = "Aride",                    False
    elif p < 400: classe, pluvial = "Semi-aride",               True
    elif p < 600: classe, pluvial = "Sub-humide",               True
    else:         classe, pluvial = "Humide",                   True

    return {
        "precipitation_mm":               round(p, 1),
        "indice_de_martonne":             de_martonne,
        "classe":                         classe,
        "agriculture_pluviale_possible":  pluvial,
    }


# ════════════════════════════════════════════════════════════
# FERTILITÉ — COUCHE AFFICHAGE (MO = facteur LIMITANT)
# ════════════════════════════════════════════════════════════

def compute_fertility(sol: dict) -> str:
    """Fertilité cohérente : sous 1 % de MO, le sol est épuisé et aucune
    autre variable (P, K, pH…) ne peut compenser → plafonné à 'Très faible'.
    La MO reste le facteur dominant au-dessus de ce seuil."""
    mo = sol.get("matiere_organique", 2.0)
    if mo < 1.0:
        return "Très faible"
    ph    = sol.get("ph", 7.0)
    azote = sol.get("azote", sol.get("azote_pct", 0.1))
    p     = sol.get("phosphore", 20)
    k     = sol.get("potassium", 140)
    pts  = 2 if mo >= 3.0 else (1 if mo >= 2.0 else 0)   # MO dominant ; 2 % = moyen
    pts += 1 if azote >= 0.12 else 0
    pts += 1 if p >= 20 else 0
    pts += 1 if k >= 150 else 0
    if ph >= 8.3 or ph <= 5.5:   # blocage d'assimilation
        pts -= 1
    if pts >= 4: return "Bonne"
    if pts >= 2: return "Moyenne"
    return "Faible"


# ════════════════════════════════════════════════════════════
# PROBLÈMES & SOLUTIONS
# ════════════════════════════════════════════════════════════

def detect_problems(sol: dict, climat: dict) -> list:
    problems = []
    ph = sol.get("ph", 7.0)
    if   ph < 5.5: problems.append({"code": "ph_acide",              "severity": "critical", "description": f"Sol très acide (pH {ph})"})
    elif ph < 6.5: problems.append({"code": "ph_legerement_acide",   "severity": "warning",  "description": f"pH légèrement acide ({ph})"})
    elif ph > 8.5: problems.append({"code": "ph_alcalin",            "severity": "critical", "description": f"Sol très alcalin (pH {ph})"})
    elif ph > 7.8: problems.append({"code": "ph_legerement_alcalin", "severity": "warning",  "description": f"pH légèrement alcalin ({ph})"})

    sal = sol.get("salinite", 0.5)
    if   sal > 4.0: problems.append({"code": "salinite_critique", "severity": "critical", "description": f"Salinité critique ({sal} dS/m)"})
    elif sal > 2.0: problems.append({"code": "salinite_elevee",   "severity": "warning",  "description": f"Salinité élevée ({sal} dS/m)"})

    mo = sol.get("matiere_organique", 2.0)
    if   mo < 1.0: problems.append({"code": "mo_critique", "severity": "critical", "description": f"MO très faible ({mo}%)"})
    elif mo < 1.5: problems.append({"code": "mo_faible",   "severity": "warning",  "description": f"MO faible ({mo}%)"})

    n = sol.get("azote", sol.get("azote_pct", 0.1))
    if n < 0.05: problems.append({"code": "azote_carence",    "severity": "warning", "description": f"Carence azotée ({n}%)"})

    p = sol.get("phosphore", 20)
    if p < 10: problems.append({"code": "phosphore_carence", "severity": "warning", "description": f"Phosphore très faible ({p} mg/kg)"})

    k = sol.get("potassium", 140)
    if k < 80: problems.append({"code": "potassium_carence", "severity": "warning", "description": f"Potassium faible ({k} mg/kg)"})

    if climat:
        prec  = climat.get("precipitation_totale", 400)
        tmax  = climat.get("temperature_max", 30)
        wind  = climat.get("vent_moyen_ms", 0.0)
        zone  = climat.get("zone_agro", "")
        irrig = sol.get("irrigation_mm", 0) or 0

        if   prec < 150:
            problems.append({"code": "stress_hydrique_severe",  "severity": "critical", "description": f"Stress hydrique sévère ({prec} mm/an)"})
        elif prec < 300:
            problems.append({"code": "deficit_pluviometrique",  "severity": "warning",  "description": f"Déficit pluviométrique ({prec} mm/an)"})

        if   tmax > 42:
            problems.append({"code": "stress_thermique_extreme","severity": "critical", "description": f"Chaleur extrême ({tmax}°C max)"})
        elif tmax > 38:
            problems.append({"code": "stress_thermique",        "severity": "warning",  "description": f"Stress thermique élevé ({tmax}°C max)"})

        # Gel printanier (hauts plateaux, steppe)
        tmin_printemps = climat.get("tmin_printemps", None)
        if tmin_printemps is not None and tmin_printemps < 0 and zone in ("hauts_plateaux", "sublittoral", "steppe"):
            problems.append({"code": "gel_printanier", "severity": "warning",
                             "description": f"Risque de gel printanier ({tmin_printemps}°C en avril)"})

        # Sirocco / érosion éolienne
        texture = sol.get("texture", "") or default_texture_for_zone(zone)
        if wind > 4.0 and texture in ("Sableux", "Sablo-limoneux"):
            problems.append({"code": "erosion_eolienne", "severity": "warning",
                             "description": f"Risque érosion éolienne (vent {wind:.1f} m/s, sol léger)"})

        # Salinisation secondaire (irrigation en zone aride sans drainage)
        if irrig > 200 and zone in ("sahara", "steppe", "oasis"):
            problems.append({"code": "risque_salinisation", "severity": "warning",
                             "description": "Risque de salinisation par irrigation en zone aride — drainage indispensable"})

    return problems


SOLUTIONS = {
    "ph_acide":                {"title": "Chaulage du sol",             "detail": "Apport de chaux (CaCO₃) à 2-4 t/ha."},
    "ph_legerement_acide":     {"title": "Correction pH légère",        "detail": "Chaux à 1-2 t/ha + matière organique."},
    "ph_alcalin":              {"title": "Acidification du sol",        "detail": "Soufre élémentaire 500-1000 kg/ha + MO acidifiante."},
    "ph_legerement_alcalin":   {"title": "Stabilisation pH",            "detail": "Engrais à effet acidifiant + apports MO."},
    "salinite_critique":       {"title": "Lessivage et drainage",       "detail": "Lessivage + drainage profond + gypse 3-5 t/ha."},
    "salinite_elevee":         {"title": "Gestion salinité",            "detail": "Lessivage périodique + variétés tolérantes."},
    "mo_critique":             {"title": "Restauration MO",             "detail": "Fumier 15-20 t/ha ou compost 8-10 t/ha sur 2-3 ans."},
    "mo_faible":               {"title": "Amélioration MO",             "detail": "Fumier 5-10 t/ha tous les 2 ans + couverture végétale."},
    "azote_carence":           {"title": "Fertilisation azotée",        "detail": "80-120 kg N/ha en 2-3 apports fractionnés."},
    "phosphore_carence":       {"title": "Apport phosphaté",            "detail": "Superphosphate triple 60-100 kg P₂O₅/ha."},
    "potassium_carence":       {"title": "Apport potassique",           "detail": "KCl 60-80 kg K₂O/ha."},
    "stress_hydrique_severe":  {"title": "Irrigation indispensable",    "detail": "Goutte-à-goutte + variétés tolérantes + paillage (mulching)."},
    "deficit_pluviometrique":  {"title": "Irrigation d'appoint",        "detail": "Irrigation aux phases critiques (floraison, grain)."},
    "stress_thermique":        {"title": "Adaptation thermique",        "detail": "Décaler le semis + variétés tolérantes à la chaleur."},
    "stress_thermique_extreme":{"title": "Cultures sous abri",          "detail": "Chaleur trop intense. Ombrage 50% + irrigation intensive."},
    "gel_printanier":          {"title": "Protection contre le gel",    "detail": "Décaler le semis après mi-avril. Tunnels ou voiles de protection pour maraîchères."},
    "erosion_eolienne":        {"title": "Brise-vent et couverture",    "detail": "Planter des haies brise-vent (cyprès, casuarina, tamaris). Mulch de surface."},
    "risque_salinisation":     {"title": "Drainage et lessivage",       "detail": "Installer un réseau de drainage avant irrigation intensive. Lessivage annuel hors saison."},
}


def get_solutions(problems: list) -> list:
    out, seen = [], set()
    for p in problems:
        code = p["code"]
        if code in seen or code not in SOLUTIONS:
            continue
        seen.add(code)
        s = SOLUTIONS[code]
        out.append({"problem_code": code, "title": s["title"], "detail": s["detail"]})
    return out


# ════════════════════════════════════════════════════════════
# CONTRAINTES PAR ESPÈCE
# ════════════════════════════════════════════════════════════

ESPECE_CONSTRAINTS = {
    # Céréales
    "Blé dur":             {"eau_min": 280, "ph_min": 6.0, "ph_max": 8.2, "sal_max": 4.0},
    "Blé tendre":          {"eau_min": 350, "ph_min": 6.0, "ph_max": 7.8, "sal_max": 3.0},
    "Orge":                {"eau_min": 220, "ph_min": 5.5, "ph_max": 8.5, "sal_max": 6.0},
    "Avoine":              {"eau_min": 300, "ph_min": 5.5, "ph_max": 7.5, "sal_max": 2.5},
    "Seigle":              {"eau_min": 250, "ph_min": 5.0, "ph_max": 7.5, "sal_max": 3.0},
    "Triticale":           {"eau_min": 300, "ph_min": 5.5, "ph_max": 8.0, "sal_max": 4.0},
    "Maïs":                {"eau_min": 500, "ph_min": 5.8, "ph_max": 7.5, "sal_max": 2.5},
    "Sorgho":              {"eau_min": 180, "ph_min": 5.5, "ph_max": 8.5, "sal_max": 5.0},
    "Mil pénicillaire":    {"eau_min": 150, "ph_min": 5.5, "ph_max": 8.0, "sal_max": 4.0},
    "Mil coracan":         {"eau_min": 200, "ph_min": 5.5, "ph_max": 7.5, "sal_max": 3.0},
    "Sarrasin":            {"eau_min": 300, "ph_min": 5.0, "ph_max": 7.0, "sal_max": 2.0},
    "Millet commun":       {"eau_min": 200, "ph_min": 5.5, "ph_max": 8.0, "sal_max": 4.0},
    "Millet des oiseaux":  {"eau_min": 200, "ph_min": 5.5, "ph_max": 8.0, "sal_max": 3.5},
    "Teff":                {"eau_min": 250, "ph_min": 5.5, "ph_max": 8.0, "sal_max": 3.0},
    # Légumineuses
    "Pois chiche":         {"eau_min": 200, "ph_min": 5.5, "ph_max": 8.5, "sal_max": 3.0},
    "Lentille":            {"eau_min": 250, "ph_min": 6.0, "ph_max": 8.0, "sal_max": 2.0},
    "Fève":                {"eau_min": 300, "ph_min": 6.0, "ph_max": 8.0, "sal_max": 2.0},
    "Haricot commun":      {"eau_min": 350, "ph_min": 6.0, "ph_max": 7.5, "sal_max": 1.5},
    "Pois":                {"eau_min": 300, "ph_min": 6.0, "ph_max": 7.5, "sal_max": 2.0},
    "Lupin blanc":         {"eau_min": 300, "ph_min": 5.0, "ph_max": 7.0, "sal_max": 2.0},
    "Niébé":               {"eau_min": 200, "ph_min": 5.5, "ph_max": 8.0, "sal_max": 3.0},
    "Pois d'Angole":       {"eau_min": 250, "ph_min": 5.5, "ph_max": 8.0, "sal_max": 3.0},
    "Soja":                {"eau_min": 450, "ph_min": 6.0, "ph_max": 7.0, "sal_max": 2.5},
    "Arachide":            {"eau_min": 400, "ph_min": 5.5, "ph_max": 7.0, "sal_max": 2.0},
    "Vesce ervilia":       {"eau_min": 250, "ph_min": 5.5, "ph_max": 8.0, "sal_max": 2.5},
    "Gesse":               {"eau_min": 300, "ph_min": 5.5, "ph_max": 8.0, "sal_max": 2.5},
    "Pois chiche sauvage": {"eau_min": 200, "ph_min": 5.5, "ph_max": 8.5, "sal_max": 2.5},
    "Haricot de Lima":     {"eau_min": 350, "ph_min": 6.0, "ph_max": 7.5, "sal_max": 1.5},
    "Haricot mungo":       {"eau_min": 300, "ph_min": 6.0, "ph_max": 7.5, "sal_max": 2.0},
    "Vesce commune":       {"eau_min": 280, "ph_min": 5.5, "ph_max": 8.0, "sal_max": 2.5},
    "Fenugrec":            {"eau_min": 250, "ph_min": 6.0, "ph_max": 8.0, "sal_max": 3.0},
    "Pois d'Angole sauvage":{"eau_min":250,"ph_min": 5.5, "ph_max": 8.0, "sal_max": 3.0},
    "Dolique":             {"eau_min": 250, "ph_min": 5.5, "ph_max": 8.0, "sal_max": 3.5},
    "Haricot cheval":      {"eau_min": 300, "ph_min": 5.5, "ph_max": 7.5, "sal_max": 2.0},
    # Maraîchères
    "Tomate":              {"eau_min": 400, "ph_min": 5.5, "ph_max": 7.5, "sal_max": 2.5},
    "Piment":              {"eau_min": 400, "ph_min": 6.0, "ph_max": 7.5, "sal_max": 2.0},
    "Courgette":           {"eau_min": 350, "ph_min": 6.0, "ph_max": 7.5, "sal_max": 2.5},
    "Potiron":             {"eau_min": 350, "ph_min": 6.0, "ph_max": 7.5, "sal_max": 2.5},
    "Concombre":           {"eau_min": 400, "ph_min": 6.0, "ph_max": 7.0, "sal_max": 2.0},
    "Carotte":             {"eau_min": 350, "ph_min": 6.0, "ph_max": 7.0, "sal_max": 2.0},
    "Oignon":              {"eau_min": 350, "ph_min": 6.0, "ph_max": 7.5, "sal_max": 2.0},
    "Ail":                 {"eau_min": 300, "ph_min": 6.0, "ph_max": 7.5, "sal_max": 2.0},
    "Aubergine":           {"eau_min": 400, "ph_min": 5.5, "ph_max": 7.5, "sal_max": 2.5},
    "Laitue":              {"eau_min": 350, "ph_min": 6.0, "ph_max": 7.0, "sal_max": 1.5},
    "Chou":                {"eau_min": 380, "ph_min": 6.0, "ph_max": 7.5, "sal_max": 2.0},
    "Épinard":             {"eau_min": 300, "ph_min": 6.0, "ph_max": 7.5, "sal_max": 3.0},
    "Persil":              {"eau_min": 300, "ph_min": 6.0, "ph_max": 7.5, "sal_max": 2.0},
    "Céleri":              {"eau_min": 400, "ph_min": 6.0, "ph_max": 7.0, "sal_max": 2.5},
    "Betterave":           {"eau_min": 350, "ph_min": 6.5, "ph_max": 7.5, "sal_max": 4.0},
    "Melon":               {"eau_min": 300, "ph_min": 6.0, "ph_max": 7.5, "sal_max": 3.0},
    "Pastèque":            {"eau_min": 300, "ph_min": 6.0, "ph_max": 7.5, "sal_max": 3.0},
    "Radis":               {"eau_min": 250, "ph_min": 6.0, "ph_max": 7.0, "sal_max": 2.0},
    "Navet":               {"eau_min": 300, "ph_min": 6.0, "ph_max": 7.5, "sal_max": 2.5},
    "Artichaut":           {"eau_min": 400, "ph_min": 6.0, "ph_max": 7.5, "sal_max": 3.0},
    # Arbres fruitiers
    "Olivier":             {"eau_min": 250, "ph_min": 6.0, "ph_max": 8.5, "sal_max": 4.0},
    "Pommier":             {"eau_min": 600, "ph_min": 6.0, "ph_max": 7.0, "sal_max": 1.5},
    "Pêcher":              {"eau_min": 500, "ph_min": 6.0, "ph_max": 7.5, "sal_max": 1.5},
    "Abricotier":          {"eau_min": 400, "ph_min": 6.0, "ph_max": 8.0, "sal_max": 2.0},
    "Oranger":             {"eau_min": 600, "ph_min": 5.5, "ph_max": 7.0, "sal_max": 2.0},
    "Citronnier":          {"eau_min": 550, "ph_min": 5.5, "ph_max": 7.0, "sal_max": 1.5},
    "Figuier":             {"eau_min": 300, "ph_min": 6.0, "ph_max": 8.0, "sal_max": 3.0},
    "Grenadier":           {"eau_min": 250, "ph_min": 5.5, "ph_max": 8.0, "sal_max": 4.0},
    "Jujubier":            {"eau_min": 200, "ph_min": 6.0, "ph_max": 8.5, "sal_max": 4.0},
    "Amandier":            {"eau_min": 300, "ph_min": 6.0, "ph_max": 8.0, "sal_max": 3.5},
    "Vigne":               {"eau_min": 300, "ph_min": 5.5, "ph_max": 8.0, "sal_max": 3.5},
    "Palmier dattier":     {"eau_min": 100, "ph_min": 6.0, "ph_max": 9.0, "sal_max": 6.0},
    "Cerisier":            {"eau_min": 600, "ph_min": 6.0, "ph_max": 7.5, "sal_max": 1.5},
    "Cognassier":          {"eau_min": 450, "ph_min": 6.0, "ph_max": 7.5, "sal_max": 2.0},
    "Néflier du Japon":    {"eau_min": 500, "ph_min": 6.0, "ph_max": 7.5, "sal_max": 1.5},
    "Pistachier vrai":     {"eau_min": 200, "ph_min": 6.5, "ph_max": 8.5, "sal_max": 4.0},
    "Figue de Barbarie":   {"eau_min":  80, "ph_min": 6.0, "ph_max": 8.5, "sal_max": 5.0},
    # Fourragères
    "Luzerne":             {"eau_min": 400, "ph_min": 6.5, "ph_max": 8.0, "sal_max": 4.0},
    "Trèfle d'Alexandrie": {"eau_min": 350, "ph_min": 6.0, "ph_max": 8.0, "sal_max": 3.0},
    "Ray-grass italien":   {"eau_min": 400, "ph_min": 5.5, "ph_max": 7.5, "sal_max": 2.5},
    "Sorgho du Soudan":    {"eau_min": 200, "ph_min": 5.5, "ph_max": 8.5, "sal_max": 5.0},
    "Kikuyu":              {"eau_min": 500, "ph_min": 5.5, "ph_max": 7.5, "sal_max": 2.5},
    "Brome":               {"eau_min": 300, "ph_min": 5.5, "ph_max": 7.5, "sal_max": 3.0},
    "Fétuque élevée":      {"eau_min": 350, "ph_min": 5.5, "ph_max": 7.5, "sal_max": 4.0},
    "Dactyle":             {"eau_min": 350, "ph_min": 5.5, "ph_max": 7.5, "sal_max": 3.0},
    "Sainfoin":            {"eau_min": 300, "ph_min": 6.5, "ph_max": 8.5, "sal_max": 2.5},
    "Chloris":             {"eau_min": 200, "ph_min": 5.5, "ph_max": 8.0, "sal_max": 4.0},
    "Alfa":                {"eau_min": 150, "ph_min": 6.0, "ph_max": 8.5, "sal_max": 4.0},
    "Atriplex":            {"eau_min":  80, "ph_min": 6.0, "ph_max": 9.0, "sal_max": 8.0},
    # Industrielles
    "Cotonnier":           {"eau_min": 450, "ph_min": 6.0, "ph_max": 8.5, "sal_max": 4.0},
    "Tournesol":           {"eau_min": 300, "ph_min": 5.5, "ph_max": 8.0, "sal_max": 3.0},
    "Colza":               {"eau_min": 400, "ph_min": 6.0, "ph_max": 7.5, "sal_max": 2.0},
    "Canne à sucre":       {"eau_min": 800, "ph_min": 6.0, "ph_max": 7.5, "sal_max": 3.0},
    "Henné":               {"eau_min": 150, "ph_min": 6.0, "ph_max": 8.5, "sal_max": 4.0},
}

_DEFAULT_CST = {"eau_min": 300, "ph_min": 5.5, "ph_max": 8.5, "sal_max": 3.0}


# ════════════════════════════════════════════════════════════
# ESPÈCES STRATÉGIQUES ALGÉRIENNES
# Bonus si la zone est compatible
# ════════════════════════════════════════════════════════════

ESPECES_STRATEGIQUES = {
    "Palmier dattier":   {"bonus": 0.05, "zones": ["sahara", "oasis"], "label": "culture stratégique Algérie (Deglet Nour)"},
    "Olivier":           {"bonus": 0.04, "zones": ["littoral", "sublittoral", "hauts_plateaux"], "label": "culture patrimoniale (Chemlal)"},
    "Figue de Barbarie": {"bonus": 0.05, "zones": ["steppe", "hauts_plateaux", "sahara"], "label": "culture xérophyte stratégique"},
    "Pistachier vrai":   {"bonus": 0.04, "zones": ["hauts_plateaux", "steppe", "sublittoral"], "label": "culture agroforestière valorisante"},
    "Grenadier":         {"bonus": 0.03, "zones": ["sublittoral", "hauts_plateaux", "steppe"], "label": "culture locale adaptée"},
    "Amandier":          {"bonus": 0.03, "zones": ["sublittoral", "hauts_plateaux"], "label": "agroforesterie méditerranéenne"},
    "Figuier":           {"bonus": 0.03, "zones": ["sublittoral", "hauts_plateaux", "littoral"], "label": "culture patrimoniale Algérie"},
    "Blé dur":           {"bonus": 0.03, "zones": ["hauts_plateaux", "sublittoral"], "label": "céréale stratégique nationale"},
    "Orge":              {"bonus": 0.03, "zones": ["hauts_plateaux", "steppe"], "label": "céréale résiliente semi-aride"},
    "Atriplex":          {"bonus": 0.04, "zones": ["steppe", "sahara"], "label": "arbuste fourrager anti-désertification"},
    "Alfa":              {"bonus": 0.04, "zones": ["steppe", "hauts_plateaux"], "label": "plante steppique de protection"},
    "Henné":             {"bonus": 0.04, "zones": ["oasis", "sahara"], "label": "culture oasienne traditionnelle"},
    "Jujubier":          {"bonus": 0.03, "zones": ["steppe", "sahara", "hauts_plateaux"], "label": "fruitier xérophyte local"},
    "Abricotier":        {"bonus": 0.03, "zones": ["sublittoral", "hauts_plateaux"], "label": "fruitier méditerranéen valorisant"},
}


# ════════════════════════════════════════════════════════════
# PRÉFÉRENCES TEXTURE & ZONE
# ════════════════════════════════════════════════════════════

TEXTURE_PREF = {
    "Pomme de terre":   ["Sablo-limoneux", "Sableux", "Grossière"],
    "Pastèque":         ["Sableux", "Sablo-limoneux", "Grossière"],
    "Melon":            ["Sablo-limoneux", "Grossière"],
    "Carotte":          ["Sablo-limoneux", "Sableux", "Grossière"],
    "Arachide":         ["Sableux", "Sablo-limoneux"],
    "Tournesol":        ["Limoneux", "Sablo-limoneux", "Moyenne"],
    "Maïs":             ["Limoneux", "Fine", "Moyenne"],
    "Luzerne":          ["Fine", "Limoneux", "Moyenne"],
    "Olivier":          ["Grossière", "Sablo-limoneux", "Limoneux"],
    "Palmier dattier":  ["Sableux", "Sablo-limoneux"],
    "Vigne":            ["Grossière", "Sablo-limoneux", "Limoneux"],
    "Betterave":        ["Fine", "Limoneux", "Moyenne"],
    "Canne à sucre":    ["Fine", "Limoneux"],
    "Fève":             ["Fine", "Moyenne"],
    "Blé dur":          ["Fine", "Limoneux", "Moyenne"],
    "Blé tendre":       ["Limoneux", "Fine", "Moyenne"],
    "Figue de Barbarie":["Sableux", "Sablo-limoneux", "Grossière"],
    "Pistachier vrai":  ["Grossière", "Sablo-limoneux"],
    "Amandier":         ["Grossière", "Sablo-limoneux", "Franc"],
    "Alfa":             ["Sablo-limoneux", "Sableux"],
    "Atriplex":         ["Sableux", "Sablo-limoneux"],
}

ZONE_PREF = {
    "Palmier dattier":   ["sahara", "oasis"],
    "Mil pénicillaire":  ["sahara", "steppe"],
    "Blé dur":           ["hauts_plateaux", "steppe", "sublittoral"],
    "Blé tendre":        ["littoral", "sublittoral", "hauts_plateaux"],
    "Orge":              ["hauts_plateaux", "steppe", "sublittoral"],
    "Triticale":         ["hauts_plateaux", "sublittoral"],
    "Oranger":           ["littoral", "sublittoral"],
    "Citronnier":        ["littoral", "sublittoral"],
    "Pommier":           ["sublittoral", "hauts_plateaux"],
    "Cerisier":          ["sublittoral", "littoral"],
    "Vigne":             ["littoral", "sublittoral"],
    "Olivier":           ["littoral", "sublittoral", "hauts_plateaux"],
    "Figuier":           ["sublittoral", "hauts_plateaux", "littoral"],
    "Artichaut":         ["littoral", "sublittoral"],
    "Tournesol":         ["hauts_plateaux", "sublittoral"],
    "Colza":             ["sublittoral", "hauts_plateaux"],
    "Tomate":            ["littoral", "sublittoral"],
    "Piment":            ["littoral", "sublittoral"],
    "Luzerne":           ["sublittoral", "hauts_plateaux", "littoral"],
    "Alfa":              ["steppe", "hauts_plateaux"],
    "Atriplex":          ["steppe", "sahara"],
    "Figue de Barbarie": ["steppe", "hauts_plateaux", "sahara"],
    "Pistachier vrai":   ["hauts_plateaux", "steppe", "sublittoral"],
    "Sorgho":            ["steppe", "hauts_plateaux"],
    "Sorgho du Soudan":  ["steppe", "sahara"],
    "Niébé":             ["sahara", "steppe"],
    "Arachide":          ["sahara", "steppe"],
    "Grenadier":         ["sublittoral", "hauts_plateaux", "steppe"],
    "Amandier":          ["sublittoral", "hauts_plateaux"],
    "Abricotier":        ["sublittoral", "hauts_plateaux"],
    "Jujubier":          ["steppe", "sahara", "hauts_plateaux"],
    "Henné":             ["oasis", "sahara"],
}

IRRIGABLE_CATEGORIES = {"Cultures maraîchères", "Arbres fruitiers", "Plantes industrielles"}


# ════════════════════════════════════════════════════════════
# SCORE CULTURE v4
# ════════════════════════════════════════════════════════════

def score_culture(genotype, espece_nom_commun: str, espece_categorie: str,
                  sol: dict, climat: dict) -> Tuple[float, str]:
    """
    Score pondéré additif v4.
    Nouveautés : mode_oasis, gel printanier, bonus stratégique, sirocco.
    """
    raisons_pos, raisons_neg = [], []

    sal      = sol.get("salinite", 0.5)
    ph       = sol.get("ph", 7.0)
    texture  = sol.get("texture", "")
    tmax     = (climat or {}).get("temperature_max", 30)
    tmin     = (climat or {}).get("temperature_min", 5)
    prec     = (climat or {}).get("precipitation_totale", 400)
    zone     = (climat or {}).get("zone_agro", "")
    wind     = (climat or {}).get("vent_moyen_ms", 0.0)
    tmin_prn = (climat or {}).get("tmin_printemps", None)    # temp. min avril
    mode_oasis = sol.get("mode_oasis", False)                # flag oasis
    irrig_sal  = sol.get("salinite_eau_irrigation", 0.0)     # salinité eau irrig (dS/m)

    irrig_mm       = sol.get("irrigation_mm", 0) or 0
    eau_disponible = prec + irrig_mm
    if mode_oasis:
        # En oasis, l'eau vient quasi entièrement de la nappe/seguia
        eau_disponible = irrig_mm if irrig_mm > 0 else prec

    tol_sec  = getattr(genotype, "tolerance_secheresse",  None) or 6.0
    tol_chal = getattr(genotype, "tolerance_chaleur",     None) or 6.0
    cycle    = getattr(genotype, "cycle_theorique_jours", None) or 130
    pot      = getattr(genotype, "potentiel_rendement",   None) or 35

    cst     = ESPECE_CONSTRAINTS.get(espece_nom_commun, _DEFAULT_CST)
    eau_min = cst["eau_min"]
    ph_min  = cst["ph_min"]
    ph_max  = cst["ph_max"]
    sal_max = cst["sal_max"]
    cat     = (espece_categorie or "").strip()

    # ── Texture fallback via zone ──
    if not texture and zone:
        texture = default_texture_for_zone(zone)

    # ════ Facteur eau (poids 0.30) ════
    ratio_eau = eau_disponible / max(eau_min, 1)

    if ratio_eau >= 1.3:
        f_water = 1.0
        raisons_pos.append(f"eau bien suffisante ({eau_disponible:.0f} mm)")
    elif ratio_eau >= 1.0:
        f_water = 0.85
    elif ratio_eau >= 0.7:
        f_water = 0.50 + (tol_sec / 10.0) * 0.30
        raisons_neg.append(f"eau limite ({eau_disponible:.0f} mm)")
    elif ratio_eau >= 0.4:
        # Déficit sévère — même irrigable, c'est risqué sans infrastructure
        if cat in IRRIGABLE_CATEGORIES:
            f_water = 0.25 + (tol_sec / 10.0) * 0.15
            raisons_neg.append("irrigation indispensable")
        else:
            f_water = 0.08 + (tol_sec / 10.0) * 0.12
            raisons_neg.append(f"eau très insuffisante ({eau_disponible:.0f} mm)")
    else:
        # ratio < 0.4 → déficit extrême (ex. 44 mm pour une plante à 400 mm)
        # Aucune culture non xérophyte ne peut survivre sans irrigation massive
        if cat in IRRIGABLE_CATEGORIES:
            f_water = 0.10 + (tol_sec / 10.0) * 0.08
            raisons_neg.append(f"eau critique ({eau_disponible:.0f} mm) — irrigation seule possible")
        else:
            f_water = 0.04 + (tol_sec / 10.0) * 0.06
            raisons_neg.append(f"eau critique ({eau_disponible:.0f} mm)")

    # ════ Facteur température (poids 0.25) ════
    if tmax > 42:
        f_temp = 0.10 + (tol_chal / 10.0) * 0.35
        raisons_neg.append(f"chaleur extrême ({tmax:.0f}°C)")
    elif tmax > 38:
        f_temp = 0.40 + (tol_chal / 10.0) * 0.45
        if tol_chal >= 8.0:
            raisons_pos.append("tolère la chaleur")
        else:
            raisons_neg.append(f"chaleur élevée ({tmax:.0f}°C)")
    elif tmax > 32:
        f_temp = 0.75 + (tol_chal / 10.0) * 0.25
    else:
        f_temp = 1.0

    # Gel en saison
    if tmin < -2 and cat in ("Cultures maraîchères", "Arbres fruitiers"):
        f_temp *= 0.55
        raisons_neg.append("risque de gel hivernal")

    # Gel printanier (hauts plateaux)
    if tmin_prn is not None and tmin_prn < 0 and cat in ("Cultures maraîchères", "Arbres fruitiers"):
        f_temp *= 0.75
        raisons_neg.append(f"gel printanier possible ({tmin_prn}°C en avril)")

    # ════ Facteur salinité sol (poids 0.18) ════
    if sal > sal_max * 1.5:
        f_sal = 0.15
        raisons_neg.append(f"sol trop salé ({sal:.1f} dS/m)")
    elif sal > sal_max:
        f_sal = 0.50 + (tol_sec / 10.0) * 0.20
        raisons_neg.append(f"sol légèrement trop salé ({sal:.1f})")
    elif sal > sal_max * 0.7:
        f_sal = 0.82
    else:
        f_sal = 1.0

    # Pénalité salinité eau d'irrigation (mode oasis)
    if mode_oasis and irrig_sal > 0:
        if irrig_sal > sal_max * 1.2:
            f_sal *= 0.70
            raisons_neg.append(f"eau d'irrigation salée ({irrig_sal:.1f} dS/m)")
        elif irrig_sal > sal_max * 0.8:
            f_sal *= 0.88

    # ════ Facteur pH (poids 0.15) ════
    if ph < ph_min or ph > ph_max:
        f_ph = 0.55
        raisons_neg.append(f"pH inadapté ({ph} hors [{ph_min}-{ph_max}])")
    elif ph < ph_min + 0.3 or ph > ph_max - 0.3:
        f_ph = 0.82
    else:
        f_ph = 1.0

    # ════ Facteur cycle vs eau (poids 0.07) ════
    if prec < 300 and cycle > 150:
        f_cycle = 0.65
        raisons_neg.append("cycle long pour zone sèche")
    else:
        f_cycle = 1.0

    # ════ Facteur érosion éolienne (poids 0.05) ════
    texture_ok = TEXTURE_PREF.get(espece_nom_commun)
    f_wind = 1.0
    if wind > 4.0 and texture in ("Sableux", "Sablo-limoneux"):
        # Cultures à couvert fragile pénalisées
        if cat in ("Céréales", "Cultures maraîchères"):
            f_wind = 0.80
            raisons_neg.append(f"vent fort / sol léger ({wind:.1f} m/s)")

    # ════ Score pondéré additif (qualité d'adéquation) ════
    score = (
        f_water * 0.30 +
        f_temp  * 0.25 +
        f_sal   * 0.18 +
        f_ph    * 0.15 +
        f_cycle * 0.07 +
        f_wind  * 0.05
    )

    # ════ LOI DU MINIMUM (Liebig) ════
    # L'eau, la chaleur et la salinité sont des facteurs LIMITANTS : une
    # culture privée d'eau ne peut pas être « rattrapée » par un bon pH.
    # Le modèle purement additif laissait ~0.55-0.70 du score intact même
    # à eau quasi nulle → cultures non viables affichées à 54-61 %. On
    # bride donc le score additif par le plus contraignant des facteurs.
    facteur_limitant = min(f_water, f_temp, f_sal)
    score = score * (0.30 + 0.70 * facteur_limitant)

    # ════ Drapeau de viabilité hydrique réelle (pluie seule vs irrigation) ════
    ratio_pluvial = prec / max(eau_min, 1)
    ratio_total   = eau_disponible / max(eau_min, 1)
    if ratio_pluvial < 0.4 and ratio_total >= 0.7:
        raisons_neg.append("viable UNIQUEMENT sous irrigation")
    elif ratio_pluvial < 0.4 and not mode_oasis:
        raisons_neg.append("non viable sans irrigation lourde")

    # ════ Bonus rendement (plafonné) ════
    if   pot >= 50: bonus = 0.03
    elif pot >= 40: bonus = 0.02
    elif pot >= 30: bonus = 0.01
    else:           bonus = 0.0
    score = min(1.0, score + bonus)

    # ════ Malus texture ════
    if texture_ok and texture and texture not in texture_ok:
        score *= 0.82
        raisons_neg.append(f"texture {texture} peu adaptée")

    # ════ Malus zone agro ════
    zone_ok = ZONE_PREF.get(espece_nom_commun)
    if zone_ok and zone and zone not in zone_ok:
        # Si la zone est sahara/steppe et l'espèce est typiquement méditerranéenne
        # → malus très fort (pas seulement ×0.75)
        zones_arides = {"sahara", "steppe", "oasis"}
        zones_froides = {"hauts_plateaux", "sublittoral", "littoral"}
        if zone in zones_arides and set(zone_ok).issubset(zones_froides | {"sublittoral", "littoral"}):
            score *= 0.45  # espèce méditerranéenne en zone saharienne → quasi-éliminée
            raisons_neg.append(f"espèce inadaptée au {zone} (zone préférentielle : {'/'.join(zone_ok[:2])})")
        else:
            score *= 0.75
            raisons_neg.append(f"hors zone préférentielle ({zone})")

    # ════ Bonus espèce stratégique algérienne ════
    strat = ESPECES_STRATEGIQUES.get(espece_nom_commun)
    if strat and zone in strat["zones"]:
        score = min(1.0, score + strat["bonus"])
        raisons_pos.append(strat["label"])

    score = max(0.0, min(1.0, round(score, 3)))

    # ── Raison résumée (lisible fellah) ──
    if raisons_pos and not raisons_neg:
        raison = " · ".join(raisons_pos[:2])
    elif raisons_neg:
        raison = " · ".join(raisons_neg[:2])
        if raisons_pos:
            raison += " / " + raisons_pos[0]
    else:
        raison = "Adaptation correcte aux conditions"

    return score, raison


# ════════════════════════════════════════════════════════════
# RECOMMANDATION CULTURES
# ════════════════════════════════════════════════════════════

def recommend_cultures(db, sol: dict, climat: dict, top_n: int = 6) -> list:
    try:
        from app.models.agro import Genotype, Espece, Categorie
        rows = (
            db.query(Genotype, Espece, Categorie)
            .join(Espece, Genotype.id_espece == Espece.id_espece)
            .outerjoin(Categorie, Espece.id_categorie == Categorie.id_categorie)
            .all()
        )
        results = []
        for g, e, c in rows:
            cat_name = c.nom if c else None
            s, r = score_culture(g, e.nom_commun, cat_name, sol, climat)
            zone = (climat or {}).get("zone_agro", "")
            # Seuil minimum adaptatif selon la zone
            seuil = 0.55 if zone in ("sahara", "oasis") else 0.45
            if s < seuil:
                continue
            results.append({
                "id_genotype":         g.id_genotype,
                "nom_variete":         g.nom_variete,
                "nom_commun":          e.nom_commun,
                "categorie":           cat_name,
                "score_compatibilite": s,
                "raison":              r,
                "strategique":         e.nom_commun in ESPECES_STRATEGIQUES,
            })

        results.sort(key=lambda x: x["score_compatibilite"], reverse=True)

        seen_species, out = set(), []
        for r in results:
            if r["nom_commun"] not in seen_species:
                seen_species.add(r["nom_commun"])
                out.append(r)
            if len(out) >= top_n:
                break
        return out

    except (KeyError, AttributeError, ValueError) as ex:
        logger.warning("Erreur recommend_cultures: %s", ex)
        return []


# ════════════════════════════════════════════════════════════
# AVERTISSEMENTS AGRONOMIQUES SUPPLÉMENTAIRES
# ════════════════════════════════════════════════════════════

def generate_warnings(sol: dict, climat: dict) -> list:
    """
    Avertissements contextuels supplémentaires (pour l'interface fellah).
    Ne se substituent pas aux problèmes — complètent le tableau de bord.
    """
    warnings = []
    zone    = (climat or {}).get("zone_agro", "")
    irrig   = sol.get("irrigation_mm", 0) or 0
    mode_oasis = sol.get("mode_oasis", False)

    if irrig > 200 and zone in ("sahara", "steppe", "oasis"):
        warnings.append({
            "type": "salinisation_secondaire",
            "message": (
                "⚠ Irrigation intensive en zone aride : risque de remontée capillaire "
                "et de salinisation progressive. Prévoir un réseau de drainage et "
                "un lessivage hivernal annuel."
            ),
        })

    if mode_oasis:
        sal_irrig = sol.get("salinite_eau_irrigation", 0.0)
        if sal_irrig > 2.0:
            warnings.append({
                "type": "qualite_eau_oasis",
                "message": (
                    f"⚠ Eau d'irrigation saline ({sal_irrig:.1f} dS/m) : "
                    "favoriser les cultures très tolérantes (palmier dattier, orge, betterave). "
                    "Augmenter la fraction de lessivage."
                ),
            })

    wind = (climat or {}).get("vent_moyen_ms", 0.0)
    if wind > 4.0 and zone in ("steppe", "hauts_plateaux", "sahara"):
        warnings.append({
            "type": "sirocco",
            "message": (
                f"⚠ Vents fréquents ({wind:.1f} m/s) : risque de sirocco et "
                "d'érosion éolienne. Recommander la plantation de haies brise-vent "
                "(cyprès, casuarina, tamaris)."
            ),
        })

    return warnings


# ════════════════════════════════════════════════════════════
# TABLEAU DE BORD FELLAH (texte simple)
# ════════════════════════════════════════════════════════════

def format_dashboard_fellah(diagnostic: dict, zone_label: str = "") -> str:
    """
    Génère un résumé lisible pour un agriculteur non spécialiste.
    Utilisé pour les exports PDF / SMS / affichage simplifié.
    """
    lines = []
    verdict = diagnostic.get("verdict", {})
    score   = verdict.get("score_global", 0)
    label   = verdict.get("label", "")
    type_sol = diagnostic.get("type_sol", "")
    zone_txt = f" à {zone_label}" if zone_label else ""

    lines.append(f"🌾 Diagnostic de votre parcelle{zone_txt}")
    lines.append(f"   Sol : {type_sol} — Score global : {score}/100 ({label})")

    aridite = diagnostic.get("indice_aridite", {})
    if aridite.get("classe"):
        lines.append(f"   Climat : {aridite['classe']} ({aridite.get('precipitation_mm', '?')} mm/an)"
                     f" — Fertilité : {diagnostic.get('fertilite', '?')}")

    viab = diagnostic.get("viabilite_hydrique", {})
    if viab.get("message"):
        lines.append("")
        lines.append(f"🚱 {viab['message']}")
    lines.append("")

    cultures = diagnostic.get("cultures_adaptees", [])
    if cultures:
        lines.append("✅ Cultures recommandées :")
        for i, c in enumerate(cultures[:6], 1):
            strat_mark = " ⭐" if c.get("strategique") else ""
            score_pct  = int(round(c["score_compatibilite"] * 100))
            lines.append(f"   {i}. {c['nom_commun']} ({c['nom_variete']}) — {score_pct}%{strat_mark}")
            lines.append(f"      {c['raison']}")
    else:
        msg = diagnostic.get("cultures_message") or "Aucune culture suffisamment adaptée trouvée."
        lines.append(f"⚠ {msg}")

    problemes = diagnostic.get("problemes", [])
    critiques = [p for p in problemes if p["severity"] == "critical"]
    warnings  = [p for p in problemes if p["severity"] == "warning"]

    if critiques:
        lines.append("")
        lines.append("🔴 Problèmes urgents :")
        for p in critiques:
            lines.append(f"   • {p['description']}")

    if warnings:
        lines.append("")
        lines.append("🟡 Points à surveiller :")
        for p in warnings:
            lines.append(f"   • {p['description']}")

    solutions = diagnostic.get("solutions", [])
    if solutions:
        lines.append("")
        lines.append("💡 Corrections conseillées :")
        for s in solutions[:4]:
            lines.append(f"   → {s['title']} : {s['detail']}")

    extra_warnings = diagnostic.get("avertissements", [])
    if extra_warnings:
        lines.append("")
        for w in extra_warnings:
            lines.append(w["message"])

    return "\n".join(lines)


# ════════════════════════════════════════════════════════════
# DIAGNOSTIC PRINCIPAL
# ════════════════════════════════════════════════════════════

def run_diagnostic(db, sol: dict, climat: dict, type_sol: str = None) -> dict:
    if not sol or not climat:
        return {
            "verdict":         {"score_global": 0, "label": "Erreur"},
            "type_sol":        None,
            "type_sol_info":   None,
            "score_breakdown": {},
            "problemes":       [{"code": "data_missing", "severity": "critical",
                                 "description": "Données sol ou climat manquantes"}],
            "solutions":       [],
            "cultures_adaptees": [],
            "avertissements":  [],
            "dashboard_fellah": "",
        }

    breakdown      = compute_global_score(sol, climat, type_sol=type_sol)
    score          = breakdown["score_global"]
    label          = score_to_label(score)
    type_sol_final = breakdown["type_sol"]
    problems       = detect_problems(sol, climat)
    solutions      = get_solutions(problems)
    cultures       = recommend_cultures(db, sol, climat)
    extra_warnings = generate_warnings(sol, climat)
    type_info      = SOIL_TYPE_INFO.get(type_sol_final, SOIL_TYPE_INFO["Franc"])

    zone     = (climat or {}).get("zone_agro", "")
    zone_lbl = ZONES_ALGERIE.get(zone, {}).get("label", zone)

    # ── Aridité, fertilité et viabilité hydrique cohérentes (affichage) ──
    prec   = (climat or {}).get("precipitation_totale", 400)
    t_moy  = (climat or {}).get("temperature_moy", (climat or {}).get("temperature_moyenne"))
    irrig  = sol.get("irrigation_mm", 0) or 0
    mode_oasis = sol.get("mode_oasis", False)

    aridite   = aridity_class(prec, t_moy)
    fertilite = compute_fertility(sol)

    if not aridite["agriculture_pluviale_possible"] and irrig <= 0 and not mode_oasis:
        viabilite = {
            "statut":  "non_viable_sans_irrigation",
            "message": (f"Climat {aridite['classe'].lower()} ({prec:.0f} mm/an) : "
                        "aucune culture de plein champ n'est viable en pluvial. "
                        "L'eau est le facteur limitant absolu — irrigation obligatoire."),
        }
    elif not aridite["agriculture_pluviale_possible"]:
        viabilite = {
            "statut":  "viable_sous_irrigation",
            "message": (f"Climat {aridite['classe'].lower()} : cultures envisageables "
                        "UNIQUEMENT sous irrigation maîtrisée et drainage."),
        }
    else:
        viabilite = {"statut": "viable_pluvial", "message": ""}

    # ── Caveat structure dynamique : MO < 1 % ⇒ structure instable ──
    qualites = list(type_info.get("qualites", []))
    defauts  = list(type_info.get("defauts", []))
    if sol.get("matiere_organique", 2.0) < 1.0:
        qualites = [q for q in qualites if "structure" not in q.lower()]
        if "Structure instable (MO < 1 %)" not in defauts:
            defauts.append("Structure instable (MO < 1 %)")

    # ── Message cultures explicite (ne jamais laisser une liste vide muette) ──
    if cultures:
        cultures_message = ""
    elif viabilite["statut"] == "non_viable_sans_irrigation":
        cultures_message = ("Aucune culture viable en pluvial sous ce climat. "
                            "Une culture n'est envisageable que sous irrigation maîtrisée.")
    else:
        cultures_message = ("Aucune culture suffisamment adaptée aux contraintes "
                            "actuelles de la parcelle.")

    # ── Verdict enrichi : le climat est un facteur BLOQUANT, pas une simple note ──
    verdict = {
        "score_global":  score,
        "label":         label,
        "viable_pluvial": viabilite["statut"] == "viable_pluvial",
        "interpretation": (
            "Score atteignable uniquement sous irrigation"
            if viabilite["statut"] != "viable_pluvial"
            else "Score en conditions pluviales"
        ),
    }

    result = {
        "verdict":       verdict,
        "type_sol":      type_sol_final,
        "type_sol_info": {
            "nom":         type_sol_final,
            "icone":       type_info["icone"],
            "description": type_info["description"],
            "qualites":    qualites,
            "defauts":     defauts,
        },
        "indice_aridite":     aridite,
        "fertilite":          fertilite,
        "viabilite_hydrique": viabilite,
        "score_breakdown": {
            "soil_score":       breakdown["soil_score"],
            "climate_factor":   breakdown["climate_factor"],
            "soil_type_factor": breakdown["soil_type_factor"],
            "climate_label":    breakdown["climate_label"],
        },
        "problemes":         problems,
        "solutions":         solutions,
        "cultures_adaptees": cultures,
        "cultures_message":  cultures_message,
        "avertissements":    extra_warnings,
        "zones_algerie":     ZONES_ALGERIE.get(zone),
    }

    result["dashboard_fellah"] = format_dashboard_fellah(result, zone_lbl)
    return result