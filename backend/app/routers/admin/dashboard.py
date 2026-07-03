"""Admin dashboard + audit log + ML models management (v4 — registry-based)"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func
from pathlib import Path

from app.database import get_db
from app.dependencies import require_admin
from app.models.user import User
from app.models.business import AuditLog, PredictionLog, DiagnosticReport
from app.services.ml_model_registry import get_registry, ML_DIR, CIBLES

router = APIRouter(prefix="/api/admin", tags=["admin"])


# ════════════════════════════════════════════════════════════════════════════
# DASHBOARD GÉNÉRAL
# ════════════════════════════════════════════════════════════════════════════

@router.get("/dashboard")
def admin_dashboard(db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    """Compteurs pour le dashboard admin."""
    n_users  = db.query(func.count(User.id)).scalar() or 0
    n_active = db.query(func.count(User.id)).filter(User.is_active == True).scalar() or 0

    n_with_credits = (
        db.query(func.count(User.id))
        .filter(
            (User.standard_remaining > 0)
            | (User.improved_remaining > 0)
            | (User.prediction_credits > 0)
        )
        .scalar() or 0
    )

    n_diagnostics = db.query(func.count(DiagnosticReport.id)).scalar() or 0
    n_predictions = db.query(func.count(PredictionLog.id)).scalar() or 0

    # Nombre de modèles ML actifs (depuis le registry)
    registry = get_registry()
    n_models = 0
    if registry.loaded:
        for esp, cibles in registry.manifest.get("modeles", {}).items():
            n_models += len(cibles)

    return {
        "users":    {"total": n_users, "active": n_active, "with_credits": n_with_credits},
        "activity": {"diagnostics": n_diagnostics, "predictions": n_predictions},
        "models":   n_models,
    }


# ════════════════════════════════════════════════════════════════════════════
# AUDIT
# ════════════════════════════════════════════════════════════════════════════

@router.get("/audit")
def list_audit(
    limit: int = 100,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    rows = (
        db.query(AuditLog, User)
        .outerjoin(User, AuditLog.user_id == User.id)
        .order_by(AuditLog.created_at.desc())
        .limit(limit)
        .all()
    )
    return [{
        "id": a.id,
        "action": a.action,
        "entity": a.entity,
        "entity_id": a.entity_id,
        "details": a.details,
        "user_email": (u.email if u else None),
        "created_at": a.created_at.isoformat() if a.created_at else None,
    } for a, u in rows]


# ════════════════════════════════════════════════════════════════════════════
# MODELS — Tableau 10 espèces × 2 cibles
# ════════════════════════════════════════════════════════════════════════════

@router.get("/models")
def list_models(admin: User = Depends(require_admin)):
    """
    Retourne le tableau espèce × cible des modèles ML disponibles.

    Une ligne par (espèce, cible) — 20 lignes total si tous présents.
    Pour les espèces sans modèle, la cible est marquée available=False.
    """
    registry = get_registry()
    if not registry.loaded:
        return {
            "manifest_loaded": False,
            "manifest_path": str(ML_DIR / "manifest.json"),
            "rows": [],
            "summary": {"total": 0, "available": 0, "missing": 0},
        }

    cache_keys = set(registry.cache_info()["keys"])
    rows = []
    n_available = 0
    n_missing = 0

    for espece, cibles in registry.manifest.get("modeles", {}).items():
        for cible in CIBLES:
            meta = cibles.get(cible)
            if not meta:
                # Cible absente du manifest pour cette espèce
                rows.append({
                    "espece": espece,
                    "cible": cible,
                    "available": False,
                    "best_model": None,
                    "r2": None,
                    "rmse": None,
                    "mae": None,
                    "file_path": None,
                    "file_size_mb": None,
                    "loaded_in_cache": False,
                })
                n_missing += 1
                continue

            # Vérifier existence fichier .joblib
            rel = meta.get("chemin_model")
            if not rel:
                candidats = [
                    f"{espece}/{cible}.joblib",
                    f"{espece}/best_model_{cible}.joblib",
                ]
                rel = next((c for c in candidats if (ML_DIR / c).exists()), candidats[0])
            path = ML_DIR / rel
            exists = path.exists()
            if not exists:
                # fallback .pkl
                alt = path.with_suffix(".pkl")
                if alt.exists():
                    path = alt
                    exists = True

            size_mb = round(path.stat().st_size / 1e6, 1) if exists else None
            cache_key = f"{espece}|{cible}"

            rows.append({
                "espece": espece,
                "cible": cible,
                "available": exists,
                "best_model": meta.get("best_model"),
                "r2": meta.get("R²_test") or meta.get("r2_test"),
                "rmse": meta.get("RMSE_test") or meta.get("rmse_test"),
                "mae": meta.get("MAE_test") or meta.get("mae_test"),
                "file_path": str(path),
                "file_size_mb": size_mb,
                "loaded_in_cache": cache_key in cache_keys,
            })
            if exists:
                n_available += 1
            else:
                n_missing += 1

    return {
        "manifest_loaded": True,
        "manifest_version": registry.manifest.get("version", "?"),
        "manifest_path": str(ML_DIR / "manifest.json"),
        "rows": rows,
        "summary": {
            "total": len(rows),
            "available": n_available,
            "missing": n_missing,
        },
        "cache": registry.cache_info(),
    }


@router.post("/models/reload")
def reload_models(admin: User = Depends(require_admin)):
    """Recharge le manifest depuis le disque + vide le cache LRU."""
    registry = get_registry()
    registry.reload_manifest()
    return {
        "ok": True,
        "loaded": registry.loaded,
        "n_especes": len(registry.manifest.get("modeles", {})),
        "version": registry.manifest.get("version", "?"),
    }


@router.post("/models/cache/clear")
def clear_cache(admin: User = Depends(require_admin)):
    """Vide juste le cache LRU sans relire le manifest."""
    get_registry().clear_cache()
    return {"ok": True}


@router.get("/models/cache")
def cache_status(admin: User = Depends(require_admin)):
    """État du cache LRU."""
    return get_registry().cache_info()
