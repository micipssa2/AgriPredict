"""
G×E Overview v5 — analyses sur ObservationAgg (2M obs).

ARCHITECTURE v5 — séparation claire en 2 endpoints distincts :

  ┌──────────────────────────────────────────────────────────────┐
  │  /overview/run  → Décomposition de variance G×E×M            │
  │     Scope : multi-espèces autorisé (toute catégorie OK)      │
  │     Pas de cap → utilise TOUTES les obs (agrégation SQL)     │
  │     1 figure : barchart % SS (G, E, M, G×E, G×M, E×M, G×E×M) │
  │                                                              │
  │  /stability/run → AMMI + Finlay-Wilkinson + Wricke           │
  │     Scope : 1 espèce OBLIGATOIRE (logique agronomique)       │
  │     Mode : "ge" (2 facteurs) ou "gem" (3 facteurs)           │
  │     3 figures : biplot AMMI, β FW, Wi% Wricke                │
  └──────────────────────────────────────────────────────────────┘

Cache mémoire LRU + agrégation SQL → réponses rapides même sur 2M obs.
"""
from typing import Dict, Any, List, Optional, Tuple
import hashlib
import json

import numpy as np
import pandas as pd
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.business import ObservationAgg
from app.models.agro import Genotype, Espece, Categorie, Site, Management
from app.models.gxe_cells import GxECell


# ════════════════════ CONSTANTES ════════════════════
C_PRIMARY = "#01696f"; C_GOLD = "#d19900"; C_VIOLET = "#a12c7b"; C_INK = "#2E3540"

# Cache mémoire (séparé par endpoint)
_CACHE: Dict[str, Any] = {}
_CACHE_MAX = 64


# ════════════════════ CACHE HELPERS ════════════════════

def _ck(*args) -> str:
    return hashlib.md5(json.dumps(args, sort_keys=True).encode()).hexdigest()


def clear_cache() -> int:
    n = len(_CACHE); _CACHE.clear(); return n


def _cache_set(key: str, value: Any):
    if len(_CACHE) >= _CACHE_MAX:
        try: del _CACHE[next(iter(_CACHE))]
        except StopIteration: pass
    _CACHE[key] = value


# ════════════════════ HELPERS COMMUNS : requête sur table pré-agrégée ════════════════════

def _build_cells_query(db: Session, categorie_id, espece_id, annee_debut, annee_fin):
    """
    Construit la requête sur la table pré-agrégée gxe_cells.
    AUCUNE JOINTURE — labels déjà dénormalisés dans la table.

    C'est ce qui fait passer la requête de 10-30 s à <1 s.
    """
    q = db.query(
        GxECell.id_genotype,
        GxECell.nom_variete,
        GxECell.id_espece,
        GxECell.nom_espece,
        GxECell.id_categorie,
        GxECell.nom_categorie,
        GxECell.id_site,
        GxECell.nom_site,
        GxECell.annee,
        GxECell.id_management,
        GxECell.mgmt_label,
        GxECell.rendement_moy,
        GxECell.qualite_moy,
        GxECell.n,
    )
    if categorie_id is not None: q = q.filter(GxECell.id_categorie == categorie_id)
    if espece_id is not None:    q = q.filter(GxECell.id_espece == espece_id)
    if annee_debut is not None:  q = q.filter(GxECell.annee >= annee_debut)
    if annee_fin is not None:    q = q.filter(GxECell.annee <= annee_fin)
    return q


def _rows_to_df(rows) -> pd.DataFrame:
    if not rows:
        return pd.DataFrame()
    return pd.DataFrame([{
        "id_genotype":   r.id_genotype,
        "nom_variete":   r.nom_variete or f"G{r.id_genotype}",
        "id_espece":     r.id_espece,
        "nom_espece":    r.nom_espece,
        "id_categorie":  r.id_categorie,
        "nom_categorie": r.nom_categorie,
        "id_site":       r.id_site,
        "nom_site":      r.nom_site or f"S{r.id_site}",
        "annee":         r.annee,
        "id_management": r.id_management,
        "mgmt_label":    r.mgmt_label or "default",
        "rendement":     float(r.rendement_moy) if r.rendement_moy is not None else np.nan,
        "Q_global":      float(r.qualite_moy)   if r.qualite_moy   is not None else np.nan,
        "n_obs_brut":    int(r.n or 1),
    } for r in rows])


# ════════════════════ DÉCOMPOSITION DE VARIANCE (Type I) ════════════════════

