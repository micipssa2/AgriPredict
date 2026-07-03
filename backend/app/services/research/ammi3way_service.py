"""
AMMI 3-way — décomposition G × E × M (Genotype × Environment × Management).

Modèle théorique :
  Y_ijk = μ + g_i + e_j + m_k
          + (ge)_ij + (gm)_ik + (em)_jk + (gem)_ijk
          + ε_ijk

Étapes implémentées :
  1. ANOVA 3-way complète (statsmodels) → SS, df, MS, F, p pour CHAQUE terme.
  2. "Unfolding" du tenseur G×E×M en matrice G × (E×M) — astuce classique
     qui transforme un problème 3D en 2D pour appliquer la SVD.
  3. AMMI principal sur cette matrice dépliée → biplot G × (E×M).
  4. SVD séparée sur la marge G×M → biplot G × Management.
  5. Calcul ASV adapté + classement de stabilité.

Cette approche reste interprétable dans un mémoire d'agro (toutes les
matrices d'origine restent visibles) tout en respectant la décomposition
ANOVA rigoureuse à 3 facteurs.
"""
from typing import Dict, Any
import numpy as np
import pandas as pd
from statsmodels.formula.api import ols
from statsmodels.stats.anova import anova_lm


# ───────────────────────────────────────────────────────────
#   Helpers
# ───────────────────────────────────────────────────────────

def _format_anova(tbl: pd.DataFrame) -> Dict[str, list]:
    """Convertit le tableau anova_lm en structure JSON-safe."""
    return {
        "sources": list(tbl.index),
        "ss":      [float(x) for x in tbl["sum_sq"].tolist()],
        "df":      [int(x)   for x in tbl["df"].tolist()],
        "ms":      [float(x) for x in (tbl["sum_sq"] / tbl["df"]).tolist()],
        "f":       [None if pd.isna(x) else float(x) for x in tbl["F"].tolist()],
        "p":       [None if pd.isna(x) else float(x) for x in tbl["PR(>F)"].tolist()],
    }


def _svd_biplot(matrix: np.ndarray, n_components: int = 2):
    """SVD centrée → scores ligne + scores colonne + variance expliquée."""
    centered = matrix - matrix.mean(axis=0, keepdims=True) \
                       - matrix.mean(axis=1, keepdims=True) + matrix.mean()
    U, S, Vt = np.linalg.svd(centered, full_matrices=False)
    sqrt_s = np.sqrt(S)
    row_scores = U * sqrt_s
    col_scores = Vt.T * sqrt_s
    k = min(n_components, len(S))
    total = float(np.sum(S ** 2))
    var = [float((s ** 2) / total) for s in S[:k]] if total > 0 else [0.0] * k
    return row_scores[:, :k], col_scores[:, :k], var, centered


def _scatter_trace(x, y, labels, name, color, symbol="circle", size=12,
                   text_pos="top center"):
    return {
        "type": "scatter",
        "mode": "markers+text",
        "name": name,
        "x": [float(v) for v in x],
        "y": [float(v) for v in y],
        "text": list(labels),
        "textposition": text_pos,
        "marker": {"size": size, "color": color, "symbol": symbol},
    }


# ───────────────────────────────────────────────────────────
#   Main : run_ammi_3way
# ───────────────────────────────────────────────────────────

