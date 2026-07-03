"""AgriPredict — Entry point FastAPI (v4 — multi-modèles par espèce)"""
import logging
import traceback
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError, IntegrityError

from app.config import settings
from app.database import Base, engine

# Logger central pour les erreurs
logger = logging.getLogger("agripredict")
logging.basicConfig(level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s")

# ════════════ IMPORTS DES MODÈLES ════════════
from app.models import *  # noqa: F401,F403

# ════════════ IMPORTS DES ROUTERS ════════════
from app.routers import auth
from app.routers import payment
from app.routers import ml as ml_router  # NEW v4

# Farmer
from app.routers.farmer import (
    dashboard as farmer_dashboard,
    diagnostic as farmer_diag,
    prediction as farmer_pred,
    parcelles as farmer_parc,
    reports as farmer_reports,
    recommendations as farmer_recos,
)

# Admin
from app.routers.admin import (
    users as admin_users,
    dashboard as admin_dash,
    payments as admin_payments,
    appointments as admin_appointments,
    recommendations as admin_recos,
    research_datasets as admin_research_datasets,
)

# Researcher
from app.routers.researcher import (
    datasets as researcher_datasets,
    analyses as researcher_analyses,
    exports as researcher_exports,
    analyses_3way as researcher_analyses_3way,
    gxe_overview as researcher_gxe_overview,
)


# ════════════ LIFESPAN ════════════
@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)

    # Charger MLModelRegistry (lecture manifest uniquement, instantané)
    try:
        from app.services.ml_model_registry import get_registry
        reg = get_registry()
        if reg.loaded:
            n = len(reg.manifest.get("modeles", {}))
            print(f"[ML] ✔️  Registry démarré : {n} espèces dispo")
        else:
            print("[ML] ⚠️  Registry non chargé (manifest.json absent ou invalide)")
    except Exception as e:
        print(f"[ML] ⚠️  Erreur démarrage registry : {e}")

    yield

    # Shutdown : vider cache LRU
    try:
        from app.services.ml_model_registry import get_registry
        get_registry().clear_cache()
    except Exception:
        pass


# ════════════ APP ════════════
app = FastAPI(
    title="AgriPredict API",
    description="Plateforme agronomique — multi-modèles ML par espèce",
    version="4.0.0",
    lifespan=lifespan,
)


# ════════════ MIDDLEWARES ════════════
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        settings.FRONTEND_URL,
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ════════════ GESTIONNAIRES D'ERREURS GLOBAUX ════════════
# Objectif : aucun crash brut côté client. Toute exception est
# convertie en réponse JSON propre avec un message lisible.

def _short_loc(loc: tuple) -> str:
    """Convertit ('body','password') → 'password'."""
    return ".".join(str(x) for x in loc if x not in ("body", "query", "path"))


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request: Request, exc: RequestValidationError):
    """Erreurs de validation Pydantic → 422 avec message lisible."""
    errors = exc.errors() or []
    if errors:
        first = errors[0]
        field = _short_loc(first.get("loc", ()))
        msg = first.get("msg", "Validation invalide")
        # Pydantic préfixe parfois par "Value error, " — on nettoie
        if msg.startswith("Value error, "):
            msg = msg[len("Value error, "):]
        # Message lisible pour l'utilisateur
        detail = f"{field} : {msg}" if field else msg
    else:
        detail = "Données invalides"

    logger.info(f"[validation] {request.method} {request.url.path} → {detail}")
    return JSONResponse(
        status_code=422,
        content={"detail": detail},
    )


@app.exception_handler(IntegrityError)
async def integrity_error_handler(request: Request, exc: IntegrityError):
    """Violation de contrainte SQL → 409 (souvent un doublon ou FK)."""
    msg = "Conflit de données — cette information existe déjà ou est référencée ailleurs."
    raw = str(getattr(exc, "orig", exc)).lower()
    if "unique" in raw or "duplicate" in raw:
        msg = "Cette valeur existe déjà."
    elif "foreign key" in raw:
        msg = "Référence invalide — l'élément lié n'existe pas (ou ne peut être supprimé)."
    logger.warning(f"[integrity] {request.method} {request.url.path} → {raw[:200]}")
    return JSONResponse(status_code=409, content={"detail": msg})


@app.exception_handler(SQLAlchemyError)
async def sqlalchemy_error_handler(request: Request, exc: SQLAlchemyError):
    """Toute erreur SQL non interceptée → 500 propre (pas de traceback exposé)."""
    logger.error(f"[sqlalchemy] {request.method} {request.url.path}\n{traceback.format_exc()}")
    return JSONResponse(
        status_code=500,
        content={"detail": "Erreur de la base de données. Réessayez dans un instant."},
    )


@app.exception_handler(Exception)
async def generic_error_handler(request: Request, exc: Exception):
    """Filet de sécurité ultime — tout ce qui n'est pas une HTTPException."""
    # Les HTTPException FastAPI sont gérées en amont automatiquement.
    # Ce handler n'attrape donc QUE les vraies erreurs inattendues.
    if isinstance(exc, HTTPException):
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})
    logger.error(f"[unhandled] {request.method} {request.url.path}\n{traceback.format_exc()}")
    return JSONResponse(
        status_code=500,
        content={"detail": "Une erreur inattendue est survenue. L'équipe technique a été notifiée."},
    )


# ════════════ ROUTES ════════════
app.include_router(auth.router)
app.include_router(payment.router)
app.include_router(ml_router.router)  # NEW v4 — /api/ml/*

# Farmer
app.include_router(farmer_dashboard.router)
app.include_router(farmer_diag.router)
app.include_router(farmer_pred.router)
app.include_router(farmer_parc.router)
app.include_router(farmer_reports.router)
app.include_router(farmer_recos.router)

# Admin
app.include_router(admin_users.router)
app.include_router(admin_dash.router)
app.include_router(admin_payments.router)
app.include_router(admin_appointments.router)
app.include_router(admin_recos.router)
app.include_router(admin_research_datasets.router)

# Researcher
app.include_router(researcher_datasets.router)
app.include_router(researcher_analyses.router)
app.include_router(researcher_exports.router)
app.include_router(researcher_analyses_3way.router)
app.include_router(researcher_gxe_overview.router)


# ════════════ UTILS ════════════
@app.get("/")
def root():
    return {"app": "AgriPredict", "version": "4.0.0", "status": "ok"}


@app.get("/api/health")
def health():
    return {"status": "ok"}