def _variance_decomposition(d: pd.DataFrame, y: str) -> pd.DataFrame:
    sub = d[[y, "G", "E"] + (["M"] if "M" in d.columns else [])].dropna(subset=[y])
    if sub.empty:
        return pd.DataFrame(columns=["Source", "sum_sq", "SS_pct"])
    mu = sub[y].mean()
    ss_tot = float(((sub[y] - mu) ** 2).sum())
    if ss_tot <= 0:
        return pd.DataFrame(columns=["Source", "sum_sq", "SS_pct"])

    def ss_main(col):
        gm = sub.groupby(col, observed=True)[y].transform("mean")
        return float(((gm - mu) ** 2).sum())

    def ss_inter(cols, *ss_lower):
        cm = sub.groupby(cols, observed=True)[y].transform("mean")
        ss_joint = float(((cm - mu) ** 2).sum())
        return max(0.0, ss_joint - sum(ss_lower))

    ssG, ssE = ss_main("G"), ss_main("E")
    has_M = "M" in sub.columns and sub["M"].nunique() > 1
    ssM = ss_main("M") if has_M else 0.0
    ssGE = ss_inter(["G", "E"], ssG, ssE)

    if has_M:
        ssGM = ss_inter(["G", "M"], ssG, ssM)
        ssEM = ss_inter(["E", "M"], ssE, ssM)
        cell = sub.groupby(["G", "E", "M"], observed=True)[y].transform("mean")
        ss_cell = float(((cell - mu) ** 2).sum())
        ssGEM = max(0.0, ss_cell - ssG - ssE - ssM - ssGE - ssGM - ssEM)
        ss_res = max(0.0, ss_tot - ss_cell)
        sources = [("C(G)", ssG), ("C(E)", ssE), ("C(M)", ssM),
                   ("C(G):C(E)", ssGE), ("C(G):C(M)", ssGM), ("C(E):C(M)", ssEM),
                   ("C(G):C(E):C(M)", ssGEM), ("Residual", ss_res)]
    else:
        cell = sub.groupby(["G", "E"], observed=True)[y].transform("mean")
        ss_cell = float(((cell - mu) ** 2).sum())
        ss_res = max(0.0, ss_tot - ss_cell)
        sources = [("C(G)", ssG), ("C(E)", ssE),
                   ("C(G):C(E)", ssGE), ("Residual", ss_res)]

    out = pd.DataFrame(sources, columns=["Source", "sum_sq"])
    out["SS_pct"] = (out["sum_sq"] / ss_tot * 100).round(2)
    return out


# ════════════════════ AMMI / FW / WRICKE ════════════════════

def _ammi_compute(piv: pd.DataFrame):
    G = piv.mean(axis=1).values
    E = piv.mean(axis=0).values
    mu = piv.values.mean()
    D = piv.values - G[:, None] - E[None, :] + mu
    U, S, Vt = np.linalg.svd(D, full_matrices=False)
    sqrt_s = np.sqrt(S)
    g_scores = U * sqrt_s
    e_scores = Vt.T * sqrt_s
    total_var = float(np.sum(S ** 2))
    var_exp = [(s ** 2) / total_var for s in S] if total_var > 0 else [0.0] * len(S)
    k = min(2, len(S))
    return (list(piv.index.astype(str)), list(piv.columns.astype(str)),
            g_scores[:, :k], e_scores[:, :k], var_exp[:k])


def _finlay_wilkinson(piv: pd.DataFrame) -> pd.DataFrame:
    E_mean = piv.mean(axis=0).values
    var_E = E_mean.var(ddof=1)
    if var_E <= 0:
        return pd.DataFrame(columns=["genotype", "mean", "b_FW"])
    rows = []
    for geno, row in piv.iterrows():
        y = row.values
        cov = float(np.cov(y, E_mean, ddof=1)[0, 1])
        rows.append({"genotype": str(geno), "mean": float(y.mean()),
                     "b_FW": float(cov / var_E)})
    return pd.DataFrame(rows).sort_values("b_FW").reset_index(drop=True)


def _wricke(piv: pd.DataFrame) -> pd.DataFrame:
    M = piv.values
    G = M.mean(axis=1); E = M.mean(axis=0); mu = M.mean()
    interaction = M - G[:, None] - E[None, :] + mu
    W = (interaction ** 2).sum(axis=1)
    total = W.sum()
    Wi_pct = (W / total * 100) if total > 0 else W * 0
    return pd.DataFrame({
        "genotype": [str(g) for g in piv.index],
        "Wi":       [float(w) for w in W],
        "Wi_pct":   [float(w) for w in Wi_pct],
    }).sort_values("Wi").reset_index(drop=True)


