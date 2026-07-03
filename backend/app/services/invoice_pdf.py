"""
Génération de factures PDF avec ReportLab.

Mise en page :
  - En-tête avec logo et nom AGRIPREDICT
  - Bloc "émetteur" (entreprise) à gauche
  - Bloc "client" à droite
  - Numéro et date de facture
  - Tableau des lignes
  - Total
  - Informations de paiement (CCP / BaridiMob)
  - Pied de page avec WhatsApp et téléphone
"""
import io
from datetime import datetime

from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import cm
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT, TA_RIGHT, TA_CENTER
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, KeepTogether
)

from app.constants import (
    COMPANY_NAME, COMPANY_PHONE, COMPANY_WHATSAPP,
    COMPANY_CCP, COMPANY_BARIDIMOB, COMPANY_ADDRESS, COMPANY_EMAIL,
)

# Couleurs de la charte
OLIVE = colors.HexColor("#62712e")
TERRA = colors.HexColor("#cc6437")
CREAM = colors.HexColor("#f7f5ee")
INK   = colors.HexColor("#2b2b2b")


def _build_styles():
    """Styles de paragraphes utilisés dans la facture."""
    base = getSampleStyleSheet()
    return {
        "title": ParagraphStyle(
            "title", parent=base["Title"],
            fontSize=22, textColor=OLIVE, alignment=TA_LEFT,
            spaceAfter=2,
        ),
        "subtitle": ParagraphStyle(
            "subtitle", parent=base["Normal"],
            fontSize=10, textColor=INK, spaceAfter=12,
        ),
        "h2": ParagraphStyle(
            "h2", parent=base["Heading2"],
            fontSize=12, textColor=OLIVE, spaceAfter=4, spaceBefore=8,
        ),
        "label": ParagraphStyle(
            "label", parent=base["Normal"],
            fontSize=8, textColor=colors.HexColor("#888"), spaceAfter=1,
        ),
        "value": ParagraphStyle(
            "value", parent=base["Normal"],
            fontSize=10, textColor=INK, spaceAfter=4,
        ),
        "normal": ParagraphStyle(
            "normal", parent=base["Normal"],
            fontSize=10, textColor=INK,
        ),
        "small": ParagraphStyle(
            "small", parent=base["Normal"],
            fontSize=8, textColor=colors.HexColor("#666"),
        ),
        "total": ParagraphStyle(
            "total", parent=base["Normal"],
            fontSize=14, textColor=TERRA, alignment=TA_RIGHT,
        ),
        "footer": ParagraphStyle(
            "footer", parent=base["Normal"],
            fontSize=8, textColor=colors.HexColor("#666"),
            alignment=TA_CENTER,
        ),
    }


def _header_block(styles):
    """En-tête de page : nom entreprise + sous-titre."""
    rows = [[
        Paragraph(f"🌾 <b>{COMPANY_NAME}</b>", styles["title"]),
        Paragraph(
            f"<b>FACTURE</b><br/>"
            f"<font size=8 color='#888'>"
            f"Émise le {datetime.utcnow().strftime('%d/%m/%Y')}"
            f"</font>",
            ParagraphStyle("hdrRight", parent=styles["normal"],
                           alignment=TA_RIGHT, fontSize=14, textColor=TERRA),
        ),
    ]]
    t = Table(rows, colWidths=[10 * cm, 7 * cm])
    t.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING",  (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
    ]))
    return t


def _parties_block(styles, customer: dict, reference: str):
    """Deux colonnes : Émetteur / Destinataire + référence."""
    emetteur_html = (
        f"<b>{COMPANY_NAME}</b><br/>"
        f"{COMPANY_ADDRESS}<br/>"
        f"Tél : {COMPANY_PHONE}<br/>"
        f"WhatsApp : {COMPANY_WHATSAPP}<br/>"
        f"{COMPANY_EMAIL}"
    )

    client_lines = []
    if customer.get("full_name"):
        client_lines.append(f"<b>{customer['full_name']}</b>")
    if customer.get("phone"):
        client_lines.append(f"Tél : {customer['phone']}")
    if customer.get("email"):
        client_lines.append(customer["email"])
    if customer.get("address"):
        client_lines.append(customer["address"])
    client_html = "<br/>".join(client_lines) or "—"

    rows = [
        [
            Paragraph("<b>ÉMETTEUR</b>", styles["label"]),
            Paragraph("<b>CLIENT</b>", styles["label"]),
        ],
        [
            Paragraph(emetteur_html, styles["value"]),
            Paragraph(client_html, styles["value"]),
        ],
        [
            Paragraph(f"<b>Référence facture :</b> {reference}",
                      styles["value"]),
            "",
        ],
    ]
    t = Table(rows, colWidths=[8.5 * cm, 8.5 * cm])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), CREAM),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING",  (0, 0), (-1, -1), 8),
        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ("TOPPADDING",   (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING",(0, 0), (-1, -1), 6),
        ("SPAN", (0, 2), (1, 2)),
        ("BACKGROUND", (0, 2), (1, 2), CREAM),
        ("LINEABOVE", (0, 2), (1, 2), 0.5, colors.HexColor("#ddd")),
    ]))
    return t


