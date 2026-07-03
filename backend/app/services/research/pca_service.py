"""
PCA — Analyse en Composantes Principales.

Deux usages possibles :
  - scope="genotype"    : profils multi-traits par génotype (rendement, qualité, etc.)
  - scope="environment" : profils multi-traits ou multi-climat par environnement

Les variables sont standardisées (z-score) avant SVD.
"""
from typing import Dict, Any, List
import numpy as np
import pandas as pd
from sklearn.decomposition import PCA
from sklearn.preprocessing import StandardScaler


def _build_pca_biplot(scores, loadings, group_codes, trait_names,
                     var_explained, axis_x=0, axis_y=1) -> Dict[str, Any]:
    """Biplot PCA : points = individus, flèches = traits."""
    # Échelle pour bien voir les flèches
    s_range = max(np.ptp(scores[:, axis_x]), np.ptp(scores[:, axis_y]))
    l_range = max(np.ptp(loadings[axis_x, :]), np.ptp(loadings[axis_y, :]))
    scale = (s_range / l_range) * 0.7 if l_range > 0 else 1.0

    arrows = []
    for i, trait in enumerate(trait_names):
        arrows.append({
            "type": "scatter",
            "mode": "lines+text",
            "x": [0, float(loadings[axis_x, i] * scale)],
            "y": [0, float(loadings[axis_y, i] * scale)],
            "text": ["", trait],
            "textposition": "top right",
            "line": {"color": "#C62828", "width": 1.5},
            "showlegend": False,
            "hoverinfo": "text",
            "hovertext": [None, f"{trait}<br>load_x={loadings[axis_x,i]:.3f}<br>load_y={loadings[axis_y,i]:.3f}"],
        })

    figure = {
        "data": arrows + [
            {
                "type": "scatter",
                "mode": "markers+text",
                "name": "Individus",
                "x": [float(v) for v in scores[:, axis_x]],
                "y": [float(v) for v in scores[:, axis_y]],
                "text": list(group_codes),
                "textposition": "top center",
                "marker": {"size": 11, "color": "#2E7D32"},
            },
        ],
        "layout": {
            "title": "PCA Biplot",
            "xaxis": {
                "title": f"PC{axis_x+1} ({var_explained[axis_x]*100:.1f}%)",
                "zeroline": True, "zerolinewidth": 1, "zerolinecolor": "#999",
            },
            "yaxis": {
                "title": f"PC{axis_y+1} ({var_explained[axis_y]*100:.1f}%)",
                "zeroline": True, "zerolinewidth": 1, "zerolinecolor": "#999",
                "scaleanchor": "x", "scaleratio": 1,
            },
            "showlegend": False,
            "template": "plotly_white",
        },
    }
    return figure


def run_pca(df: pd.DataFrame, group_col: str, trait_cols: List[str],
            n_components: int = 2) -> Dict[str, Any]:
    """PCA sur moyennes par group_col."""
    if len(trait_cols) < 2:
        raise ValueError("Il faut au moins 2 traits numériques pour une PCA")

    sub = df[[group_col] + trait_cols].dropna()
    agg = sub.groupby(group_col)[trait_cols].mean()

    if agg.shape[0] < 3:
        raise ValueError("Il faut au moins 3 individus pour une PCA significative")

    group_codes = list(agg.index.astype(str))
    X = StandardScaler().fit_transform(agg.values)

    k = min(n_components, X.shape[1], X.shape[0] - 1)
    pca = PCA(n_components=k)
    scores = pca.fit_transform(X)            # (n_indiv, k)
    loadings = pca.components_               # (k, n_traits)
    var_explained = [float(v) for v in pca.explained_variance_ratio_]
    cumulative = list(np.cumsum(var_explained))

    biplot = _build_pca_biplot(
        scores, loadings, group_codes, trait_cols,
        var_explained, axis_x=0, axis_y=min(1, k - 1),
    )

    # Scree plot (variance par composante)
    scree = {
        "data": [{
            "type": "bar",
            "x": [f"PC{i+1}" for i in range(k)],
            "y": [v * 100 for v in var_explained],
            "marker": {"color": "#2E7D32"},
        }],
        "layout": {
            "title": "Variance expliquée par composante",
            "yaxis": {"title": "% de variance"},
            "template": "plotly_white",
        },
    }

    return {
        "method": "PCA",
        "group_col": group_col,
        "traits": list(trait_cols),
        "n_individuals": len(group_codes),
        "components": [f"PC{i+1}" for i in range(k)],
        "variance_explained": var_explained,
        "cumulative": [float(c) for c in cumulative],
        "scores": [
            {"code": group_codes[i],
             **{f"pc{j+1}": float(scores[i, j]) for j in range(k)}}
            for i in range(len(group_codes))
        ],
        "loadings": [
            {"trait": trait_cols[j],
             **{f"pc{i+1}": float(loadings[i, j]) for i in range(k)}}
            for j in range(len(trait_cols))
        ],
        "biplot": biplot,
        "scree": scree,
    }
