"""
Génération PDF des rapports de diagnostic et de prédiction.

Réutilise le style de invoice_pdf.py (olive/terra, ReportLab).
"""
import io
from datetime import datetime

from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import cm
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT, TA_RIGHT, TA_CENTER
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether
)

from app.constants import COMPANY_NAME, COMPANY_PHONE, COMPANY_WHATSAPP

# Charte couleurs
OLIVE = colors.HexColor("#62712e")
TERRA = colors.HexColor("#cc6437")
CREAM = colors.HexColor("#f7f5ee")
INK   = colors.HexColor("#2b2b2b")
GREEN = colors.HexColor("#3a8c3a")
AMBER = colors.HexColor("#d99a1f")
RED   = colors.HexColor("#c0392b")


# ════════════════════════════════════════════════════════════════════════════
# STYLES
# ════════════════════════════════════════════════════════════════════════════
def _styles():
    base = getSampleStyleSheet()
    return {
        "title":   ParagraphStyle("title", parent=base["Title"],
                                  fontSize=20, textColor=OLIVE,
                                  alignment=TA_LEFT, spaceAfter=2),
        "h2":      ParagraphStyle("h2", parent=base["Heading2"],
                                  fontSize=12, textColor=OLIVE,
                                  spaceAfter=4, spaceBefore=10),
        "h3":      ParagraphStyle("h3", parent=base["Heading3"],
                                  fontSize=10, textColor=TERRA,
                                  spaceAfter=3, spaceBefore=6),
        "normal":  ParagraphStyle("normal", parent=base["Normal"],
                                  fontSize=9, textColor=INK, leading=12),
        "small":   ParagraphStyle("small", parent=base["Normal"],
                                  fontSize=8, textColor=colors.HexColor("#666")),
        "label":   ParagraphStyle("label", parent=base["Normal"],
                                  fontSize=8, textColor=colors.HexColor("#888")),
        "score":   ParagraphStyle("score", parent=base["Normal"],
                                  fontSize=36, textColor=OLIVE,
                                  alignment=TA_CENTER, leading=40),
        "footer":  ParagraphStyle("footer", parent=base["Normal"],
                                  fontSize=8, textColor=colors.HexColor("#666"),
                                  alignment=TA_CENTER),
    }


def _severity_color(severity: str):
    return {
        "critical": RED, "warning": AMBER, "info": OLIVE,
    }.get((severity or "").lower(), AMBER)


# ════════════════════════════════════════════════════════════════════════════
# HEADER COMMUN
# ════════════════════════════════════════════════════════════════════════════
def _header(st, doc_title: str, reference: str):
    title_row = Table([[
        Paragraph(f"🌾 <b>{COMPANY_NAME}</b>", st["title"]),
        Paragraph(
            f"<b>{doc_title}</b><br/>"
            f"<font size=8 color='#888'>"
            f"Émis le {datetime.utcnow().strftime('%d/%m/%Y')}"
            f"</font>",
            ParagraphStyle("h", parent=st["normal"],
                           alignment=TA_RIGHT, fontSize=14, textColor=TERRA),
        ),
    ]], colWidths=[10 * cm, 7 * cm])
    title_row.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    # Référence et infos
    sub = Table([[
        Paragraph(f"<b>Référence :</b> {reference}", st["small"]),
    ]], colWidths=[17 * cm])
    sub.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), CREAM),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    return [title_row, Spacer(1, 0.2 * cm), sub, Spacer(1, 0.4 * cm)]


def _customer_block(st, customer: dict):
    """Bloc client."""
    lines = []
    if customer.get("full_name"):
        lines.append(f"<b>{customer['full_name']}</b>")
    if customer.get("email"):
        lines.append(customer["email"])
    if customer.get("phone"):
        lines.append(f"Tél : {customer['phone']}")
    if not lines:
        return None
    return Paragraph("<br/>".join(lines), st["normal"])


