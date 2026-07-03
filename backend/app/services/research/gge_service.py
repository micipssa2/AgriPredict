"""
GGE Biplot — Genotype + Genotype × Environment interaction.

Différence clé avec AMMI :
  - AMMI : SVD du résidu d'interaction (après retrait des effets G ET E).
  - GGE  : SVD de la matrice centrée par environnement uniquement
           (on retire E, mais on garde G + G×E ensemble).

C'est pour ça que les biplots GGE sont préférés pour répondre à
"quel génotype gagne où" (Which-Won-Where).
"""
from typing import Dict, Any
import numpy as np
import pandas as pd


def _build_gge_biplot(g_scores, e_scores, g_codes, e_codes,
                     var_explained, axis_x=0, axis_y=1) -> Dict[str, Any]:
    """Biplot GGE : génotypes en points, environnements en vecteurs (lignes depuis 0)."""
    # Lignes pour les environnements (vecteurs depuis l'origine)
    env_lines = []
    for i, code in enumerate(e_codes):
        env_lines.append({
            "type": "scatter",
            "mode": "lines",
            "x": [0, float(e_scores[i, axis_x])],
            "y": [0, float(e_scores[i, axis_y])],
            "line": {"color": "#C62828", "width": 1.2},
            "showlegend": False,
            "hoverinfo": "skip",
        })

    figure = {
        "data": env_lines + [
            {
                "type": "scatter",
                "mode": "markers+text",
                "name": "Génotypes",
                "x": [float(v) for v in g_scores[:, axis_x]],
                "y": [float(v) for v in g_scores[:, axis_y]],
                "text": list(g_codes),
                "textposition": "top center",
                "marker": {"size": 11, "color": "#2E7D32"},
            },
            {
                "type": "scatter",
                "mode": "markers+text",
                "name": "Environnements",
                "x": [float(v) for v in e_scores[:, axis_x]],
                "y": [float(v) for v in e_scores[:, axis_y]],
                "text": list(e_codes),
                "textposition": "top right",
                "marker": {"size": 13, "color": "#C62828", "symbol": "diamond"},
            },
        ],
        "layout": {
            "title": "GGE Biplot",
            "xaxis": {
                "title": f"PC{axis_x+1} ({var_explained[axis_x]*100:.1f}%)",
                "zeroline": True, "zerolinewidth": 1, "zerolinecolor": "#999",
            },
            "yaxis": {
                "title": f"PC{axis_y+1} ({var_explained[axis_y]*100:.1f}%)",
                "zeroline": True, "zerolinewidth": 1, "zerolinecolor": "#999",
                "scaleanchor": "x", "scaleratio": 1,
            },
            "hovermode": "closest",
            "showlegend": True,
            "template": "plotly_white",
        },
    }
    return figure


def run_gge(df: pd.DataFrame, geno_col: str, env_col: str, trait_col: str,
            n_components: int = 2, centering: str = "env") -> Dict[str, Any]:
    """Analyse GGE biplot. centering: 'env' (classique) ou 'double' (= AMMI)."""
    sub = df[[geno_col, env_col, trait_col]].dropna()
    pivot = sub.groupby([geno_col, env_col])[trait_col].mean().unstack().dropna()

    if pivot.shape[0] < 2 or pivot.shape[1] < 2:
        raise ValueError("Il faut au moins 2 génotypes et 2 environnements")

    g_codes = list(pivot.index.astype(str))
    e_codes = list(pivot.columns.astype(str))

    M = pivot.values.astype(float)

    if centering == "env":
        # Centrage colonnes seulement (= moyenne par environnement)
        Mc = M - M.mean(axis=0, keepdims=True)
    else:
        # Double centrage = matrice d'interaction AMMI
        grand = M.mean()
        Mc = M - M.mean(axis=1, keepdims=True) - M.mean(axis=0, keepdims=True) + grand

    U, S, Vt = np.linalg.svd(Mc, full_matrices=False)

    sqrt_s = np.sqrt(S)
    g_scores = U * sqrt_s
    e_scores = Vt.T * sqrt_s

    k = min(n_components, len(S))
    g_scores = g_scores[:, :k]
    e_scores = e_scores[:, :k]

    total = float(np.sum(S ** 2))
    var_explained = [float((s ** 2) / total) for s in S[:k]] if total > 0 else [0.0] * k
    cumulative = list(np.cumsum(var_explained))

    # Mean-vs-Stability (PC1 = potentiel rendement, PC2 = stabilité)
    g_mean_yield = pivot.mean(axis=1).values
    mean_vs_stability = [
        {
            "genotype": g_codes[i],
            "rendement_moyen": float(g_mean_yield[i]),
            "pc1": float(g_scores[i, 0]),
            "pc2": float(g_scores[i, 1]) if k >= 2 else None,
        }
        for i in range(len(g_codes))
    ]

    biplot = _build_gge_biplot(
        g_scores, e_scores, g_codes, e_codes,
        var_explained, axis_x=0, axis_y=min(1, k - 1),
    )

    return {
        "method": "GGE",
        "trait": trait_col,
        "centering": centering,
        "n_genotypes": len(g_codes),
        "n_environments": len(e_codes),
        "pc": {
            "components": [f"PC{i+1}" for i in range(k)],
            "variance_explained": var_explained,
            "cumulative": [float(c) for c in cumulative],
        },
        "scores": {
            "genotypes": [
                {"code": g_codes[i],
                 **{f"pc{j+1}": float(g_scores[i, j]) for j in range(k)}}
                for i in range(len(g_codes))
            ],
            "environments": [
                {"code": e_codes[i],
                 **{f"pc{j+1}": float(e_scores[i, j]) for j in range(k)}}
                for i in range(len(e_codes))
            ],
        },
        "mean_vs_stability": mean_vs_stability,
        "biplot": biplot,
    }
