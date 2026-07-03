"""
APIs externes : Open-Meteo (climat) + SoilGrids ISRIC (sol)
"""
import httpx
import asyncio
from datetime import date

from app.services.ml_vocabulary import (
    clamp, classify_climate, zone_agro_from_lat, aridity_normalized,
    fertilite_from_soil, normalize_texture, normalize_type_sol,
    normalize_classification,
)

OPEN_METEO_FORECAST = "https://api.open-meteo.com/v1/forecast"
OPEN_METEO_ARCHIVE = "https://archive-api.open-meteo.com/v1/archive"
SOILGRIDS_API = "https://rest.isric.org/soilgrids/v2.0/properties/query"
TIMEOUT = httpx.Timeout(30.0, connect=15.0)


# Fallback safe (toutes valeurs dans les RANGES du training)
FALLBACK_CLIMATE_ANNUAL = {
    "temperature_moy":      18.0,
    "temperature_min":      8.0,
    "temperature_max":      28.0,
    "precipitation_totale": 350.0,
    "humidite_moyenne":     60.0,
    "rayonnement_solaire":  18.0,
    "vent_moyen":           3.5,
    "score_aridite":        0.75,        # NORMALISÉ 0-1 (0=humide, 1=aride) — semi-aride
    "classe_climatique":    "semi_aride",
    "zone_agro":            "hauts_plateaux",
    "altitude_m":           500,          # altitude moyenne hauts plateaux DZ
    "source":               "fallback",
}

FALLBACK_SOIL = {
    "ph":                7.0,
    "salinite":          0.5,
    "matiere_organique": 2.0,
    "azote":             0.15,
    "phosphore":         20,
    "potassium":         140,
    "type_sol":          "Limoneux",
    "texture":           "Moyenne",
    "classification":    "Cambisol",
    "fertilite":         "Moyen",
    "source":             "fallback",
}


# ════════════════════════════════════════════════════════════════════════════
# WEATHER FORECAST (existant, inchangé)
# ════════════════════════════════════════════════════════════════════════════

async def fetch_weather_forecast(lat, lon):
    params = {
        "latitude": lat, "longitude": lon,
        "daily": "temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum",
        "timezone": "auto", "forecast_days": 7,
    }
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            r = await client.get(OPEN_METEO_FORECAST, params=params)
            r.raise_for_status()
            data = r.json()
        daily = data.get("daily", {})
        dates = daily.get("time", [])
        return {
            "days": [
                {"date": d, "t_max": daily["temperature_2m_max"][i],
                 "t_min": daily["temperature_2m_min"][i],
                 "t_mean": daily["temperature_2m_mean"][i],
                 "precipitation": daily["precipitation_sum"][i]}
                for i, d in enumerate(dates)
            ],
            "source": "Open-Meteo",
        }
    except Exception as e:
        return {"error": f"Open-Meteo forecast: {str(e)}", "days": []}


async def fetch_climate_history(lat, lon, year=None):
    """Historique mensuel — utilisé par le dashboard, pas par le ML."""
    if year is None:
        year = date.today().year - 1
    params = {
        "latitude": lat, "longitude": lon,
        "start_date": f"{year}-01-01", "end_date": f"{year}-12-31",
        "daily": "temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum",
        "timezone": "auto",
    }
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            r = await client.get(OPEN_METEO_ARCHIVE, params=params)
            r.raise_for_status()
            data = r.json()
        daily = data.get("daily", {})
        dates = daily.get("time", [])
        monthly = {m: {"t_max": [], "t_min": [], "t_mean": [], "precip": []} for m in range(1, 13)}
        for i, d in enumerate(dates):
            month = int(d.split("-")[1])
            monthly[month]["t_max"].append(daily["temperature_2m_max"][i])
            monthly[month]["t_min"].append(daily["temperature_2m_min"][i])
            monthly[month]["t_mean"].append(daily["temperature_2m_mean"][i])
            monthly[month]["precip"].append(daily["precipitation_sum"][i])
        months = []
        for m in range(1, 13):
            v = monthly[m]
            if v["t_mean"]:
                months.append({
                    "month": m,
                    "t_max_avg": round(sum(v["t_max"])/len(v["t_max"]), 1),
                    "t_min_avg": round(sum(v["t_min"])/len(v["t_min"]), 1),
                    "t_mean_avg": round(sum(v["t_mean"])/len(v["t_mean"]), 1),
                    "precip_total": round(sum(v["precip"]), 1),
                })
        return {"year": year, "months": months, "source": "Open-Meteo Archive"}
    except Exception as e:
        return {"error": f"Open-Meteo archive: {str(e)}", "months": []}