def _kv_table(st, items: list[tuple[str, str]], col_widths=None) -> Table:
    """Petite table clé/valeur."""
    if not items:
        return None
    rows = [[
        Paragraph(f"<b>{k}</b>", st["small"]),
        Paragraph(str(v) if v is not None else "—", st["normal"]),
    ] for k, v in items]
    cw = col_widths or [5 * cm, 12 * cm]
    t = Table(rows, colWidths=cw)
    t.setStyle(TableStyle([
        ("LINEBELOW", (0, 0), (-1, -2), 0.25, colors.HexColor("#eee")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    return t


def _footer(st):
    return Paragraph(
        f"{COMPANY_NAME} — Tél {COMPANY_PHONE} — WhatsApp {COMPANY_WHATSAPP}<br/>"
        f"Document généré automatiquement — ne pas répondre.",
        st["footer"],
    )


# ════════════════════════════════════════════════════════════════════════════
# RAPPORT DIAGNOSTIC
# ════════════════════════════════════════════════════════════════════════════
PLAN_LABELS = {
    "standard": "Diagnostic Standard",
    "improved": "Diagnostic Amélioré",
    "complete": "Diagnostic Complet",
}

SOIL_LABELS = {
    "ph": "pH",
    "salinite": "Salinité (dS/m)",
    "matiere_organique": "Matière organique (%)",
    "azote": "Azote total N (%)",
    "phosphore": "Phosphore P (mg/kg)",
    "potassium": "Potassium K (mg/kg)",
    "texture": "Texture",
    "humidite_sol": "Humidité du sol (%)",
    "clay_pct": "Argile (%)",
    "sand_pct": "Sable (%)",
    "silt_pct": "Limon (%)",
    "calcaire_total": "Calcaire total (%)",
    "cec": "CEC",
}

CLIMAT_LABELS = {
    "precipitation_totale": "Précipitations annuelles (mm)",
    "temperature_max": "Température maximale (°C)",
    "temperature_min": "Température minimale (°C)",
    "temperature_moy": "Température moyenne (°C)",
    "humidite_moyenne": "Humidité moyenne (%)",
    "rayonnement_solaire": "Rayonnement solaire",
    "vent_moyen": "Vent moyen",
    "score_aridite": "Indice d'aridité",
}


def build_diagnostic_pdf(diag: dict, customer: dict = None) -> bytes:
    """
    Génère le PDF d'un rapport de diagnostic.

    `diag` doit contenir : id, plan_type, latitude, longitude, sol_data,
    climat_data, score_global, label, problemes, solutions,
    cultures_adaptees, created_at.
    """
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=A4,
        leftMargin=2*cm, rightMargin=2*cm,
        topMargin=1.5*cm, bottomMargin=1.5*cm,
        title=f"Rapport diagnostic #{diag.get('id')} — Agripredict",
        author=COMPANY_NAME,
    )
    st = _styles()
    flow = []

    plan_lbl = PLAN_LABELS.get(diag.get("plan_type"), "Diagnostic")
    ref = f"DIAG-{diag.get('id', '?'):06d}"

    flow += _header(st, plan_lbl, ref)

    # ─── Bloc client + infos ─────
    cust = _customer_block(st, customer or {})
    info_items = []
    if diag.get("created_at"):
        info_items.append(("Date", _fmt_date(diag["created_at"])))
    if diag.get("latitude") is not None and diag.get("longitude") is not None:
        coords = f"{diag['latitude']}, {diag['longitude']}"
        info_items.append(("Coordonnées GPS", coords))
        info_items.append(("Itinéraire",
                           f"https://maps.google.com/?q={diag['latitude']},{diag['longitude']}"))
    if diag.get("parcelle_nom"):
        info_items.append(("Parcelle", diag["parcelle_nom"]))
    elif diag.get("parcelle_id"):
        info_items.append(("Parcelle", f"#{diag['parcelle_id']}"))
    info_items.append(("Type de plan", plan_lbl))

    if cust:
        block = Table([[cust, _kv_table(st, info_items, col_widths=[3*cm, 5.5*cm])]],
                      colWidths=[8 * cm, 9 * cm])
        block.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP")]))
        flow.append(block)
    else:
        flow.append(_kv_table(st, info_items))
    flow.append(Spacer(1, 0.4 * cm))

    # ─── Score global ─────
    flow.append(Paragraph("Score global", st["h2"]))
    score = diag.get("score_global") or 0
    label = diag.get("label") or "—"
    score_color = GREEN if score >= 70 else (AMBER if score >= 50 else RED)
    score_box = Table([
        [Paragraph(
            f"<font size=40 color='{score_color.hexval()}'><b>{score}</b></font>"
            f"<font size=16 color='#999'> / 100</font>",
            ParagraphStyle("sc", alignment=TA_CENTER, fontSize=40, leading=46))],
        [Paragraph(
            f"<font size=13 color='{score_color.hexval()}'><b>{label}</b></font>",
            ParagraphStyle("sl", alignment=TA_CENTER, fontSize=13, leading=18,
                           spaceBefore=4))],
    ], colWidths=[17 * cm])
    score_box.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), CREAM),
        ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#ddd")),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("TOPPADDING", (0, 0), (0, 0), 10),
        ("BOTTOMPADDING", (0, 0), (0, 0), 2),
        ("TOPPADDING", (0, 1), (0, 1), 2),
        ("BOTTOMPADDING", (0, 1), (0, 1), 10),
    ]))
    flow.append(score_box)
    flow.append(Spacer(1, 0.4 * cm))

    # ─── Analyse SOL ─────
    sol = diag.get("sol_data") or {}
    if sol:
        flow.append(Paragraph("Analyse du sol", st["h2"]))
        items = []
        for k, lbl in SOIL_LABELS.items():
            if k in sol and sol[k] not in (None, ""):
                items.append((lbl, sol[k]))
        # Champs additionnels non listés
        for k, v in sol.items():
            if k not in SOIL_LABELS and v not in (None, ""):
                items.append((k, v))
        if items:
            flow.append(_kv_table(st, items))
        flow.append(Spacer(1, 0.3 * cm))

    # ─── Analyse CLIMAT ─────
    cli = diag.get("climat_data") or {}
    if cli:
        flow.append(Paragraph("Analyse du climat", st["h2"]))
        items = []
        for k, lbl in CLIMAT_LABELS.items():
            if k in cli and cli[k] not in (None, ""):
                items.append((lbl, cli[k]))
        for k, v in cli.items():
            if k not in CLIMAT_LABELS and v not in (None, "") and not isinstance(v, (dict, list)):
                items.append((k, v))
        if items:
            flow.append(_kv_table(st, items))
        flow.append(Spacer(1, 0.3 * cm))

    # ─── Problèmes détectés ─────
    problems = diag.get("problemes") or []
    if problems:
        flow.append(Paragraph(f"Problèmes détectés ({len(problems)})", st["h2"]))
        for p in problems:
            sev = (p.get("severity") or "warning").lower()
            color = _severity_color(sev)
            title = p.get("title") or p.get("description") or "—"
            desc = p.get("description") or ""
            # Évite d'afficher deux fois la même phrase
            show_desc = desc and desc.strip() != title.strip()
            body = f"<font color='{color.hexval()}'><b>● {title}</b></font>"
            if show_desc:
                body += f"<br/><font size=9>{desc}</font>"
            block = Table([[
                Paragraph(body, st["normal"]),
            ]], colWidths=[17 * cm])
            block.setStyle(TableStyle([
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ("LINEBELOW", (0, 0), (-1, -1), 0.25, colors.HexColor("#eee")),
            ]))
            flow.append(block)
        flow.append(Spacer(1, 0.3 * cm))

    # ─── Solutions recommandées ─────
    solutions = diag.get("solutions") or []
    if solutions:
        flow.append(Paragraph(f"Solutions recommandées ({len(solutions)})", st["h2"]))
        for s in solutions:
            title = s.get("title") or "—"
            detail = s.get("detail") or s.get("description") or ""
            block = Table([[
                Paragraph(
                    f"<b>✓ {title}</b><br/>"
                    f"<font size=9>{detail}</font>",
                    st["normal"]),
            ]], colWidths=[17 * cm])
            block.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#f4f9ed")),
                ("BOX", (0, 0), (-1, -1), 0.25, colors.HexColor("#d0e5b8")),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]))
            flow.append(block)
            flow.append(Spacer(1, 0.1 * cm))
        flow.append(Spacer(1, 0.2 * cm))

    # ─── Cultures adaptées ─────
    cultures = diag.get("cultures_adaptees") or []
    if cultures:
        flow.append(Paragraph(f"Cultures adaptées ({len(cultures)})", st["h2"]))
        rows = [["Culture", "Variété", "Score", "Justification"]]
        for c in cultures[:10]:
            # Compat : le service renvoie nom_commun / nom_variete /
            # score_compatibilite / raison (et fallback sur d'anciennes clés).
            espece = c.get("nom_commun") or c.get("espece") or "—"
            variete = c.get("nom_variete") or c.get("genotype") or c.get("variete") or "—"
            sc = c.get("score_compatibilite")
            if sc is None:
                sc = c.get("score")
            if isinstance(sc, (int, float)):
                # score 0-1 → pourcentage lisible
                score_txt = f"{round(sc * 100)}%" if sc <= 1 else f"{round(sc)}"
            else:
                score_txt = "—"
            justif = c.get("raison") or c.get("justification") or c.get("note") or "—"
            rows.append([
                espece,
                variete,
                score_txt,
                str(justif)[:70],
            ])
        t = Table(rows, colWidths=[4.5*cm, 4*cm, 1.5*cm, 7*cm])
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), OLIVE),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("LINEBELOW", (0, 0), (-1, -2), 0.25, colors.HexColor("#eee")),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("LEFTPADDING", (0, 0), (-1, -1), 4),
            ("TOPPADDING", (0, 0), (-1, -1), 3),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ]))
        flow.append(t)
        flow.append(Spacer(1, 0.3 * cm))

    flow.append(Spacer(1, 0.4 * cm))
    flow.append(_footer(st))

    doc.build(flow)
    buf.seek(0)
    return buf.getvalue()