def run_ammi_3way(df: pd.DataFrame,
                  geno_col: str, env_col: str, mgmt_col: str, trait_col: str,
                  n_components: int = 2) -> Dict[str, Any]:
    """
    Renvoie un result_payload complet pour une analyse AMMI 3-way.

    Le payload contient les MÊMES clés qu'une AMMI 2-way (biplot, anova,
    stability_ranking, scores, heatmap, ipc) PLUS des clés spécifiques
    au 3-way (gm_biplot, em_table, three_way_variance).
    """
    sub = df[[geno_col, env_col, mgmt_col, trait_col]].dropna().copy()
    if sub.empty:
        raise ValueError("Aucune donnée exploitable après suppression des NaN.")

    # Renomme pour faciliter les formules statsmodels
    sub.columns = ["G", "E", "M", "Y"]
    sub["G"] = sub["G"].astype("category")
    sub["E"] = sub["E"].astype("category")
    sub["M"] = sub["M"].astype("category")

    if sub["G"].nunique() < 2 or sub["E"].nunique() < 2 or sub["M"].nunique() < 2:
        raise ValueError(
            "Il faut au moins 2 niveaux pour chaque facteur (G, E, M)."
        )

    # ───────────────────────────────────────────────────────
    # 1. ANOVA 3-way avec toutes les interactions
    # ───────────────────────────────────────────────────────
    try:
        model = ols("Y ~ C(G) * C(E) * C(M)", data=sub).fit()
        anova_3way = anova_lm(model, typ=2)
    except Exception as e:
        raise ValueError(f"ANOVA 3-way impossible : {e}")

    # ───────────────────────────────────────────────────────
    # 2. Unfolding : matrice G × (E×M)
    # ───────────────────────────────────────────────────────
    sub["EM"] = sub["E"].astype(str) + " / " + sub["M"].astype(str)
    pivot_unf = sub.groupby(["G", "EM"])["Y"].mean().unstack().dropna()
    if pivot_unf.shape[0] < 2 or pivot_unf.shape[1] < 2:
        raise ValueError(
            "Pas assez de combinaisons G × (E×M) communes après suppression des NaN."
        )

    g_codes  = list(pivot_unf.index.astype(str))
    em_codes = list(pivot_unf.columns.astype(str))

    # ───────────────────────────────────────────────────────
    # 3. SVD sur la matrice dépliée (cœur de l'AMMI 3-way)
    # ───────────────────────────────────────────────────────
    g_scores, em_scores, var_explained, interaction = _svd_biplot(
        pivot_unf.values, n_components=n_components
    )
    k = len(var_explained)
    cumulative = list(np.cumsum(var_explained))

    # ───────────────────────────────────────────────────────
    # 4. ASV (AMMI Stability Value) — version 3-way
    # ───────────────────────────────────────────────────────
    if k >= 2 and var_explained[1] > 0:
        ratio = var_explained[0] / var_explained[1]
        asv = np.sqrt((ratio * g_scores[:, 0]) ** 2 + g_scores[:, 1] ** 2)
    else:
        asv = np.abs(g_scores[:, 0])

    g_mean_yield = pivot_unf.mean(axis=1).values
    stability_ranking = sorted([
        {
            "genotype": g_codes[i],
            "rendement_moyen": float(g_mean_yield[i]),
            "ipc1": float(g_scores[i, 0]),
            "ipc2": float(g_scores[i, 1]) if k >= 2 else None,
            "asv":  float(asv[i]),
        }
        for i in range(len(g_codes))
    ], key=lambda r: r["asv"])
    for rang, r in enumerate(stability_ranking, start=1):
        r["rang_stabilite"] = rang

    # ───────────────────────────────────────────────────────
    # 5. Biplot principal : G × (E×M)
    # ───────────────────────────────────────────────────────
    biplot = {
        "data": [
            _scatter_trace(
                g_scores[:, 0],
                g_scores[:, 1] if k >= 2 else [0] * len(g_codes),
                g_codes, "Génotypes", "#2E7D32", "circle", 13, "top center",
            ),
            _scatter_trace(
                em_scores[:, 0],
                em_scores[:, 1] if k >= 2 else [0] * len(em_codes),
                em_codes, "Env × Management", "#C62828", "diamond", 13, "bottom center",
            ),
        ],
        "layout": {
            "title": "AMMI 3-way — Biplot G × (E×M)",
            "xaxis": {
                "title": f"IPC1 ({var_explained[0] * 100:.1f}%)",
                "zeroline": True, "zerolinewidth": 1, "zerolinecolor": "#999",
            },
            "yaxis": {
                "title": (f"IPC2 ({var_explained[1] * 100:.1f}%)"
                         if k >= 2 else "—"),
                "zeroline": True, "zerolinewidth": 1, "zerolinecolor": "#999",
            },
            "hovermode": "closest",
            "template": "plotly_white",
            "showlegend": True,
        },
    }

    # Heatmap de la matrice d'interaction dépliée
    heatmap = {
        "data": [{
            "type": "heatmap",
            "z": interaction.tolist(),
            "x": em_codes,
            "y": g_codes,
            "colorscale": "RdBu",
            "zmid": 0,
            "colorbar": {"title": "Résidu G × (E×M)"},
        }],
        "layout": {
            "title": "Heatmap d'interaction G × (E×M)",
            "xaxis": {"title": "Environnement × Management"},
            "yaxis": {"title": "Génotypes"},
            "template": "plotly_white",
        },
    }

    # ───────────────────────────────────────────────────────
    # 6. Biplot G × M (interaction génotype × Management)
    # ───────────────────────────────────────────────────────
    gm_matrix = sub.groupby(["G", "M"])["Y"].mean().unstack().dropna()
    gm_biplot = None
    gm_var_explained = None
    if gm_matrix.shape[0] >= 2 and gm_matrix.shape[1] >= 2:
        g2, m2, gm_var, _ = _svd_biplot(gm_matrix.values, n_components=2)
        k2 = len(gm_var)
        gm_var_explained = gm_var
        gm_biplot = {
            "data": [
                _scatter_trace(
                    g2[:, 0],
                    g2[:, 1] if k2 >= 2 else [0] * len(gm_matrix.index),
                    list(gm_matrix.index.astype(str)),
                    "Génotypes", "#2E7D32", "circle", 13,
                ),
                _scatter_trace(
                    m2[:, 0],
                    m2[:, 1] if k2 >= 2 else [0] * len(gm_matrix.columns),
                    list(gm_matrix.columns.astype(str)),
                    "Managements", "#1976D2", "square", 16, "bottom center",
                ),
            ],
            "layout": {
                "title": "Biplot G × M — interaction Génotype × Management",
                "xaxis": {"title": f"PC1 ({gm_var[0] * 100:.1f}%)", "zeroline": True},
                "yaxis": {"title": (f"PC2 ({gm_var[1] * 100:.1f}%)" if k2 >= 2 else "—"),
                         "zeroline": True},
                "template": "plotly_white",
            },
        }

    # ───────────────────────────────────────────────────────
    # 7. Tableau récap des moyennes G × M (utile pour mémoire)
    # ───────────────────────────────────────────────────────
    gm_table = []
    for g in gm_matrix.index:
        row = {"genotype": str(g)}
        for m in gm_matrix.columns:
            row[str(m)] = float(gm_matrix.loc[g, m])
        gm_table.append(row)

    # Moyennes E × M
    em_marginal = sub.groupby(["E", "M"])["Y"].mean().unstack()
    em_table = []
    for e in em_marginal.index:
        row = {"environment": str(e)}
        for m in em_marginal.columns:
            row[str(m)] = float(em_marginal.loc[e, m]) if not pd.isna(em_marginal.loc[e, m]) else None
        em_table.append(row)

    # ───────────────────────────────────────────────────────
    # 8. Décomposition des sources de variation (camembert)
    # ───────────────────────────────────────────────────────
    ss_total = anova_3way["sum_sq"].sum()
    var_decomp = []
    for source in anova_3way.index:
        ss = float(anova_3way.loc[source, "sum_sq"])
        var_decomp.append({
            "source": source,
            "ss": ss,
            "pct": (ss / ss_total * 100) if ss_total > 0 else 0,
        })
    var_decomp.sort(key=lambda r: -r["pct"])

    variance_pie = {
        "data": [{
            "type": "pie",
            "labels": [r["source"] for r in var_decomp],
            "values": [r["pct"] for r in var_decomp],
            "textinfo": "label+percent",
            "hole": 0.35,
        }],
        "layout": {
            "title": "Sources de variation (% SS total)",
            "template": "plotly_white",
        },
    }

    # ───────────────────────────────────────────────────────
    # 9. Payload final
    # ───────────────────────────────────────────────────────
    return {
        "method": "AMMI3W",
        "trait": trait_col,
        "n_genotypes": len(g_codes),
        "n_environments": int(sub["E"].nunique()),
        "n_managements":  int(sub["M"].nunique()),
        "n_em_combinations": len(em_codes),

        # Tables ANOVA + variance
        "anova": _format_anova(anova_3way),
        "variance_decomposition": var_decomp,
        "variance_pie": variance_pie,

        # IPC + variance expliquée (SVD)
        "ipc": {
            "components": [f"IPC{i+1}" for i in range(k)],
            "variance_explained": var_explained,
            "cumulative": [float(c) for c in cumulative],
        },

        # Visualisations
        "biplot": biplot,
        "heatmap": heatmap,
        "gm_biplot": gm_biplot,
        "gm_variance_explained": gm_var_explained,

        # Tableaux récap
        "gm_table": gm_table,
        "em_table": em_table,

        # Stability (compatible avec composant existant)
        "stability_ranking": stability_ranking,

        # Scores (compatible avec ComparisonIn)
        "scores": {
            "genotypes": [
                {"code": g_codes[i],
                 **{f"ipc{j+1}": float(g_scores[i, j]) for j in range(k)}}
                for i in range(len(g_codes))
            ],
            "environments": [   # ici "environnements" = E×M combinés
                {"code": em_codes[i],
                 **{f"ipc{j+1}": float(em_scores[i, j]) for j in range(k)}}
                for i in range(len(em_codes))
            ],
        },
    }