# ════════════════════════════════════════════════════════════════════════════
# CLIMAT ANNUEL — STRICT v10
# ════════════════════════════════════════════════════════════════════════════

async def fetch_climate_annual(lat: float, lon: float, year: int = None) -> dict:
    """
    Récupère le climat annuel agrégé STRICTEMENT aligné avec le training v10.

    Toutes les valeurs numériques sont bornées (clamp).
    Les catégories (classe_climatique, zone_agro) viennent du vocabulaire strict.
    """
    if year is None:
        year = date.today().year - 1

    params = {
        "latitude": lat, "longitude": lon,
        "start_date": f"{year}-01-01", "end_date": f"{year}-12-31",
        "daily": ",".join([
            "temperature_2m_max", "temperature_2m_min", "temperature_2m_mean",
            "precipitation_sum", "shortwave_radiation_sum",
            "windspeed_10m_max", "relative_humidity_2m_mean",
        ]),
        "timezone": "auto",
    }

    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            r = await client.get(OPEN_METEO_ARCHIVE, params=params)
            r.raise_for_status()
            data = r.json()
        daily = data.get("daily", {}) or {}
        n = len(daily.get("time", []) or [])
        if n == 0:
            return {**FALLBACK_CLIMATE_ANNUAL,
                    "zone_agro": zone_agro_from_lat(lat),
                    "year": year, "error": "no data"}

        def avg(key, default=None):
            vals = [v for v in (daily.get(key) or []) if v is not None]
            return round(sum(vals) / len(vals), 2) if vals else default

        def total(key, default=0):
            vals = [v for v in (daily.get(key) or []) if v is not None]
            return round(sum(vals), 1) if vals else default

        # Valeurs brutes
        t_moy_raw = avg("temperature_2m_mean", 18.0)
        t_min_raw = avg("temperature_2m_min",  8.0)
        t_max_raw = avg("temperature_2m_max", 28.0)
        p_tot_raw = total("precipitation_sum", 350.0)
        humi_raw  = avg("relative_humidity_2m_mean", 60.0)
        rad_raw   = avg("shortwave_radiation_sum",   18.0)
        vent_raw = await fetch_wind_mean(lat, lon, year)

        # CLAMP STRICT — bornes du training
        t_moy = clamp(t_moy_raw, "temperature_moy")
        t_min = clamp(t_min_raw, "temperature_min")
        t_max = clamp(t_max_raw, "temperature_max")
        p_tot = clamp(p_tot_raw, "precipitation_totale")
        humi  = clamp(humi_raw,  "humidite_moyenne")
        rad   = clamp(rad_raw,   "rayonnement_solaire")
        vent  = clamp(vent_raw,  "vent_moyen")

        # Catégories STRICTES (calculées sur valeurs originales)
        score = aridity_normalized(t_moy_raw, p_tot_raw)        # 0-1 normalisé
        classe = classify_climate(t_moy_raw, p_tot_raw)         # vocab strict
        zone = zone_agro_from_lat(lat)                          # vocab strict
        # Open-Meteo retourne l'élévation directement au top niveau
        elev_raw = data.get("elevation")
        if elev_raw is None:
            elev_raw = _altitude_fallback_by_zone(zone)
        altitude_m = int(clamp(elev_raw, "altitude_m") or _altitude_fallback_by_zone(zone))

        return {
            "temperature_moy":      t_moy,
            "temperature_min":      t_min,
            "temperature_max":      t_max,
            "precipitation_totale": p_tot,
            "humidite_moyenne":     humi,
            "rayonnement_solaire":  rad,
            "vent_moyen":           vent,
            "score_aridite":        score,
            "classe_climatique":    classe,
            "zone_agro":            zone,
            "altitude_m":           altitude_m,
            "year":                 year,
            "source":               "Open-Meteo Archive",
        }
    except Exception as e:
        zone = zone_agro_from_lat(lat)
        return {**FALLBACK_CLIMATE_ANNUAL,
                "zone_agro": zone,
                "altitude_m": _altitude_fallback_by_zone(zone),
                "year": year, "error": str(e)}