# ════════════════════════════════════════════════════════════════════════════
# RAPPORT PRÉDICTION
# ════════════════════════════════════════════════════════════════════════════
def build_prediction_pdf(pred: dict, customer: dict = None) -> bytes:
    """
    Génère le PDF d'un rapport de prédiction.

    `pred` doit contenir : id, model_version, input_features, rendement_predicted,
    qualite_predicted, risk_level, cost_estimate, created_at, parcelle_id.
    """
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=A4,
        leftMargin=2*cm, rightMargin=2*cm,
        topMargin=1.5*cm, bottomMargin=1.5*cm,
        title=f"Rapport prédiction #{pred.get('id')} — Agripredict",
        author=COMPANY_NAME,
    )
    st = _styles()
    flow = []

    ref = f"PRED-{pred.get('id', '?'):06d}"
    flow += _header(st, "Rapport de Prédiction", ref)

    cust = _customer_block(st, customer or {})
    info_items = []
    if pred.get("created_at"):
        info_items.append(("Date", _fmt_date(pred["created_at"])))
    if pred.get("parcelle_nom"):
        info_items.append(("Parcelle", pred["parcelle_nom"]))
    elif pred.get("parcelle_id"):
        info_items.append(("Parcelle", f"#{pred['parcelle_id']}"))
    # Modèle ML retiré volontairement (info technique non destinée au client)

    if cust:
        block = Table([[cust, _kv_table(st, info_items, col_widths=[3*cm, 5.5*cm])]],
                      colWidths=[8 * cm, 9 * cm])
        block.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP")]))
        flow.append(block)
    else:
        flow.append(_kv_table(st, info_items))
    flow.append(Spacer(1, 0.4 * cm))

    # ─── Résultats principaux ─────
    flow.append(Paragraph("Résultats de la prédiction", st["h2"]))
    rendement = pred.get("rendement_predicted")
    qualite = pred.get("qualite_predicted")
    # qualite stockée en 0-1 → afficher en /100
    if qualite is not None and qualite <= 1:
        qualite_pct = qualite * 100
    else:
        qualite_pct = qualite
    risk = pred.get("risk_level") or "—"
    risk_color = {"low": GREEN, "medium": AMBER, "high": RED,
                  "faible": GREEN, "modéré": AMBER, "moyen": AMBER, "élevé": RED}.get(
        (risk or "").lower(), AMBER)

    results = Table([[
        Paragraph(
            f"<b>Rendement prédit</b><br/><br/>"
            f"<font size=22 color='{OLIVE.hexval()}'>"
            f"{f'{rendement:.1f}' if rendement is not None else '—'}</font>"
            f"<font size=10 color='#888'> q/ha</font>",
            ParagraphStyle("rendement", alignment=TA_CENTER, fontSize=10,
                           textColor=INK, leading=16)),
        Paragraph(
            f"<b>Qualité estimée</b><br/><br/>"
            f"<font size=22 color='{TERRA.hexval()}'>"
            f"{f'{qualite_pct:.0f}' if qualite_pct is not None else '—'}</font>"
            f"<font size=10 color='#888'>/100</font>",
            ParagraphStyle("qualite", alignment=TA_CENTER, fontSize=10,
                           textColor=INK, leading=16)),
        Paragraph(
            f"<b>Niveau de risque</b><br/><br/>"
            f"<font size=18 color='{risk_color.hexval()}'>{risk.upper()}</font>",
            ParagraphStyle("risk", alignment=TA_CENTER, fontSize=10,
                           textColor=INK, leading=16)),
    ]], colWidths=[5.7 * cm, 5.7 * cm, 5.6 * cm])
    results.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), CREAM),
        ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#ddd")),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 12),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 12),
    ]))
    flow.append(results)
    flow.append(Spacer(1, 0.4 * cm))

    # ─── Paramètres saisis ─────
    inputs = pred.get("input_features") or {}
    if inputs:
        flow.append(Paragraph("Paramètres saisis", st["h2"]))
        items = []
        # Trier : sol, climat, autres
        sol_keys   = [k for k in inputs if k in SOIL_LABELS]
        cli_keys   = [k for k in inputs if k in CLIMAT_LABELS]
        other_keys = [k for k in inputs if k not in sol_keys + cli_keys]
        if sol_keys:
            items.append(("─ Sol ─", ""))
            for k in sol_keys:
                items.append((SOIL_LABELS[k], inputs[k]))
        if cli_keys:
            items.append(("─ Climat ─", ""))
            for k in cli_keys:
                items.append((CLIMAT_LABELS[k], inputs[k]))
        if other_keys:
            items.append(("─ Autres ─", ""))
            for k in other_keys:
                v = inputs[k]
                if isinstance(v, (dict, list)):
                    continue
                items.append((k, v))
        flow.append(_kv_table(st, items))
        flow.append(Spacer(1, 0.3 * cm))

    # ─── Estimation coûts ─────
    cost = pred.get("cost_estimate")
    if cost:
        flow.append(Paragraph("Estimation des coûts", st["h2"]))
        if isinstance(cost, dict):
            items = [(k, f"{v}" if not isinstance(v, (int, float))
                     else f"{v:,.0f} DA".replace(",", " "))
                     for k, v in cost.items() if not isinstance(v, (dict, list))]
        else:
            # cost est un nombre simple
            try:
                items = [("Coût total estimé", f"{float(cost):,.0f} DA".replace(",", " "))]
            except (TypeError, ValueError):
                items = [("Coût total estimé", str(cost))]
        if items:
            flow.append(_kv_table(st, items))
        flow.append(Spacer(1, 0.3 * cm))

    flow.append(Spacer(1, 0.4 * cm))
    flow.append(_footer(st))

    doc.build(flow)
    buf.seek(0)
    return buf.getvalue()


# ════════════════════════════════════════════════════════════════════════════
# UTILS
# ════════════════════════════════════════════════════════════════════════════
def _fmt_date(iso_or_dt):
    if not iso_or_dt:
        return "—"
    if isinstance(iso_or_dt, str):
        try:
            d = datetime.fromisoformat(iso_or_dt.replace("Z", "+00:00"))
        except Exception:
            return iso_or_dt
    elif isinstance(iso_or_dt, datetime):
        d = iso_or_dt
    else:
        return str(iso_or_dt)
    return d.strftime("%d/%m/%Y %H:%M")
