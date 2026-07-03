"""Dashboard Farmer — résumé du dataset + sites enrichis (sol, climat, cultures)."""
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.database import get_db
from app.dependencies import require_farmer
from app.models.user import User
from app.models.agro import Categorie, Espece, Genotype, Site, Climat, Sol
from app.models.business import PredictionLog, DiagnosticReport, Parcelle
from app.services.geo_service import zone_agro_climatique,aptitude_culturale

router = APIRouter(prefix="/api/farmer/dashboard", tags=["farmer"])


@router.get("/summary")
def dashboard_summary(db: Session = Depends(get_db), user: User = Depends(require_farmer)):
    return {
        "global": {
            "categories": db.query(func.count(Categorie.id_categorie)).scalar() or 0,
            "especes":    db.query(func.count(Espece.id_espece)).scalar() or 0,
            "genotypes":  db.query(func.count(Genotype.id_genotype)).scalar() or 0,
            "sites":      db.query(func.count(Site.id_site)).scalar() or 0,
        },
        "my_activity": {
            "parcelles":   db.query(func.count(Parcelle.id))
                              .filter(Parcelle.user_id == user.id).scalar() or 0,
            "diagnostics": db.query(func.count(DiagnosticReport.id))
                              .filter(DiagnosticReport.user_id == user.id).scalar() or 0,
            "predictions": db.query(func.count(PredictionLog.id))
                              .filter(PredictionLog.user_id == user.id).scalar() or 0,
        },
    }


@router.get("/sites")
def list_sites(db: Session = Depends(get_db), user: User = Depends(require_farmer)):
    """
    Sites expérimentaux enrichis pour la carte du dashboard v3.

    Chaque site inclut désormais :
      - sol (type, ph, NPK, MO, salinité, fertilité, classification…)
      - climat (T° min/moy/max, précipitations totales, humidité, classe…)
      - cultures (espèces expérimentées, max 6)
      - zone agro-climatique
    """
    sites = db.query(Site).all()
    result = []
    for s in sites:
        if s.latitude is None or s.longitude is None:
            continue   # on saute les sites sans coordonnées (Leaflet plante sinon)

        # Sol du site
        sol = db.query(Sol).filter(Sol.id_sol == s.id_sol).first() if s.id_sol else None

        # Dernier climat dispo pour ce site
        climat = (
            db.query(Climat).filter(Climat.id_site == s.id_site)
            .order_by(Climat.annee.desc()).first()
        )

        # Cultures représentatives (espèces avec au moins un génotype)
        especes_rows = (
            db.query(Espece.nom_commun)
            .join(Genotype, Genotype.id_espece == Espece.id_espece)
            .distinct().limit(6).all()
        )
        

        zone = zone_agro_climatique(s.latitude, s.longitude)
        cultures = aptitude_culturale(zone)
        result.append({
            "id_site":   s.id_site,
            "nom_site":  s.nom_site,
            "region":    s.region,
            "pays":      s.pays,
            "latitude":  s.latitude,
            "longitude": s.longitude,
            "altitude":  s.altitude,
            "zone_agro": zone,
            "sol": {
                "type_sol":          sol.type_sol          if sol else None,
                "texture":           sol.texture           if sol else None,
                "classification":    sol.classification    if sol else None,
                "fertilite":         sol.fertilite         if sol else None,
                "ph":                sol.ph                if sol else None,
                "matiere_organique": sol.matiere_organique if sol else None,
                "azote":             sol.azote             if sol else None,
                "phosphore":         sol.phosphore         if sol else None,
                "potassium":         sol.potassium         if sol else None,
                "salinite":          sol.salinite          if sol else None,
            } if sol else None,
            "climat": {
                "annee":                climat.annee                if climat else None,
                "classe_climatique":    climat.classe_climatique    if climat else None,
                "temperature_moy":      climat.temperature_moy      if climat else None,
                "temperature_min":      climat.temperature_min      if climat else None,
                "temperature_max":      climat.temperature_max      if climat else None,
                "precipitation_totale": climat.precipitation_totale if climat else None,
                "humidite_moyenne":     climat.humidite_moyenne     if climat else None,
                "score_aridite":        getattr(climat, 'score_aridite', None) if climat else None,
            } if climat else None,
            "cultures": cultures,
        })
    return result
