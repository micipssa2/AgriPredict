"""Export PDF avec reportlab"""
import io
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from reportlab.lib import colors


def export_pdf_report(title, subtitle, sections):
    """sections : liste de dicts avec heading + (text|table)"""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4,
                              leftMargin=2*cm, rightMargin=2*cm,
                              topMargin=2*cm, bottomMargin=2*cm)
    styles = getSampleStyleSheet()
    elements = []
    elements.append(Paragraph(title, styles["Title"]))
    if subtitle:
        elements.append(Paragraph(subtitle, styles["Heading3"]))
    elements.append(Spacer(1, 0.5*cm))

    for sec in sections:
        elements.append(Paragraph(sec.get("heading", ""), styles["Heading2"]))
        if "text" in sec:
            elements.append(Paragraph(sec["text"], styles["Normal"]))
        if "table" in sec:
            t = Table(sec["table"], hAlign="LEFT")
            t.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#62712e")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("GRID", (0, 0), (-1, -1), 0.25, colors.grey),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]))
            elements.append(t)
        elements.append(Spacer(1, 0.4*cm))

    doc.build(elements)
    buf.seek(0)
    return buf.getvalue()