def _items_table(styles, plan_name: str, breakdown: list, total: float):
    """Tableau des lignes de facture + total."""
    header = ["Désignation", "Montant (DA)"]
    rows = [header]

    if breakdown:
        for line in breakdown:
            rows.append([line.get("label", ""), f"{float(line.get('amount', 0)):,.2f}"])
    else:
        # Facture simple : une seule ligne = plan complet
        rows.append([plan_name, f"{float(total):,.2f}"])

    rows.append(["", ""])  # ligne séparatrice
    rows.append([Paragraph("<b>TOTAL TTC</b>",
                           ParagraphStyle("totLbl", fontSize=11,
                                          textColor=INK, alignment=TA_RIGHT)),
                 Paragraph(f"<b>{float(total):,.2f} DA</b>",
                           ParagraphStyle("totVal", fontSize=13,
                                          textColor=TERRA, alignment=TA_RIGHT))])

    t = Table(rows, colWidths=[12 * cm, 5 * cm])
    t.setStyle(TableStyle([
        # En-tête
        ("BACKGROUND",  (0, 0), (-1, 0), OLIVE),
        ("TEXTCOLOR",   (0, 0), (-1, 0), colors.white),
        ("FONTNAME",    (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE",    (0, 0), (-1, 0), 10),
        ("ALIGN",       (1, 0), (1, -1), "RIGHT"),
        # Corps
        ("FONTSIZE",    (0, 1), (-1, -1), 10),
        ("LINEBELOW",   (0, 1), (-1, -3), 0.25, colors.HexColor("#ddd")),
        ("VALIGN",      (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ("RIGHTPADDING",(0, 0), (-1, -1), 8),
        ("TOPPADDING",  (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING",(0, 0), (-1, -1), 6),
        # Total
        ("LINEABOVE",   (0, -1), (-1, -1), 1, OLIVE),
        ("BACKGROUND",  (0, -1), (-1, -1), CREAM),
    ]))
    return t


def _payment_info_block(styles):
    """Bloc d'instructions de paiement (CCP / BaridiMob)."""
    rows = [
        [Paragraph("<b>INFORMATIONS DE PAIEMENT</b>", styles["label"])],
        [Paragraph(
            f"Effectuez votre versement sur l'un des comptes suivants, puis "
            f"envoyez la photo de votre reçu sur WhatsApp.",
            styles["normal"])],
        [Table([
            [Paragraph("<b>CCP</b>", styles["normal"]),
             Paragraph(COMPANY_CCP, styles["normal"])],
            [Paragraph("<b>BaridiMob</b>", styles["normal"]),
             Paragraph(COMPANY_BARIDIMOB, styles["normal"])],
            [Paragraph("<b>WhatsApp</b>", styles["normal"]),
             Paragraph(COMPANY_WHATSAPP, styles["normal"])],
        ], colWidths=[3.5 * cm, 13.5 * cm],
            style=TableStyle([
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
            ]),
        )],
    ]
    t = Table(rows, colWidths=[17 * cm])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), CREAM),
        ("BOX",        (0, 0), (-1, -1), 0.5, colors.HexColor("#ddd")),
        ("LEFTPADDING",   (0, 0), (-1, -1), 10),
        ("RIGHTPADDING",  (0, 0), (-1, -1), 10),
        ("TOPPADDING",    (0, 0), (-1, -1), 8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
    ]))
    return t


def google_maps_url(latitude: float, longitude: float) -> str:
    """Construit un lien Google Maps `?q=lat,lng` pointant sur le terrain."""
    return f"https://maps.google.com/?q={latitude},{longitude}"


def build_invoice_pdf(
    *,
    reference: str,
    plan_name: str,
    amount: float,
    breakdown: list | None = None,
    customer: dict | None = None,
    extra_info: list | None = None,
) -> bytes:
    """
    Construit le PDF de facture et retourne les bytes.

    Args:
        reference : numéro de facture (ex : FAC-202605-0042)
        plan_name : libellé du plan (ex : "Plan Standard")
        amount    : montant TTC en DA
        breakdown : optionnel — liste de {label, amount} pour le détail
        customer  : dict {full_name, phone, email, address}
        extra_info: liste de (label, value) à ajouter en bas (RDV, adresse, etc.)
    """
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=A4,
        leftMargin=2 * cm, rightMargin=2 * cm,
        topMargin=1.5 * cm, bottomMargin=1.5 * cm,
        title=f"Facture {reference} — Agripredict",
        author=COMPANY_NAME,
    )

    styles = _build_styles()
    flow = []

    # En-tête
    flow.append(_header_block(styles))
    flow.append(Spacer(1, 0.4 * cm))

    # Émetteur + Client
    flow.append(_parties_block(styles, customer or {}, reference))
    flow.append(Spacer(1, 0.6 * cm))

    # Lignes + total
    flow.append(Paragraph("Détail de la prestation", styles["h2"]))
    flow.append(_items_table(styles, plan_name, breakdown or [], amount))
    flow.append(Spacer(1, 0.6 * cm))

    # Infos additionnelles (ex: RDV, adresse intervention)
    if extra_info:
        flow.append(Paragraph("Informations complémentaires", styles["h2"]))
        rows = [[Paragraph(f"<b>{k}</b>", styles["value"]),
                 Paragraph(str(v), styles["value"])] for k, v in extra_info]
        t = Table(rows, colWidths=[5 * cm, 12 * cm])
        t.setStyle(TableStyle([
            ("LINEBELOW", (0, 0), (-1, -2), 0.25, colors.HexColor("#eee")),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 4),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ]))
        flow.append(t)
        flow.append(Spacer(1, 0.6 * cm))

    # Paiement
    flow.append(_payment_info_block(styles))
    flow.append(Spacer(1, 0.8 * cm))

    # Pied
    flow.append(Paragraph(
        f"{COMPANY_NAME} — Tél : {COMPANY_PHONE} — WhatsApp : "
        f"{COMPANY_WHATSAPP}<br/>"
        "Merci pour votre confiance.",
        styles["footer"],
    ))

    doc.build(flow)
    buf.seek(0)
    return buf.getvalue()
