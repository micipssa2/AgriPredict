"""
Service Dataset : sauvegarde fichier, chargement, auto-détection schéma.

Stockage disque : backend/data/research/{owner_id}/{uuid}.csv
"""
import re
import uuid
import math
from pathlib import Path
from typing import List, Dict, Any, Optional

import pandas as pd
import numpy as np
from fastapi import UploadFile, HTTPException


# Répertoire racine de stockage des datasets
RESEARCH_DATA_DIR = Path(__file__).resolve().parent.parent.parent / "data" / "research"


# ─────────── Patterns d'auto-détection des rôles de colonnes ───────────
GENO_PATTERNS = [r"genot", r"variet", r"cultivar", r"line"]
ENV_PATTERNS  = [r"\benv\b", r"site", r"location", r"trial"]
YEAR_PATTERNS = [r"year", r"ann[ée]e", r"campagne"]
REP_PATTERNS  = [r"rep", r"block", r"r[eé]p[eé]tition"]
MGMT_PATTERNS = [r"mgmt", r"management", r"traitement", r"treatment", r"irrigation"]

# Caractères mesurés par défaut (rendement / qualité)
TRAIT_PATTERNS = [r"rendement", r"yield", r"prot[ée]ine", r"protein",
                  r"quality", r"qualit[eé]", r"oil", r"huile"]


def _matches(col: str, patterns: List[str]) -> bool:
    cl = col.lower()
    return any(re.search(p, cl) for p in patterns)


def save_uploaded_csv(upload: UploadFile, owner_id: int) -> Dict[str, Any]:
    """
    Sauvegarde le CSV uploadé sur disque ET retourne aussi les bytes bruts
    pour stockage BDD (file_content). Retour : {path, original_filename, content}.
    """
    if not upload.filename:
        raise HTTPException(400, "Fichier sans nom")
    fname = upload.filename.lower()
    if not fname.endswith(".csv"):
        raise HTTPException(400, "Seuls les fichiers .csv sont acceptés")

    owner_dir = RESEARCH_DATA_DIR / str(owner_id)
    owner_dir.mkdir(parents=True, exist_ok=True)

    uid = uuid.uuid4().hex
    dest = owner_dir / f"{uid}.csv"

    content = upload.file.read()
    if len(content) > 50 * 1024 * 1024:
        raise HTTPException(400, "Fichier trop volumineux (max 50 Mo)")

    dest.write_bytes(content)
    return {
        "path": str(dest),
        "original_filename": upload.filename,
        "content": content,   # NEW : bytes pour stockage BLOB
    }


def load_dataset_df_from_bytes(content: bytes) -> pd.DataFrame:
    """
    Charge un DataFrame directement depuis les bytes BDD (sans toucher le disque).
    Sépareur auto-détecté.
    """
    from io import BytesIO
    try:
        df = pd.read_csv(BytesIO(content))
        if df.shape[1] == 1:
            df = pd.read_csv(BytesIO(content), sep=";")
    except Exception as e:
        raise HTTPException(400, f"CSV illisible : {e}")
    return df


def load_dataset_df_any(file_path: Optional[str], file_content: Optional[bytes]) -> pd.DataFrame:
    """
    Charge un dataset depuis BDD en priorité, fallback disque.
    Utilisé partout où on a besoin du DataFrame d'un Dataset.
    """
    if file_content is not None and len(file_content) > 0:
        return load_dataset_df_from_bytes(file_content)
    if file_path:
        return load_dataset_df(file_path)
    raise HTTPException(404, "Fichier dataset introuvable (ni BDD ni disque)")


def load_dataset_df(file_path: str) -> pd.DataFrame:
    """Charge le CSV en DataFrame. Sépareur auto-détecté."""
    p = Path(file_path)
    if not p.exists():
        raise HTTPException(404, f"Fichier introuvable : {file_path}")
    # essaye virgule puis ;
    try:
        df = pd.read_csv(p)
        if df.shape[1] == 1:
            df = pd.read_csv(p, sep=";")
    except Exception as e:
        raise HTTPException(400, f"CSV illisible : {e}")
    return df


def auto_detect_schema(df: pd.DataFrame) -> Dict[str, Any]:
    """Devine le rôle des colonnes (genotype/env/year/rep/management/traits)."""
    cols = list(df.columns)

    def first_match(patterns):
        for c in cols:
            if _matches(c, patterns):
                return c
        return None

    genotype_col = first_match(GENO_PATTERNS)
    env_col      = first_match(ENV_PATTERNS)
    year_col     = first_match(YEAR_PATTERNS)
    rep_col      = first_match(REP_PATTERNS)
    mgmt_col     = first_match(MGMT_PATTERNS)

    used = {genotype_col, env_col, year_col, rep_col, mgmt_col}
    # Caractères numériques qui ressemblent à des traits
    trait_cols = []
    for c in cols:
        if c in used:
            continue
        if not pd.api.types.is_numeric_dtype(df[c]):
            continue
        if _matches(c, TRAIT_PATTERNS):
            trait_cols.append(c)

    # Fallback : si rien détecté, prendre toutes les colonnes numériques restantes
    if not trait_cols:
        for c in cols:
            if c in used:
                continue
            if pd.api.types.is_numeric_dtype(df[c]):
                trait_cols.append(c)

    return {
        "genotype_col": genotype_col,
        "env_col": env_col,
        "year_col": year_col,
        "rep_col": rep_col,
        "management_col": mgmt_col,
        "trait_cols": trait_cols,
    }


def _safe_float(x):
    try:
        f = float(x)
        if math.isnan(f) or math.isinf(f):
            return None
        return f
    except Exception:
        return None


def compute_columns_meta(df: pd.DataFrame) -> List[Dict[str, Any]]:
    """Métadonnées par colonne (utilisées par l'UI)."""
    metas = []
    for col in df.columns:
        s = df[col]
        meta = {
            "name": col,
            "dtype": str(s.dtype),
            "n_nulls": int(s.isna().sum()),
            "n_unique": int(s.nunique(dropna=True)),
            "min": None,
            "max": None,
            "sample_values": [],
        }
        if pd.api.types.is_numeric_dtype(s):
            meta["min"] = _safe_float(s.min())
            meta["max"] = _safe_float(s.max())
        meta["sample_values"] = [
            None if pd.isna(v) else (_safe_float(v) if pd.api.types.is_numeric_dtype(s) else str(v))
            for v in s.head(5).tolist()
        ]
        metas.append(meta)
    return metas


def summarize_dataset(df: pd.DataFrame, schema: Dict[str, Any]) -> Dict[str, int]:
    """Compteurs n_genotypes/n_environments/n_years pour le résumé."""
    g_col = schema.get("genotype_col")
    e_col = schema.get("env_col")
    y_col = schema.get("year_col")
    return {
        "n_rows": int(len(df)),
        "n_genotypes":    int(df[g_col].nunique()) if g_col and g_col in df.columns else 0,
        "n_environments": int(df[e_col].nunique()) if e_col and e_col in df.columns else 0,
        "n_years":        int(df[y_col].nunique()) if y_col and y_col in df.columns else 0,
    }


def preview_rows(df: pd.DataFrame, n: int = 50) -> List[Dict[str, Any]]:
    """50 premières lignes converties JSON-safe."""
    out = []
    for _, row in df.head(n).iterrows():
        rec = {}
        for k, v in row.items():
            if pd.isna(v):
                rec[k] = None
            elif isinstance(v, (np.integer,)):
                rec[k] = int(v)
            elif isinstance(v, (np.floating,)):
                rec[k] = _safe_float(v)
            else:
                rec[k] = str(v)
        out.append(rec)
    return out