def _build_pivot(df, geno_col, env_col, trait_col):
    sub = df[[geno_col, env_col, trait_col]].dropna(subset=[trait_col])
    if sub.empty:
        return pd.DataFrame()
    piv = sub.groupby([geno_col, env_col])[trait_col].mean().unstack()
    if piv.shape[0] < 2 or piv.shape[1] < 2:
        return pd.DataFrame()
    if piv.isna().any().any():
        piv = piv.fillna(piv.mean().mean())
    return piv


# ════════════════════ FIGURES PLOTLY ════════════════════

def _fig_variance_decomp(anova_R, anova_Q, label, has_m):
    """Barchart % SS. Auto-adapté G×E (4 sources) ou G×E×M (8 sources)."""
    if has_m:
        ordre = ["C(G)", "C(E)", "C(M)",
                 "C(G):C(E)", "C(G):C(M)", "C(E):C(M)",
                 "C(G):C(E):C(M)", "Residual"]
    else:
        ordre = ["C(G)", "C(E)", "C(G):C(E)", "Residual"]
    present = [s for s in ordre if (s in anova_R["Source"].values
                                    or s in anova_Q["Source"].values)]
    def vals(df, src):
        m = df[df["Source"] == src]["SS_pct"]
        return float(m.iloc[0]) if len(m) else 0.0
    y_R = [vals(anova_R, s) for s in present]
    y_Q = [vals(anova_Q, s) for s in present] if not anova_Q.empty else []
    data = [{
        "type": "bar", "name": "Rendement",
        "x": present, "y": y_R,
        "text": [f"{v:.1f}%" for v in y_R], "textposition": "outside",
        "marker": {"color": C_PRIMARY},
    }]
    if y_Q:
        data.append({
            "type": "bar", "name": "Q_global",
            "x": present, "y": y_Q,
            "text": [f"{v:.1f}%" for v in y_Q], "textposition": "outside",
            "marker": {"color": C_GOLD},
        })
    return {
        "data": data,
        "layout": {
            "title": f"Décomposition de variance {'G×E×M' if has_m else 'G×E'} — {label}",
            "barmode": "group",
            "xaxis": {"title": "Source de variation"},
            "yaxis": {"title": "% de SS expliquée"},
            "plot_bgcolor": "white", "paper_bgcolor": "white",
            "template": "plotly_white",
        },
    }


def _fig_ammi_biplot(g_codes, e_codes, g_scores, e_scores, var_exp, label):
    k = g_scores.shape[1]
    n_g, n_e = len(g_codes), len(e_codes)
    show_text = n_g <= 30 and n_e <= 30
    return {
        "data": [
            {
                "type": "scatter",
                "mode": "markers+text" if show_text else "markers",
                "name": "Génotypes",
                "x": [float(v) for v in g_scores[:, 0]],
                "y": [float(v) for v in (g_scores[:, 1] if k >= 2 else np.zeros(n_g))],
                "text": list(g_codes),
                "textposition": "top center",
                "marker": {"size": 10, "color": C_PRIMARY, "symbol": "circle"},
                "hovertemplate": "<b>%{text}</b><br>IPC1=%{x:.3f}<br>IPC2=%{y:.3f}<extra></extra>",
            },
            {
                "type": "scatter",
                "mode": "markers+text" if show_text else "markers",
                "name": "Environnements",
                "x": [float(v) for v in e_scores[:, 0]],
                "y": [float(v) for v in (e_scores[:, 1] if k >= 2 else np.zeros(n_e))],
                "text": list(e_codes),
                "textposition": "bottom center",
                "marker": {"size": 12, "color": C_VIOLET, "symbol": "diamond"},
                "hovertemplate": "<b>%{text}</b><br>IPC1=%{x:.3f}<br>IPC2=%{y:.3f}<extra></extra>",
            },
        ],
        "layout": {
            "title": f"Biplot AMMI (IPC1 × IPC2) — {label}",
            "xaxis": {"title": f"IPC1 ({var_exp[0]*100:.1f}%)",
                      "zeroline": True, "zerolinewidth": 1, "zerolinecolor": "#999"},
            "yaxis": {"title": f"IPC2 ({var_exp[1]*100:.1f}%)" if k >= 2 else "IPC2 (n/a)",
                      "zeroline": True, "zerolinewidth": 1, "zerolinecolor": "#999"},
            "hovermode": "closest", "showlegend": True,
            "plot_bgcolor": "white", "paper_bgcolor": "white",
            "template": "plotly_white",
        },
    }


