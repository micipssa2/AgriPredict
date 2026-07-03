"""
Router : exports CSV / PDF des résultats d'analyse.

Réutilise app/services/export_service.py existant pour le PDF.
"""
import io
import csv
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import require_researcher
from app.models.user import User
from app.models.research import Analysis
from app.services.export_service import export_pdf_report


router = APIRouter(prefix="/api/research/analyses", tags=["research-exports"])


def _get_owned(db, user, analysis_id):
    a = (
        db.query(Analysis)
        .filter(Analysis.id == analysis_id, Analysis.owner_id == user.id)
        .first()
    )
    if not a:
        raise HTTPException(404, "Analyse introuvable")
    return a


@router.get("/{analysis_id}/export.csv")
def export_csv(
    analysis_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_researcher),
):
    a = _get_owned(db, user, analysis_id)
    rp = a.result_payload or {}

    buf = io.StringIO()
    w = csv.writer(buf)

    w.writerow([f"AgriPredict — Analyse {a.method} #{a.id}"])
    w.writerow([f"Trait : {a.trait}",
               f"Date : {a.created_at.isoformat()}"])
    w.writerow([])

    # Tableau scores génotypes (formats AMMI/GGE/PCA)
    geno_scores = rp.get("scores", {}).get("genotypes") if isinstance(rp.get("scores"), dict) else None
    if geno_scores is None:
        geno_scores = rp.get("scores", [])

    if geno_scores:
        w.writerow(["─── Scores génotypes ───"])
        cols = list(geno_scores[0].keys())
        w.writerow(cols)
        for r in geno_scores:
            w.writerow([r.get(c, "") for c in cols])
        w.writerow([])

    # Tableau stabilité si disponible (AMMI)
    if rp.get("stability_ranking"):
        w.writerow(["─── Classement stabilité (AMMI) ───"])
        cols = list(rp["stability_ranking"][0].keys())
        w.writerow(cols)
        for r in rp["stability_ranking"]:
            w.writerow([r.get(c, "") for c in cols])
        w.writerow([])

    # ANOVA si disponible
    if rp.get("anova"):
        w.writerow(["─── ANOVA ───"])
        an = rp["anova"]
        w.writerow(["Source", "SS", "df", "MS", "F", "p"])
        for i, s in enumerate(an["sources"]):
            w.writerow([s, an["ss"][i], an["df"][i], an["ms"][i],
                       an["f"][i], an["p"][i]])

    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="analysis_{a.id}_{a.method}.csv"'},
    )


@router.get("/{analysis_id}/export.pdf")
def export_pdf(
    analysis_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_researcher),
):
    a = _get_owned(db, user, analysis_id)
    rp = a.result_payload or {}

    sections = []

    # Section ANOVA
    if rp.get("anova"):
        an = rp["anova"]
        rows = [["Source", "SS", "df", "MS", "F", "p"]]
        for i, s in enumerate(an["sources"]):
            rows.append([
                s,
                f"{an['ss'][i]:.3f}",
                str(an["df"][i]),
                f"{an['ms'][i]:.3f}",
                "" if an["f"][i] is None else f"{an['f'][i]:.3f}",
                "" if an["p"][i] is None else f"{an['p'][i]:.4g}",
            ])
        sections.append({"heading": "ANOVA", "table": rows})

    # Section variance expliquée
    var_block = rp.get("ipc") or rp.get("pc")
    if var_block:
        comp = var_block.get("components", [])
        ve   = var_block.get("variance_explained", [])
        cu   = var_block.get("cumulative", [])
        rows = [["Composante", "Variance %", "Cumul %"]]
        for i, c in enumerate(comp):
            rows.append([c, f"{ve[i]*100:.2f}", f"{cu[i]*100:.2f}"])
        sections.append({"heading": "Variance expliquée", "table": rows})

    # Section classement stabilité
    if rp.get("stability_ranking"):
        sr = rp["stability_ranking"]
        rows = [["Génotype", "Rendement moyen", "ASV", "Rang stabilité"]]
        for r in sr:
            rows.append([
                r["genotype"],
                f"{r['rendement_moyen']:.3f}",
                f"{r['asv']:.4f}",
                str(r["rang_stabilite"]),
            ])
        sections.append({"heading": "Classement de stabilité", "table": rows})

    # Section infos
    sections.append({
        "heading": "Informations",
        "text": (
            f"Méthode : {a.method}\n"
            f"Trait : {a.trait}\n"
            f"Notes : {a.notes or '—'}\n"
            f"Créée le : {a.created_at.strftime('%d/%m/%Y %H:%M')}"
        ),
    })

    pdf_bytes = export_pdf_report(
        title=f"Analyse {a.method} #{a.id}",
        subtitle=f"AgriPredict — Module Recherche",
        sections=sections,
    )

    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="analysis_{a.id}_{a.method}.pdf"'},
    )
