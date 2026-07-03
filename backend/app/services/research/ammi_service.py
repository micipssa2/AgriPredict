"""
AMMI — Additive Main effects and Multiplicative Interaction.

Étapes :
  1. Moyennes G×E (pivot).
  2. ANOVA additif : trait ~ Genotype + Environment.
  3. Matrice d'interaction = pivot − (effet G + effet E − grande moyenne).
  4. SVD de cette matrice → IPC1, IPC2, …
  5. Scores G et E projetés sur les axes IPC.
  6. Calcul ASV (AMMI Stability Value).
  7. Construction figure Plotly + tables prêtes pour le frontend.
"""
from typing import Dict, Any, List
import numpy as np
import pandas as pd
from statsmodels.formula.api import ols
from statsmodels.stats.anova import anova_lm


def _format_anova(df: pd.DataFrame) -> Dict[str, List]:
    """Convertit le tableau anova_lm en structure JSON-safe."""
    sources = list(df.index)
    return {
        "sources": sources,
        "ss":      [float(x) for x in df["sum_sq"].tolist()],
        "df":      [int(x) for x in df["df"].tolist()],
        "ms":      [float(x) for x in (df["sum_sq"] / df["df"]).tolist()],
        "f":       [None if pd.isna(x) else float(x) for x in df["F"].tolist()],
        "p":       [None if pd.isna(x) else float(x) for x in df["PR(>F)"].tolist()],
    }


def _ammi_anova(df_long: pd.DataFrame, geno: str, env: str, trait: str) -> Dict[str, List]:
    """ANOVA à 2 facteurs (additif) avec statsmodels."""
    sub = df_long[[geno, env, trait]].dropna().copy()
    sub.columns = ["G", "E", "Y"]
    sub["G"] = sub["G"].astype("category")
    sub["E"] = sub["E"].astype("category")

    model = ols("Y ~ C(G) + C(E)", data=sub).fit()
    tbl = anova_lm(model, typ=2)
    return _format_anova(tbl)


def _interaction_matrix(pivot: pd.DataFrame) -> np.ndarray:
    """Matrice d'interaction (résidus du modèle additif)."""
    grand   = pivot.values.mean()
    g_mean  = pivot.mean(axis=1).values.reshape(-1, 1)
    e_mean  = pivot.mean(axis=0).values.reshape(1, -1)
    return pivot.values - g_mean - e_mean + grand


def _build_biplot_figure(g_scores, e_scores, g_codes, e_codes,
                        var_explained, axis_x=0, axis_y=1) -> Dict[str, Any]:
    """Construit un dict Plotly figure (scatter G + scatter E)."""
    return {
        "data": [
            {
                "type": "scatter",
                "mode": "markers+text",
                "name": "Génotypes",
                "x": [float(v) for v in g_scores[:, axis_x]],
                "y": [float(v) for v in g_scores[:, axis_y]],
                "text": list(g_codes),
                "textposition": "top center",
                "marker": {"size": 11, "color": "#2E7D32", "symbol": "circle"},
            },
            {
                "type": "scatter",
                "mode": "markers+text",
                "name": "Environnements",
                "x": [float(v) for v in e_scores[:, axis_x]],
                "y": [float(v) for v in e_scores[:, axis_y]],
                "text": list(e_codes),
                "textposition": "bottom center",
                "marker": {"size": 13, "color": "#C62828", "symbol": "diamond"},
            },
        ],
        "layout": {
            "title": f"AMMI{axis_y+1} Biplot",
            "xaxis": {
                "title": f"IPC{axis_x+1} ({var_explained[axis_x]*100:.1f}%)",
                "zeroline": True, "zerolinewidth": 1, "zerolinecolor": "#999",
            },
            "yaxis": {
                "title": f"IPC{axis_y+1} ({var_explained[axis_y]*100:.1f}%)",
                "zeroline": True, "zerolinewidth": 1, "zerolinecolor": "#999",
            },
            "hovermode": "closest",
            "showlegend": True,
            "template": "plotly_white",
        },
    }