def _fig_finlay_wilkinson(fw, label):
    if fw.empty:
        return _empty_fig(f"Finlay–Wilkinson β — {label}", "Données insuffisantes")
    n = len(fw)
    show_text = n <= 30
    colors = [C_PRIMARY if abs(b - 1) < 0.2 else (C_GOLD if b > 1.2 else C_VIOLET)
              for b in fw["b_FW"]]
    return {
        "data": [{
            "type": "bar",
            "x": fw["genotype"].tolist(),
            "y": [float(b) for b in fw["b_FW"]],
            "marker": {"color": colors},
            "text": [f"{b:.2f}" for b in fw["b_FW"]] if show_text else None,
            "textposition": "outside" if show_text else None,
            "hovertemplate": "<b>%{x}</b><br>β=%{y:.3f}<extra></extra>",
            "cliponaxis": False,
        }],
        "layout": {
            "title": (f"Pente Finlay–Wilkinson β par génotype — {label}"
                      "<br><sub>Vert : β≈1 stable · Or : β>1.2 réactif · Violet : β<0.8 conservateur</sub>"),
            "xaxis": {"title": "Génotype", "tickangle": -45 if n > 15 else -30,
                      "tickfont": {"size": 9 if n > 25 else 11}},
            "yaxis": {"title": "β (pente FW)"},
            "shapes": [{"type": "line", "xref": "paper", "x0": 0, "x1": 1,
                        "y0": 1, "y1": 1,
                        "line": {"color": "red", "dash": "dash", "width": 1}}],
            "plot_bgcolor": "white", "paper_bgcolor": "white",
            "template": "plotly_white",
        },
    }


def _fig_wricke(wr, label):
    if wr.empty:
        return _empty_fig(f"Wricke Wi% — {label}", "Données insuffisantes")
    n = len(wr)
    show_text = n <= 30
    colors = [C_PRIMARY if i < 3 else (C_VIOLET if i >= n - 3 else C_GOLD)
              for i in range(n)]
    return {
        "data": [{
            "type": "bar",
            "x": wr["genotype"].tolist(),
            "y": [float(v) for v in wr["Wi_pct"]],
            "marker": {"color": colors},
            "text": [f"{v:.1f}%" for v in wr["Wi_pct"]] if show_text else None,
            "textposition": "outside" if show_text else None,
            "hovertemplate": "<b>%{x}</b><br>Wi = %{y:.2f}%<extra></extra>",
            "cliponaxis": False,
        }],
        "layout": {
            "title": (f"Écovalence de Wricke (Wi%) — {label}"
                      "<br><sub>Vert : 3 plus stables · Violet : 3 plus instables</sub>"),
            "xaxis": {"title": "Génotype", "tickangle": -45 if n > 15 else -30,
                      "tickfont": {"size": 9 if n > 25 else 11}},
            "yaxis": {"title": "Wi (%)"},
            "plot_bgcolor": "white", "paper_bgcolor": "white",
            "template": "plotly_white",
        },
    }


def _empty_fig(title, msg):
    return {
        "data": [],
        "layout": {
            "title": title,
            "annotations": [{"text": msg, "xref": "paper", "yref": "paper",
                             "x": 0.5, "y": 0.5, "showarrow": False,
                             "font": {"size": 14, "color": "#888"}}],
            "xaxis": {"visible": False}, "yaxis": {"visible": False},
            "plot_bgcolor": "white", "paper_bgcolor": "white",
            "template": "plotly_white",
        },
    }


# ════════════════════ FONCTION GÉNÉRIQUE (pour datasets CSV uploadés) ════════════════════

