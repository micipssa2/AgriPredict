"""
Indices de stabilité génotypique (compléments à l'ASV de l'AMMI).

Inclus :
  - Variance environnementale (S²)
  - Shukla's stability variance (sigma²_i)
  - Wricke's ecovalence (W²)

Utilisé par routers/researcher/comparison.py pour ranker les génotypes
en croisant rendement moyen et stabilité.
"""
from typing import Dict, List, Any
import numpy as np
import pandas as pd


def compute_stability_indices(df: pd.DataFrame, geno_col: str, env_col: str,
                             trait_col: str) -> List[Dict[str, Any]]:
    """Calcule les indices de stabilité pour chaque génotype."""
    sub = df[[geno_col, env_col, trait_col]].dropna()
    pivot = sub.groupby([geno_col, env_col])[trait_col].mean().unstack().dropna()

    if pivot.shape[0] < 2 or pivot.shape[1] < 2:
        return []

    M = pivot.values
    n_g, n_e = M.shape
    grand = M.mean()
    g_mean = M.mean(axis=1)            # par génotype
    e_mean = M.mean(axis=0)            # par environnement

    # Variance environnementale par génotype (instabilité brute)
    s2_env = M.var(axis=1, ddof=1)

    # Ecovalence de Wricke : W²_i = somme_j (Y_ij - Y_i. - Y_.j + Y_..)²
    interaction = M - g_mean.reshape(-1, 1) - e_mean.reshape(1, -1) + grand
    wricke = (interaction ** 2).sum(axis=1)

    # Shukla : approximation = ecovalence ajustée
    # σ²_i = (n_g / ((n_g - 2)(n_e - 1))) * W²_i  − somme(W²)/((n_g-1)(n_g-2)(n_e-1))
    if n_g > 2 and n_e > 1:
        sum_w = wricke.sum()
        shukla = (n_g / ((n_g - 2) * (n_e - 1))) * wricke \
                 - sum_w / ((n_g - 1) * (n_g - 2) * (n_e - 1))
    else:
        shukla = wricke.copy()

    codes = list(pivot.index.astype(str))
    out = []
    for i, code in enumerate(codes):
        out.append({
            "genotype": code,
            "rendement_moyen": float(g_mean[i]),
            "variance_env": float(s2_env[i]),
            "wricke_ecovalence": float(wricke[i]),
            "shukla_variance": float(shukla[i]),
        })
    # tri par stabilité (Wricke croissant = plus stable)
    out.sort(key=lambda r: r["wricke_ecovalence"])
    for rank, r in enumerate(out, start=1):
        r["rang_stabilite"] = rank
    return out