def _altitude_fallback_by_zone(zone: str) -> int:
    """Altitude moyenne approximative par zone agro-écologique algérienne."""
    return {
        "littoral":       50,
        "sublittoral":    300,
        "hauts_plateaux": 800,
        "steppe":         700,
        "sahara":         400,
    }.get(zone, 500)


# ════════════════════════════════════════════════════════════════════════════
# SOIL — SoilGrids brut (compat existant)
# ════════════════════════════════════════════════════════════════════════════

async def fetch_soil_data(lat, lon):
    """Données pédologiques SoilGrids — version brute (existant)."""
    params = [
        ("lat", lat), ("lon", lon), ("depth", "0-5cm"),
        ("property", "phh2o"), ("property", "soc"), ("property", "nitrogen"),
        ("property", "clay"), ("property", "sand"), ("property", "silt"),
        ("property", "cec"),
    ]
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            r = await client.get(SOILGRIDS_API, params=params)
            r.raise_for_status()
            layers = r.json().get("properties", {}).get("layers", [])
        if not layers:
            return {**FALLBACK_SOIL, "error": "SoilGrids: empty response"}

        def extract(name):
            for layer in layers:
                if layer.get("name") == name:
                    depths = layer.get("depths", [])
                    if depths:
                        return depths[0].get("values", {}).get("mean")
            return None

        raw_ph = extract("phh2o");   raw_soc = extract("soc")
        raw_n  = extract("nitrogen"); raw_clay = extract("clay")
        raw_sand = extract("sand")
        phosphore = 20
        potassium = 140
        ph    = clamp(raw_ph/10  if raw_ph  else 7.0, "ph")
        mo    = clamp((raw_soc/100) * 1.724 if raw_soc else 2.0, "matiere_organique")
        azote = clamp(raw_n/100  if raw_n   else 0.15, "azote")
        clay = (raw_clay or 250) / 10
        sand  = (raw_sand or 450) / 10

        # Basé uniquement sur l'argile
        if clay >= 35:
            texture = "Argileuse"
        elif clay >= 18:
            texture = "Texture moyenne"
        else:
            texture = "Texture légère"

        return {
            "ph": ph, "matiere_organique": mo, "azote_pct": azote,
            "clay_pct": clay, "sand_pct": sand,
            "texture": texture,
            "phosphore": phosphore, "potassium": potassium,
            "source": "SoilGrids ISRIC",
        }
    except Exception as e:
        return {**FALLBACK_SOIL, "error": f"SoilGrids: {str(e)}"}

  # fallback moyen
# ════════════════════════════════════════════════════════════════════════════
# SOIL COMPLET — STRICT v10
# ════════════════════════════════════════════════════════════════════════════

def _texture_to_type_sol_strict(texture: str, ph: float, salinite: float) -> str:
    """
    Mapping texture → type_sol parmi les 15 valeurs admises.
    Heuristique simple mais déterministe.
    """
    if salinite is not None and salinite >= 4:
        return "Sol salin"
    if ph is not None and ph >= 8.2:
        return "Calcaire"
    if texture == "Fine":              return "Argileux"
    if texture == "Sablo-limoneux":    return "Sablo-limoneux"
    if texture == "Grossière":         return "Sableux"
    return "Limoneux"