def compute_gxe_figures(
    df: pd.DataFrame,
    geno_col: str,
    env_col: str,
    trait_col: str,
    label: str,
    q_col: Optional[str] = None,
    mgmt_col: Optional[str] = None,
    extra_warnings: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """
    Calcule les 4 figures G×E à partir d'un DataFrame arbitraire.
    Utilisée par le router /datasets/{id}/gxe pour les CSV uploadés.

    Retourne le même format que run_overview + run_stability combinés :
      {summary, figures{variance_decomp, ammi_biplot, finlay_wilkinson, wricke},
       tables{anova_rendement, anova_qglobal, finlay_wilkinson, wricke}, warnings}
    """
    warnings = list(extra_warnings or [])
    work = df.copy()
    work["G"] = work[geno_col].astype(str)
    work["E"] = work[env_col].astype(str)
    if mgmt_col and mgmt_col in work.columns and work[mgmt_col].nunique(dropna=True) >= 2:
        work["M"] = work[mgmt_col].astype(str)
        has_m = True
    else:
        has_m = False

    work["rendement"] = pd.to_numeric(work[trait_col], errors="coerce")
    if q_col and q_col in work.columns:
        work["Q_global"] = pd.to_numeric(work[q_col], errors="coerce")
    else:
        work["Q_global"] = np.nan

    figures: Dict[str, Any] = {}
    tables:  Dict[str, Any] = {}

    # 1. Décomposition de variance
    if work["rendement"].notna().any():
        anova_R = _variance_decomposition(work.assign(Y=work["rendement"]), "Y")
    else:
        anova_R = pd.DataFrame(columns=["Source", "sum_sq", "SS_pct"])
        warnings.append("Trait principal vide.")

    if work["Q_global"].notna().any():
        anova_Q = _variance_decomposition(work.assign(Y=work["Q_global"]), "Y")
    else:
        anova_Q = pd.DataFrame(columns=["Source", "sum_sq", "SS_pct"])
        if q_col:
            warnings.append(f"Colonne qualité '{q_col}' vide.")

    figures["variance_decomp"] = _fig_variance_decomp(anova_R, anova_Q, label, has_m)
    tables["anova_rendement"]  = anova_R.to_dict(orient="records")
    tables["anova_qglobal"]    = anova_Q.to_dict(orient="records")

    # 2-4 : AMMI + FW + Wricke (pivot G × E)
    piv = _build_pivot(work, "G", "E", "rendement")
    if piv.empty:
        warnings.append("Pivot G×E insuffisant (< 2×2) pour AMMI/FW/Wricke.")
        figures["ammi_biplot"]      = _empty_fig(f"Biplot AMMI — {label}", "Pivot G×E insuffisant")
        figures["finlay_wilkinson"] = _empty_fig(f"Finlay–Wilkinson β — {label}", "Pivot insuffisant")
        figures["wricke"]           = _empty_fig(f"Wricke Wi% — {label}", "Pivot insuffisant")
        tables["finlay_wilkinson"] = []
        tables["wricke"] = []
    else:
        g_codes, e_codes, g_scores, e_scores, var_exp = _ammi_compute(piv)
        figures["ammi_biplot"] = _fig_ammi_biplot(g_codes, e_codes, g_scores, e_scores,
                                                  var_exp, label)
        fw = _finlay_wilkinson(piv)
        figures["finlay_wilkinson"] = _fig_finlay_wilkinson(fw, label)
        tables["finlay_wilkinson"]  = fw.to_dict(orient="records")
        wr = _wricke(piv)
        figures["wricke"] = _fig_wricke(wr, label)
        tables["wricke"]  = wr.to_dict(orient="records")

    summary = {
        "n_obs":          int(len(work)),
        "n_genotypes":    int(work["G"].nunique()),
        "n_environments": int(work["E"].nunique()),
        "n_managements":  int(work["M"].nunique()) if has_m else 1,
        "has_management": has_m,
        "rdt_moyen":      float(work["rendement"].dropna().mean()) if work["rendement"].notna().any() else None,
        "q_global_moyen": float(work["Q_global"].dropna().mean()) if work["Q_global"].notna().any() else None,
    }
    return {"summary": summary, "figures": figures, "tables": tables,
            "warnings": warnings, "label": label}


# ════════════════════ ENDPOINT 1 : OVERVIEW (variance, all data) ════════════════════

def run_overview(
    db: Session,
    categorie_id: Optional[int] = None,
    espece_id: Optional[int] = None,
    annee_debut: Optional[int] = None,
    annee_fin: Optional[int] = None,
    bypass_cache: bool = False,
) -> Dict[str, Any]:
    """
    Décomposition de variance G×E×M sur TOUTES les données filtrées.
    Aucun cap : l'agrégation SQL fait que ça scale jusqu'à 2M+ obs.
    """
    key = _ck("overview", categorie_id, espece_id, annee_debut, annee_fin)
    if not bypass_cache and key in _CACHE:
        return {**_CACHE[key], "_from_cache": True}

    rows = _build_cells_query(db, categorie_id, espece_id, annee_debut, annee_fin).all()
    df = _rows_to_df(rows)

    if df.empty:
        payload = _empty_overview_payload(categorie_id, espece_id, annee_debut, annee_fin,
                                          "Aucune donnée pour ce filtre.")
        return payload

    n_total = int(df["n_obs_brut"].sum())
    has_m = df["mgmt_label"].nunique() >= 2

    # Préparation pour le calcul
    work = df.copy()
    work["G"] = work["nom_variete"]
    work["E"] = work["nom_site"].astype(str) + "_" + work["annee"].astype(str)
    if has_m:
        work["M"] = work["mgmt_label"]

    # Label
    if espece_id is not None and df["nom_espece"].nunique() == 1:
        label = df["nom_espece"].iloc[0]
    elif categorie_id is not None and df["nom_categorie"].nunique() == 1:
        label = f"Catégorie : {df['nom_categorie'].iloc[0]}"
    else:
        label = "Toutes catégories"

    yr_min, yr_max = int(df["annee"].min()), int(df["annee"].max())
    if annee_debut is not None or annee_fin is not None:
        label = f"{label} ({yr_min}–{yr_max})"

    # ANOVA
    anova_R = _variance_decomposition(work.assign(Y=work["rendement"]), "Y") \
        if work["rendement"].notna().any() else pd.DataFrame(columns=["Source","sum_sq","SS_pct"])
    anova_Q = _variance_decomposition(work.assign(Y=work["Q_global"]), "Y") \
        if work["Q_global"].notna().any() else pd.DataFrame(columns=["Source","sum_sq","SS_pct"])

    fig = _fig_variance_decomp(anova_R, anova_Q, label, has_m)

    payload = {
        "scope": {
            "categorie_id": categorie_id, "espece_id": espece_id,
            "annee_debut": annee_debut, "annee_fin": annee_fin,
            "label": label,
            "mode": "gem" if has_m else "ge",
        },
        "summary": {
            "n_obs_brut":      n_total,
            "n_cells":         int(len(df)),
            "n_genotypes":     int(df["id_genotype"].nunique()),
            "n_environments":  int((df["nom_site"].astype(str) + "_" + df["annee"].astype(str)).nunique()),
            "n_managements":   int(df["mgmt_label"].nunique()) if has_m else 1,
            "n_years":         int(df["annee"].nunique()),
            "n_especes":       int(df["id_espece"].nunique()),
            "has_management":  has_m,
            "annee_min":       yr_min,
            "annee_max":       yr_max,
            "rdt_moyen":       float(work["rendement"].dropna().mean()) if work["rendement"].notna().any() else None,
            "q_global_moyen":  float(work["Q_global"].dropna().mean())  if work["Q_global"].notna().any()  else None,
        },
        "figures": {"variance_decomp": fig},
        "tables": {
            "anova_rendement": anova_R.to_dict(orient="records"),
            "anova_qglobal":   anova_Q.to_dict(orient="records"),
        },
        "warnings": [],
        "_from_cache": False,
    }
    _cache_set(key, payload)
    return payload


def _empty_overview_payload(cat, esp, yd, yf, msg):
    return {
        "scope": {"categorie_id": cat, "espece_id": esp,
                  "annee_debut": yd, "annee_fin": yf, "label": "—", "mode": "ge"},
        "summary": {"n_obs_brut": 0, "n_cells": 0, "n_genotypes": 0,
                    "n_environments": 0, "n_managements": 0, "n_years": 0,
                    "n_especes": 0, "has_management": False,
                    "rdt_moyen": None, "q_global_moyen": None},
        "figures": {"variance_decomp": _empty_fig("Décomposition de variance G×E×M", msg)},
        "tables": {"anova_rendement": [], "anova_qglobal": []},
        "warnings": [msg],
    }


# ════════════════════ ENDPOINT 2 : STABILITY (AMMI/FW/Wricke, 1 espèce) ════════════════════

def run_stability(
    db: Session,
    espece_id: int,                          # OBLIGATOIRE
    annee_debut: Optional[int] = None,
    annee_fin: Optional[int] = None,
    mode: str = "ge",                        # "ge" (2 facteurs) | "gem" (3 facteurs)
    management_id: Optional[int] = None,     # Si mode="ge", on peut filtrer sur 1 management
    bypass_cache: bool = False,
) -> Dict[str, Any]:
    """
    Analyses de stabilité (AMMI, Finlay-Wilkinson, Wricke) sur 1 espèce.

    Modes :
      - "ge"  : ignore le management (moyenne sur tous les managements OU filtre management_id)
                → pivot G × Environnement
      - "gem" : management devient un facteur de l'environnement
                → pivot G × (Site × Année × Management)
    """
    if espece_id is None:
        return _empty_stability_payload(espece_id, annee_debut, annee_fin, mode,
                                        "Veuillez choisir une espèce.")
    if mode not in ("ge", "gem"):
        mode = "ge"

    key = _ck("stability", espece_id, annee_debut, annee_fin, mode, management_id)
    if not bypass_cache and key in _CACHE:
        return {**_CACHE[key], "_from_cache": True}

    rows = _build_cells_query(db, None, espece_id, annee_debut, annee_fin).all()
    df = _rows_to_df(rows)

    if df.empty:
        return _empty_stability_payload(espece_id, annee_debut, annee_fin, mode,
                                        "Aucune donnée pour cette espèce.")

    # Filtre management si demandé (uniquement en mode "ge")
    if mode == "ge" and management_id is not None:
        df = df[df["id_management"] == management_id]
        if df.empty:
            return _empty_stability_payload(espece_id, annee_debut, annee_fin, mode,
                                            "Aucune donnée pour ce management.")

    species_name = df["nom_espece"].iloc[0]
    yr_min, yr_max = int(df["annee"].min()), int(df["annee"].max())
    period_suffix = f" ({yr_min}–{yr_max})" if (annee_debut or annee_fin) else ""

    # ─── Construction du pivot selon le mode ───
    if mode == "gem":
        # Environnement = Site × Année × Management
        df["env_full"] = (df["nom_site"].astype(str) + "_"
                          + df["annee"].astype(str) + "_"
                          + df["mgmt_label"].astype(str))
        env_col = "env_full"
        mode_label = "G × E × M"
    else:
        # Environnement = Site × Année (moyenne sur les managements)
        df["env_full"] = df["nom_site"].astype(str) + "_" + df["annee"].astype(str)
        env_col = "env_full"
        mode_label = "G × E"
        if management_id is not None:
            mode_label = f"G × E (management filtré)"

    label = f"{species_name} — {mode_label}{period_suffix}"

    piv = _build_pivot(df, "nom_variete", env_col, "rendement")

    figures: Dict[str, Any] = {}
    tables: Dict[str, Any]  = {}
    warnings: List[str] = []

    if piv.empty:
        warnings.append("Pivot G×E insuffisant (< 2 génotypes × 2 environnements).")
        figures["ammi_biplot"]      = _empty_fig(f"Biplot AMMI — {label}", "Pivot insuffisant")
        figures["finlay_wilkinson"] = _empty_fig(f"Finlay–Wilkinson β — {label}", "Pivot insuffisant")
        figures["wricke"]           = _empty_fig(f"Wricke Wi% — {label}", "Pivot insuffisant")
        tables["finlay_wilkinson"] = []
        tables["wricke"] = []
    else:
        g_codes, e_codes, g_scores, e_scores, var_exp = _ammi_compute(piv)
        figures["ammi_biplot"] = _fig_ammi_biplot(g_codes, e_codes, g_scores, e_scores, var_exp, label)
        fw = _finlay_wilkinson(piv)
        figures["finlay_wilkinson"] = _fig_finlay_wilkinson(fw, label)
        tables["finlay_wilkinson"]  = fw.to_dict(orient="records")
        wr = _wricke(piv)
        figures["wricke"] = _fig_wricke(wr, label)
        tables["wricke"]  = wr.to_dict(orient="records")

    n_total = int(df["n_obs_brut"].sum())
    payload = {
        "scope": {
            "espece_id":     espece_id,
            "espece_nom":    species_name,
            "annee_debut":   annee_debut,
            "annee_fin":     annee_fin,
            "mode":          mode,
            "management_id": management_id,
            "label":         label,
        },
        "summary": {
            "n_obs_brut":     n_total,
            "n_cells":        int(len(df)),
            "n_genotypes":    int(piv.shape[0]) if not piv.empty else int(df["nom_variete"].nunique()),
            "n_environments": int(piv.shape[1]) if not piv.empty else int(df[env_col].nunique()),
            "n_managements":  int(df["mgmt_label"].nunique()),
            "n_years":        int(df["annee"].nunique()),
            "annee_min":      yr_min,
            "annee_max":      yr_max,
            "rdt_moyen":      float(df["rendement"].dropna().mean()) if df["rendement"].notna().any() else None,
            "mode_label":     mode_label,
        },
        "figures": figures,
        "tables":  tables,
        "warnings": warnings,
        "_from_cache": False,
    }
    _cache_set(key, payload)
    return payload


def _empty_stability_payload(esp, yd, yf, mode, msg):
    return {
        "scope": {"espece_id": esp, "espece_nom": None, "annee_debut": yd,
                  "annee_fin": yf, "mode": mode, "label": "—"},
        "summary": {"n_obs_brut": 0, "n_cells": 0, "n_genotypes": 0,
                    "n_environments": 0, "n_managements": 0, "n_years": 0,
                    "rdt_moyen": None, "mode_label": "G × E"},
        "figures": {
            "ammi_biplot":      _empty_fig("Biplot AMMI", msg),
            "finlay_wilkinson": _empty_fig("Finlay–Wilkinson β", msg),
            "wricke":           _empty_fig("Wricke Wi%", msg),
        },
        "tables": {"finlay_wilkinson": [], "wricke": []},
        "warnings": [msg],
    }


# ════════════════════ LISTINGS PARTAGÉS ════════════════════

def list_categories_with_counts(db: Session) -> List[Dict[str, Any]]:
    """Catégories disponibles — directement depuis gxe_cells (zéro jointure)."""
    rows = (
        db.query(
            GxECell.id_categorie, GxECell.nom_categorie,
            func.count(GxECell.id).label("n_obs"),
            func.count(func.distinct(GxECell.id_genotype)).label("n_genotypes"),
            func.count(func.distinct(GxECell.id_espece)).label("n_especes"),
        )
        .group_by(GxECell.id_categorie, GxECell.nom_categorie)
        .order_by(GxECell.nom_categorie)
        .all()
    )
    return [{
        "id_categorie": r.id_categorie, "nom": r.nom_categorie,
        "n_obs": int(r.n_obs), "n_genotypes": int(r.n_genotypes),
        "n_especes": int(r.n_especes),
    } for r in rows]


def list_especes_with_counts(db: Session,
                             categorie_id: Optional[int] = None) -> List[Dict[str, Any]]:
    """Espèces disponibles. Récupère nom_scientifique via 1 jointure légère."""
    q = (
        db.query(
            GxECell.id_espece, GxECell.nom_espece,
            GxECell.id_categorie, GxECell.nom_categorie.label("categorie_nom"),
            func.count(GxECell.id).label("n_obs"),
            func.count(func.distinct(GxECell.id_genotype)).label("n_genotypes"),
            Espece.nom_scientifique,
        )
        .outerjoin(Espece, Espece.id_espece == GxECell.id_espece)
        .group_by(GxECell.id_espece, GxECell.nom_espece,
                  GxECell.id_categorie, GxECell.nom_categorie,
                  Espece.nom_scientifique)
    )
    if categorie_id is not None:
        q = q.filter(GxECell.id_categorie == categorie_id)
    rows = q.order_by(GxECell.nom_espece).all()
    return [{
        "id_espece": r.id_espece, "nom_commun": r.nom_espece,
        "nom_scientifique": r.nom_scientifique,
        "id_categorie": r.id_categorie, "categorie_nom": r.categorie_nom,
        "n_obs": int(r.n_obs), "n_genotypes": int(r.n_genotypes),
    } for r in rows]


def list_years_available(db: Session,
                         categorie_id: Optional[int] = None,
                         espece_id: Optional[int] = None) -> Dict[str, Any]:
    """Années disponibles — directement depuis gxe_cells."""
    q = db.query(func.distinct(GxECell.annee).label("annee"))
    if categorie_id is not None: q = q.filter(GxECell.id_categorie == categorie_id)
    if espece_id is not None:    q = q.filter(GxECell.id_espece == espece_id)
    q = q.filter(GxECell.annee.isnot(None))
    years = sorted([int(r.annee) for r in q.all() if r.annee is not None])
    return {"years": years, "min": years[0] if years else None,
            "max": years[-1] if years else None, "count": len(years)}


def list_managements_for_espece(db: Session, espece_id: int) -> List[Dict[str, Any]]:
    """Liste les managements présents pour 1 espèce — depuis gxe_cells."""
    rows = (
        db.query(
            GxECell.id_management,
            GxECell.mgmt_label,
            func.count(GxECell.id).label("n_obs"),
        )
        .filter(GxECell.id_espece == espece_id)
        .filter(GxECell.id_management.isnot(None))
        .group_by(GxECell.id_management, GxECell.mgmt_label)
        .order_by(func.count(GxECell.id).desc())
        .all()
    )
    return [{
        "id_management": r.id_management,
        "label": r.mgmt_label or f"M{r.id_management}",
        "niveau_intrant":  r.mgmt_label,
        "systeme_culture": None,
        "n_obs": int(r.n_obs),
    } for r in rows]
