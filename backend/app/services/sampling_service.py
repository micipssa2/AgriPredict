import math
 
 
def _point_in_polygon(lat, lon, polygon):
    """Test ray casting : le point (lat, lon) est-il dans le polygone ?
    polygon = liste de dicts {lat, lng}"""
    if not polygon or len(polygon) < 3:
        return True
    inside = False
    n = len(polygon)
    j = n - 1
    for i in range(n):
        xi, yi = polygon[i]["lng"], polygon[i]["lat"]
        xj, yj = polygon[j]["lng"], polygon[j]["lat"]
        intersect = ((yi > lat) != (yj > lat)) and \
                    (lon < (xj - xi) * (lat - yi) / (yj - yi + 1e-12) + xi)
        if intersect:
            inside = not inside
        j = i
    return inside
 
 
def generate_sampling_grid(lat, lon, surface_ha=1.0, polygon=None):
    """Génère ~12 points/ha.
    Si polygon fourni : ne garde que les points DANS le polygone (filtrage).
    Sinon : grille carrée centrée sur (lat, lon).
    """
    n_pts = max(8, int(round(12 * surface_ha)))
 
    # Bounding box
    if polygon and len(polygon) >= 3:
        lats = [p["lat"] for p in polygon]
        lons = [p["lng"] for p in polygon]
        lat_min, lat_max = min(lats), max(lats)
        lon_min, lon_max = min(lons), max(lons)
    else:
        radius_m = math.sqrt(surface_ha * 10000) / 2
        deg_lat = 1 / 111320
        deg_lon = 1 / (111320 * math.cos(math.radians(lat)))
        lat_min, lat_max = lat - radius_m * deg_lat, lat + radius_m * deg_lat
        lon_min, lon_max = lon - radius_m * deg_lon, lon + radius_m * deg_lon
 
    # Densité de la grille (un peu plus dense pour compenser le filtrage)
    side = max(4, math.ceil(math.sqrt(n_pts * 1.5)))
    pts = []
    for i in range(side):
        for j in range(side):
            t_lat = lat_min + (lat_max - lat_min) * (i + 0.5) / side
            t_lon = lon_min + (lon_max - lon_min) * (j + 0.5) / side
            if polygon and not _point_in_polygon(t_lat, t_lon, polygon):
                continue
            pts.append({
                "id": len(pts) + 1,
                "lat": round(t_lat, 6),
                "lon": round(t_lon, 6),
                "label": f"P{len(pts) + 1}",
            })
 
    # Si filtrage trop agressif, fallback sans polygone
    if polygon and len(pts) < 6:
        return generate_sampling_grid(lat, lon, surface_ha, polygon=None)
 
    return pts[:n_pts]
 
 
def sampling_instructions():
    return [
        {"step": 1, "title": "Préparer le matériel",
         "detail": "Tarière propre, sceau plastique, sacs étiquetés, GPS"},
        {"step": 2, "title": "Profondeur",
         "detail": "0-30 cm pour cultures annuelles, 0-60 cm pour arbres fruitiers"},
        {"step": 3, "title": "Suivre la grille",
         "detail": "Visiter chaque point GPS. Prélever 200 g par point."},
        {"step": 4, "title": "Mélanger",
         "detail": "Vider tous les prélèvements dans un sceau, mélanger uniformément"},
        {"step": 5, "title": "Échantillon final",
         "detail": "Prélever 500 g du mélange. Étiqueter (parcelle, date, profondeur). Sécher à l'air."},
        {"step": 6, "title": "Envoyer au labo",
         "detail": "Sous 7 jours. Conserver à l'abri de l'humidité."},
    ]
 


def nearby_labs(lat=None, lon=None):
    return [
        {"name": "Laboratoire d'Analyses agricoles",
         "city": "Kouran Boufarik W Blida", 
         "phone": "+213 770 70 35 95",
         "email": "m.kourdou@soilnco.com",
         "estimated_cost_da": 5000,
         "analyses": "sol,eau,...."},  
    ]


# ════════════════ COÛT MANAGEMENT ════════════════

PRICES = {
    "azote_kg": 90, "phosphore_kg": 110, "potassium_kg": 100,
    "irrigation_mm": 2.5, "traitement_dose": 1500,
    "labour_ha": 4500, "semis_ha": 3500, "recolte_ha": 6000,
}

SYSTEME_MULT = {
    "Standard": 1.0, "Biologique": 0.75, "Traditionnel": 0.6,
    "Semi-intensif": 1.15, "Precision farming": 1.4,
}


def estimate_management_cost(payload):
    n = payload.get("fertilisation_azote", 0) * PRICES["azote_kg"]
    p = payload.get("fertilisation_phosphore", 0) * PRICES["phosphore_kg"]
    k = payload.get("fertilisation_potassium", 0) * PRICES["potassium_kg"]
    fert = n + p + k
    irrig = payload.get("quantite_irrigation", 0) * PRICES["irrigation_mm"]
    trts = payload.get("frequence_irrigation", 0) * payload.get("dose_traitement", 0) * PRICES["traitement_dose"]
    base = PRICES["labour_ha"] + PRICES["semis_ha"] + PRICES["recolte_ha"]
    sys = payload.get("systeme_culture", "Standard")
    mult = SYSTEME_MULT.get(sys, 1.0)
    total = (fert + irrig + trts + base) * mult
    return {
        "total_da_ha": round(total),
        "details": {
            "fertilisation": round(fert * mult),
            "irrigation": round(irrig * mult),
            "traitements_phyto": round(trts * mult),
            "operations_base": round(base * mult),
        },
        "currency": "DA/ha",
    }


def practice_importance(payload, predicted_yield):
    items = []
    if payload.get("quantite_irrigation", 0) > 0:
        items.append({"practice": "Irrigation", "impact_pct": 25, "comment": "Apport régulier"})
    else:
        items.append({"practice": "Irrigation", "impact_pct": 0, "comment": "Culture pluviale"})

    n = payload.get("fertilisation_azote", 0)
    if n >= 80:
        items.append({"practice": "Fertilisation N", "impact_pct": 30, "comment": "N élevé"})
    elif n >= 40:
        items.append({"practice": "Fertilisation N", "impact_pct": 18, "comment": "N modéré"})
    else:
        items.append({"practice": "Fertilisation N", "impact_pct": 5, "comment": "N limité"})

    p = payload.get("fertilisation_phosphore", 0)
    k = payload.get("fertilisation_potassium", 0)
    items.append({"practice": "Apport P+K",
                   "impact_pct": 12 if (p > 0 and k > 0) else 3,
                   "comment": "P+K équilibré" if (p > 0 and k > 0) else "À compléter"})

    sys = payload.get("systeme_culture", "Standard")
    if sys == "Precision farming":
        items.append({"practice": "Système", "impact_pct": 20, "comment": "Précision"})
    else:
        items.append({"practice": "Système", "impact_pct": 12, "comment": sys})

    return sorted(items, key=lambda x: -x["impact_pct"])