async def fetch_soil_complete(lat: float, lon: float) -> dict:
    """
    Récupère le sol via SoilGrids et complète selon vocab v10 strict.

    Sortie alignée 100% avec les 10 features sol du training.
    Salinité, P, K viennent de fallbacks raisonnables (SoilGrids ne les fournit pas).
    """
    base = await fetch_soil_data(lat, lon)
    clay = base.get("clay_pct", 25) or 25
    sand = base.get("sand_pct", 45) or 45
    ph_raw  = base.get("ph", 7.0) or 7.0
    mo_raw  = base.get("matiere_organique", 2.0) or 2.0
    az_raw  = base.get("azote_pct", 0.15) or 0.15
    texture = normalize_texture(base.get("texture", "Moyenne"))

    # CLAMP STRICT
    ph         = clamp(ph_raw,   "ph")
    mo         = clamp(mo_raw,   "matiere_organique")
    azote      = clamp(az_raw,   "azote")
    salinite = clamp(0.2 + (sand * 0.01) + (ph - 7) * 0.1, "salinite")   # SoilGrids ne fournit pas
    phosphore, potassium = _pk_from_coords(lat, lon, mo, clay)

    type_sol       = _texture_to_type_sol_strict(texture, ph, salinite)
    classification = "Cambisol"   # fallback v10 — WRB courant
    fertilite      = fertilite_from_soil(ph, mo, azote)

    return {
        "ph":                ph,
        "salinite":          salinite,
        "matiere_organique": mo,
        "azote":             azote,
        "phosphore":         phosphore,
        "potassium":         potassium,
        "type_sol":          type_sol,
        "texture":           texture,
        "classification":    classification,
        "fertilite":         fertilite,
        "clay_pct":          round(clay, 1),                       # NEW
        "sand_pct":          round(sand, 1),                       # NEW
        "silt_pct":          round(max(0, 100 - clay - sand), 1),  # NEW
        "source":            base.get("source", "SoilGrids ISRIC"),
        "error":             base.get("error"),
    }


# ════════════════════════════════════════════════════════════════════════════
# PIPELINE GLOBAL (existant)
# ════════════════════════════════════════════════════════════════════════════

async def fetch_full_environment(lat, lon):
    forecast, soil, history = await asyncio.gather(
        fetch_weather_forecast(lat, lon),
        fetch_soil_data(lat, lon),
        fetch_climate_history(lat, lon),
    )
    return {"forecast": forecast, "soil": soil, "climate_history": history}


import math

def _pk_from_coords(lat: float, lon: float, mo: float, clay: float):
    # Seed géographique reproductible
    seed = abs(math.sin(lat * 127.1 + lon * 311.7))
    phosphore = clamp(8 + (mo * 3) + (seed * 25), "phosphore")   # 8–40 mg/kg
    potassium  = clamp(60 + (clay * 2.5) + (seed * 80), "potassium")  # 60–260 mg/kg
    return round(phosphore, 1), round(potassium, 1)


async def fetch_wind_mean(lat: float, lon: float, year: int):
    params = {
        "latitude": lat,
        "longitude": lon,
        "start_date": f"{year}-01-01",
        "end_date": f"{year}-12-31",
        "hourly": "windspeed_10m",
        "timezone": "auto",
    }

    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            r = await client.get(OPEN_METEO_ARCHIVE, params=params)
            r.raise_for_status()
            data = r.json()

        vals = data.get("hourly", {}).get("windspeed_10m", [])

        vals = [v for v in vals if v is not None]

        if not vals:
            return 3.5

        return round(sum(vals) / len(vals), 2)

    except Exception:
        return 3.5