def run_ammi(df: pd.DataFrame, geno_col: str, env_col: str, trait_col: str,
             n_components: int = 2) -> Dict[str, Any]:
    """Exécute une analyse AMMI complète et renvoie le result_payload."""

    # 1. Préparation : moyennes G×E
    sub = df[[geno_col, env_col, trait_col]].dropna()
    if sub.empty:
        raise ValueError("Aucune donnée exploitable (NaN partout ?)")

    pivot = sub.groupby([geno_col, env_col])[trait_col].mean().unstack()
    if pivot.shape[0] < 2 or pivot.shape[1] < 2:
        raise ValueError("Il faut au moins 2 génotypes et 2 environnements")
    pivot = pivot.dropna()  # garde seulement les G présents dans tous les E
    if pivot.shape[0] < 2:
        raise ValueError("Pas assez de génotypes communs à tous les environnements")

    g_codes = list(pivot.index.astype(str))
    e_codes = list(pivot.columns.astype(str))

    # 2. ANOVA
    anova = _ammi_anova(df, geno_col, env_col, trait_col)

    # 3. Matrice d'interaction
    interaction = _interaction_matrix(pivot)

    # 4. SVD
    U, S, Vt = np.linalg.svd(interaction, full_matrices=False)

    # 5. Scores : g_scores = U * sqrt(S), e_scores = V * sqrt(S)
    sqrt_s = np.sqrt(S)
    g_scores = U * sqrt_s          # (n_geno, k)
    e_scores = Vt.T * sqrt_s       # (n_env,  k)

    # Limiter aux n_components demandés
    k = min(n_components, len(S))
    g_scores = g_scores[:, :k]
    e_scores = e_scores[:, :k]

    # Variance expliquée par chaque IPC
    total_var = float(np.sum(S ** 2))
    var_explained = [float((s ** 2) / total_var) for s in S[:k]] if total_var > 0 else [0.0] * k
    cumulative = list(np.cumsum(var_explained))

    # 6. ASV (AMMI Stability Value) — basée sur IPC1 et IPC2
    if k >= 2 and var_explained[1] > 0:
        ratio = var_explained[0] / var_explained[1]
        asv = np.sqrt((ratio * g_scores[:, 0]) ** 2 + g_scores[:, 1] ** 2)
    else:
        asv = np.abs(g_scores[:, 0])

    # Moyenne par génotype
    g_mean_yield = pivot.mean(axis=1).values

    # Classement stabilité (plus ASV est bas, plus c'est stable)
    # Classement stabilité : on trie par ASV croissant (plus bas = plus stable),
    # PUIS on numérote 1..N dans l'ordre trié.
    stability_ranking = sorted(
        [
            {
                "genotype": code,
                "rendement_moyen": float(g_mean_yield[i]),
                "ipc1": float(g_scores[i, 0]),
                "ipc2": float(g_scores[i, 1]) if k >= 2 else None,
                "asv": float(asv[i]),
            }
            for i, code in enumerate(g_codes)
        ],
        key=lambda r: r["asv"],
    )
    for rang, r in enumerate(stability_ranking, start=1):
        r["rang_stabilite"] = rang

    # 7. Biplot Plotly (axes IPC1 × IPC2 si possible)
    biplot = _build_biplot_figure(
        g_scores, e_scores, g_codes, e_codes,
        var_explained, axis_x=0, axis_y=min(1, k - 1),
    )

    # Heatmap d'interaction (G×E) — pratique pour visualiser le pattern brut
    heatmap = {
        "data": [{
            "type": "heatmap",
            "z": interaction.tolist(),
            "x": e_codes,
            "y": g_codes,
            "colorscale": "RdBu",
            "zmid": 0,
            "colorbar": {"title": "Interaction G×E"},
        }],
        "layout": {
            "title": "Heatmap d'interaction G×E (résidu additif)",
            "xaxis": {"title": "Environnements"},
            "yaxis": {"title": "Génotypes"},
            "template": "plotly_white",
        },
    }

    return {
        "method": "AMMI",
        "trait": trait_col,
        "n_genotypes": len(g_codes),
        "n_environments": len(e_codes),
        "anova": anova,
        "ipc": {
            "components": [f"IPC{i+1}" for i in range(k)],
            "variance_explained": var_explained,
            "cumulative": [float(c) for c in cumulative],
        },
        "scores": {
            "genotypes": [
                {"code": g_codes[i],
                 **{f"ipc{j+1}": float(g_scores[i, j]) for j in range(k)}}
                for i in range(len(g_codes))
            ],
            "environments": [
                {"code": e_codes[i],
                 **{f"ipc{j+1}": float(e_scores[i, j]) for j in range(k)}}
                for i in range(len(e_codes))
            ],
        },
        "stability_ranking": stability_ranking,
        "biplot": biplot,
        "heatmap": heatmap,
    }
