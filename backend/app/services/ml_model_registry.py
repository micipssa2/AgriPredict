"""
ml_model_registry.py — Registry des modèles ML par espèce / cible.

Architecture :
  10 espèces × 2 cibles (rendement_q_ha, Q_global) = 20 pipelines .joblib
  Chaque .joblib = Pipeline sklearn complet (preprocessor + estimator)

Lazy loading + cache LRU :
  - Au démarrage : charge UNIQUEMENT manifest.json (≈10 ko, instantané)
  - À la 1ère prédiction d'une (espèce, cible) : charge le .joblib (~50 MB)
  - Cache max 5 modèles en RAM (LRU), éviction auto au-delà

Feature engineering MANUEL avant predict (le pipeline ne le fait pas) :
  1. Drop cols_drop_always
  2. date_semis → mois_semis, jour_annee_semis, mois_sin/cos, jour_sin/cos
  3. Réordonner selon schema['colonnes_input_ordre']
"""

from __future__ import annotations
import json
import threading
import unicodedata
from collections import OrderedDict
from datetime import date, datetime
from pathlib import Path
from typing import Any, Optional

import joblib
import numpy as np
import pandas as pd


import os
DEBUG_PREDICT = bool(int(os.getenv("DEBUG_PREDICT", "0")))


# ════════════════════════════════════════════════════════════════════════════
# CONSTANTES
# ════════════════════════════════════════════════════════════════════════════

ML_DIR = Path(__file__).resolve().parent.parent / "ml_models"
MANIFEST_PATH = ML_DIR / "manifest.json"
CACHE_MAX_SIZE = 2 # max pipelines en RAM simultanément (~250 MB)

CIBLES = ("rendement_q_ha", "Q_global")


# ════════════════════════════════════════════════════════════════════════════
# REGISTRY
# ════════════════════════════════════════════════════════════════════════════

class MLModelRegistry:
    """Singleton thread-safe."""

    _instance: Optional["MLModelRegistry"] = None
    _instance_lock = threading.Lock()

    def __new__(cls):
        if cls._instance is None:
            with cls._instance_lock:
                if cls._instance is None:
                    cls._instance = super().__new__(cls)
                    cls._instance._initialized = False
        return cls._instance

    def __init__(self):
        if self._initialized:
            return
        self._lock = threading.RLock()
        self._cache: OrderedDict[str, Any] = OrderedDict()  # "Espece|cible" → pipeline
        self._schemas_cache: dict[str, dict] = {}            # "Espece|cible" → schema
        self.manifest: dict = {}
        self.loaded = False
        self._initialized = True
        self.reload_manifest()

    # ────────────────────────────────────────────────────────────────────
    # MANIFEST
    # ────────────────────────────────────────────────────────────────────

    def reload_manifest(self) -> dict:
        """Recharge manifest.json depuis le disque. Vide aussi le cache."""
        with self._lock:
            self._cache.clear()
            self._schemas_cache.clear()
            if not MANIFEST_PATH.exists():
                print(f"[MLRegistry] ⚠️  manifest.json absent : {MANIFEST_PATH}")
                self.manifest = {"modeles": {}, "version": "absent"}
                self.loaded = False
                return self.manifest
            try:
                with open(MANIFEST_PATH, "r", encoding="utf-8") as f:
                    self.manifest = json.load(f)
                self.loaded = True
                n_especes = len(self.manifest.get("modeles", {}))
                print(f"[MLRegistry] ✔️  manifest chargé : {n_especes} espèces")
                return self.manifest
            except Exception as e:
                print(f"[MLRegistry] ❌ erreur lecture manifest : {e}")
                self.manifest = {"modeles": {}, "version": "error"}
                self.loaded = False
                return self.manifest

    # ────────────────────────────────────────────────────────────────────
    # RECHERCHE / NORMALISATION
    # ────────────────────────────────────────────────────────────────────

    @staticmethod
    def _normalize_name(name: str) -> str:
        """'Blé dur' → 'ble_dur' (lower + sans accents + underscore)."""
        if not name:
            return ""
        s = unicodedata.normalize("NFD", name)
        s = "".join(c for c in s if unicodedata.category(c) != "Mn")
        return s.lower().strip().replace(" ", "_")

    def _resolve_espece_key(self, espece_input: str) -> Optional[str]:
        """
        Trouve la clé exacte du manifest correspondant à `espece_input`.
        Matching tolérant : accent / casse / espace.
        """
        if not espece_input:
            return None
        # 1. Override explicite manifest
        overrides = self.manifest.get("espece_bd_overrides", {})
        if espece_input in overrides:
            return overrides[espece_input]
        # 2. Match exact
        if espece_input in self.manifest.get("modeles", {}):
            return espece_input
        # 3. Match normalisé
        target = self._normalize_name(espece_input)
        for key in self.manifest.get("modeles", {}).keys():
            if self._normalize_name(key) == target:
                return key
        return None

    # ────────────────────────────────────────────────────────────────────
    # LECTURE METADATA / SCHEMA
    # ────────────────────────────────────────────────────────────────────

    def list_especes(self) -> list[dict]:
        """Liste des espèces disponibles avec métriques résumées."""
        out = []
        for esp, cibles in self.manifest.get("modeles", {}).items():
            entry = {
                "espece": esp,
                "cibles_disponibles": list(cibles.keys()),
            }
            for cible in CIBLES:
                meta = cibles.get(cible, {})
                entry[f"r2_{cible}"] = meta.get("R²_test") or meta.get("r2_test")
                entry[f"algo_{cible}"] = meta.get("best_model")
            out.append(entry)
        return out

    def has_model(self, espece_input: str, cible: str = "rendement_q_ha") -> bool:
        """True si un modèle existe pour (espece, cible)."""
        key = self._resolve_espece_key(espece_input)
        if not key:
            return False
        return cible in self.manifest.get("modeles", {}).get(key, {})

    def get_metadata(self, espece_input: str, cible: str) -> dict:
        key = self._resolve_espece_key(espece_input)
        if not key:
            raise KeyError(f"Espèce inconnue : '{espece_input}'")
        meta = self.manifest.get("modeles", {}).get(key, {}).get(cible)
        if not meta:
            raise KeyError(f"Pas de modèle pour {key} / {cible}")
        return {**meta, "espece_key": key}

    def get_schema(self, espece_input: str, cible: str) -> dict:
        """Charge features_schema_{cible}.json (avec cache)."""
        key = self._resolve_espece_key(espece_input)
        if not key:
            raise KeyError(f"Espèce inconnue : '{espece_input}'")
        cache_key = f"{key}|{cible}"
        if cache_key in self._schemas_cache:
            return self._schemas_cache[cache_key]

        meta = self.get_metadata(espece_input, cible)
        rel = meta.get("chemin_schema") or f"{key}/features_schema_{cible}.json"
        path = ML_DIR / rel
        if not path.exists():
            raise FileNotFoundError(f"Schema absent : {path}")
        with open(path, "r", encoding="utf-8") as f:
            schema = json.load(f)
        self._schemas_cache[cache_key] = schema
        return schema

    # ────────────────────────────────────────────────────────────────────
    # CACHE LRU DES PIPELINES
    # ────────────────────────────────────────────────────────────────────

    def _get_pipeline(self, espece_key: str, cible: str) -> Any:
        """Récupère le pipeline (charge depuis disque si absent du cache)."""
        cache_key = f"{espece_key}|{cible}"
        with self._lock:
            if cache_key in self._cache:
                # LRU : déplacer en fin (récent)
                self._cache.move_to_end(cache_key)
                return self._cache[cache_key]

            # Charger depuis disque
            meta = self.manifest["modeles"][espece_key][cible]
            rel = meta.get("chemin_model")
            if not rel:
                # Essayer les 2 conventions de nommage
                candidats = [
                    f"{espece_key}/{cible}.joblib",                # convention Kaggle actuelle
                    f"{espece_key}/best_model_{cible}.joblib",     # ancienne convention prompt
                ]
                rel = next((c for c in candidats if (ML_DIR / c).exists()), candidats[0])
            path = ML_DIR / rel
            if not path.exists():
                # Compat : essayer extension .pkl si .joblib absent
                alt = path.with_suffix(".pkl")
                if alt.exists():
                    path = alt
                else:
                    raise FileNotFoundError(f"Modèle absent : {path}")

            t0 = datetime.now()
            pipe = joblib.load(path)
            dt = (datetime.now() - t0).total_seconds()
            print(f"[MLRegistry] 📦 chargé {cache_key} ({path.stat().st_size/1e6:.1f} MB, {dt:.2f}s)")

            # Éviction LRU
            self._cache[cache_key] = pipe
            while len(self._cache) > CACHE_MAX_SIZE:
                evicted = self._cache.popitem(last=False)
                print(f"[MLRegistry] 🗑️  éviction LRU : {evicted[0]}")
            return pipe

    def clear_cache(self):
        with self._lock:
            self._cache.clear()
            print("[MLRegistry] cache vidé")

    def cache_info(self) -> dict:
        with self._lock:
            return {
                "size": len(self._cache),
                "max_size": CACHE_MAX_SIZE,
                "keys": list(self._cache.keys()),
            }

    # ────────────────────────────────────────────────────────────────────
    # FEATURE ENGINEERING (avant predict)
    # ────────────────────────────────────────────────────────────────────

    def _prepare_features(self, features: dict, schema: dict) -> pd.DataFrame:
        """Prépare features + logs verbeux pour debug."""

        if DEBUG_PREDICT:
            print("\n" + "═" * 78)
            print(" 🔍 ÉTAPE 1/4 — FICHE REÇUE DU BACKEND")
            print("═" * 78)
            for k, v in features.items():
                print(f"   {k:<28} = {v}")

        df = pd.DataFrame([dict(features)])

        # ─── 1. Drop colonnes inutiles ───
        cols_drop = self.manifest.get("cols_drop_always", [])
        dropped = [c for c in cols_drop if c in df.columns]
        df = df.drop(columns=dropped, errors="ignore")
        if DEBUG_PREDICT and dropped:
            print(f"\n 🗑️   COLONNES DROPPÉES (cols_drop_always) : {dropped}")

        # ─── 2. Feature engineering dates ───
        if DEBUG_PREDICT:
            print("\n" + "═" * 78)
            print(" 📅 ÉTAPE 2/4 — FEATURE ENGINEERING DATES (sin/cos)")
            print("═" * 78)
            if "date_semis" in df.columns:
                print(f"   Entrée  : date_semis = {df['date_semis'].iloc[0]}")

        df = self._engineer_dates(df)

        if DEBUG_PREDICT:
            for c in ("mois_semis", "jour_annee_semis", "mois_sin", "mois_cos", "jour_sin", "jour_cos"):
                if c in df.columns:
                    v = df[c].iloc[0]
                    vs = f"{v:.4f}" if isinstance(v, float) else str(v)
                    print(f"   ✔  {c:<22} = {vs}")

        # ─── 2bis. Features dérivées (notebook v22) ───
        df = self._engineer_derived(df)
        if DEBUG_PREDICT:
            for c in ("amplitude_thermique_C", "gdd_cycle", "ratio_N_P", "ratio_N_K"):
                if c in df.columns:
                    v = df[c].iloc[0]
                    vs = f"{v:.4f}" if isinstance(v, float) else str(v)
                    print(f"   ✔  {c:<22} = {vs}")

        # ─── 3. Normaliser variete ───
        if DEBUG_PREDICT and "variete" in df.columns:
            var_avant = df["variete"].iloc[0]
        df = self._normalize_variete(df, schema)
        if DEBUG_PREDICT and "variete" in df.columns:
            var_apres = df["variete"].iloc[0]
            print("\n" + "═" * 78)
            print(" 🏷️  ÉTAPE 3/4 — NORMALISATION variete")
            print("═" * 78)
            if var_avant != var_apres:
                print(f"   ⚠  '{var_avant}' INCONNUE → fallback '{var_apres}'")
            else:
                print(f"   ✔  '{var_avant}' OK (présente dans le training)")

        # ─── 4. Réordonner colonnes selon le schema ───
        cols_ordre = schema.get("colonnes_input_ordre", [])
        if cols_ordre:
            missing = [c for c in cols_ordre if c not in df.columns]
            for col in missing:
                df[col] = np.nan
            if DEBUG_PREDICT and missing:
                print(f"\n ⚠   Colonnes manquantes ajoutées avec NaN : {missing}")
            df = df[cols_ordre]

        if DEBUG_PREDICT:
            print("\n" + "═" * 78)
            print(f" 📊 ÉTAPE 4/4 — DATAFRAME FINAL ({len(df.columns)} colonnes)")
            print("═" * 78)
            feats = schema.get("features", {})
            num_names = {n["nom"] for n in feats.get("numeriques", [])}
            ord_names = {n["nom"] for n in feats.get("ordinales", [])}
            nom_names = {n["nom"] for n in feats.get("nominales", [])}

            num_in = [c for c in df.columns if c in num_names]
            ord_in = [c for c in df.columns if c in ord_names]
            nom_in = [c for c in df.columns if c in nom_names]

            print(f"\n   🔢 NUMÉRIQUES ({len(num_in)}) → StandardScaler (dans le pipeline)")
            for c in num_in:
                v = df[c].iloc[0]
                vs = f"{v:.4f}" if isinstance(v, (int, float)) and not pd.isna(v) else str(v)
                print(f"      {c:<28} = {vs}")

            print(f"\n   📊 ORDINALES ({len(ord_in)}) → OrdinalEncoder (dans le pipeline)")
            for c in ord_in:
                spec = next((n for n in feats.get("ordinales", []) if n["nom"] == c), {})
                ordre = spec.get("ordre_categories", [])
                val = df[c].iloc[0]
                idx = ordre.index(val) if val in ordre else -1
                print(f"      {c:<28} = '{val}'  → index ordinal = {idx}")

            print(f"\n   🏷️  NOMINALES ({len(nom_in)}) → OneHotEncoder (dans le pipeline)")
            for c in nom_in:
                print(f"      {c:<28} = '{df[c].iloc[0]}'")

        return df

    @staticmethod
    def _engineer_dates(df: pd.DataFrame) -> pd.DataFrame:
        """date_semis (+ date_recolte si présente) → mois, jour, sin/cos."""
        if "date_semis" in df.columns:
            ds = pd.to_datetime(df["date_semis"], errors="coerce")
            doy = ds.dt.dayofyear.fillna(288)  # default ≈ 15 oct
            mois = ds.dt.month.fillna(10)
            df["mois_semis"] = mois.astype(int)
            df["jour_annee_semis"] = doy.astype(int)
            df["mois_sin"] = np.sin(2 * np.pi * mois / 12)
            df["mois_cos"] = np.cos(2 * np.pi * mois / 12)
            df["jour_sin"] = np.sin(2 * np.pi * doy / 365)
            df["jour_cos"] = np.cos(2 * np.pi * doy / 365)
            df = df.drop(columns=["date_semis"])

        if "date_recolte" in df.columns:
            df = df.drop(columns=["date_recolte"])  # pas dans les features ML

        return df

    @staticmethod
    def _engineer_derived(df: pd.DataFrame) -> pd.DataFrame:
        """
        Features dérivées calculées par le notebook d'entraînement (v22).
        IMPORTANT : doit rester strictement identique à nettoyer_et_engineer()
        du notebook, sinon décalage train/inference.

          - amplitude_thermique_C = temp_max_C - temp_min_C
          - gdd_cycle             = max(temp_moy_C - 5, 0) × cycle_theorique_j
          - ratio_N_P             = N_kg_ha / (P_kg_ha + 1)
          - ratio_N_K             = N_kg_ha / (K_kg_ha + 1)
        """
        # Amplitude thermique (gel / échaudage)
        if {"temp_max_C", "temp_min_C"}.issubset(df.columns):
            df["amplitude_thermique_C"] = df["temp_max_C"] - df["temp_min_C"]

        # Degrés-jours de croissance cumulés sur le cycle théorique (T_base = 5°C)
        T_BASE = 5.0
        if {"temp_moy_C", "cycle_theorique_j"}.issubset(df.columns):
            df["gdd_cycle"] = (df["temp_moy_C"] - T_BASE).clip(lower=0) * df["cycle_theorique_j"]

        # Équilibre de fertilisation (+1 pour éviter la division par 0)
        if {"N_kg_ha", "P_kg_ha"}.issubset(df.columns):
            df["ratio_N_P"] = df["N_kg_ha"] / (df["P_kg_ha"] + 1)
        if {"N_kg_ha", "K_kg_ha"}.issubset(df.columns):
            df["ratio_N_K"] = df["N_kg_ha"] / (df["K_kg_ha"] + 1)

        return df

    def _normalize_variete(self, df: pd.DataFrame, schema: dict) -> pd.DataFrame:
        """
        Si la variété fournie n'est pas dans categories_observees du schema,
        on la remplace par la 1ère catégorie connue (fallback safe pour
        OneHotEncoder sans handle_unknown='ignore').
        """
        if "variete" not in df.columns:
            return df
        nominales = schema.get("features", {}).get("nominales", [])
        var_spec = next((n for n in nominales if n.get("nom") == "variete"), None)
        if not var_spec:
            return df
        known = set(var_spec.get("categories_observees", []))
        if not known:
            return df

        def _fix(v):
            if v in known:
                return v
            # fallback : 1ère variété connue
            return next(iter(known))

        df["variete"] = df["variete"].map(_fix)
        return df

    # ────────────────────────────────────────────────────────────────────
    # PREDICT
    # ────────────────────────────────────────────────────────────────────

    def predict(self, espece_input: str, cible: str, features: dict) -> dict:
        """Prédiction pour 1 (espèce, cible). Retourne valeur + intervalle ± RMSE."""
        key = self._resolve_espece_key(espece_input)
        if not key:
            raise KeyError(f"Espèce inconnue : '{espece_input}'")

        if DEBUG_PREDICT:
            print("\n\n" + "█" * 78)
            print(f"█  PREDICT  →  espèce = {key}   |   cible = {cible}")
            print("█" * 78)

        meta = self.get_metadata(espece_input, cible)
        schema = self.get_schema(espece_input, cible)

        X = self._prepare_features(features, schema)
        pipe = self._get_pipeline(key, cible)

        # ─── Affiche la composition du pipeline ───
        if DEBUG_PREDICT:
            print("\n" + "═" * 78)
            print(" 🔧 PIPELINE CHARGÉ — composition interne")
            print("═" * 78)
            print(f"   Type racine : {type(pipe).__name__}")
            if hasattr(pipe, "steps"):
                for i, (nom, step) in enumerate(pipe.steps, 1):
                    print(f"   Step {i} : '{nom}' → {type(step).__name__}")
                    # Détail ColumnTransformer
                    if hasattr(step, "transformers_"):
                        for nom_t, transformer, cols in step.transformers_:
                            cols_str = (
                                f"{len(cols)} col(s)" if hasattr(cols, "__len__")
                                else str(cols)
                            )
                            print(f"          • {nom_t:<10} = {type(transformer).__name__:<22} ({cols_str})")

        # ─── Sortie du preprocessor (montre les valeurs vraiment encodées) ───
        if DEBUG_PREDICT and hasattr(pipe, "named_steps"):
            try:
                preprocessor = None
                # Cherche un preprocessor / ColumnTransformer dans les steps
                for nom, step in pipe.steps[:-1]:  # tous sauf le dernier (= modèle)
                    preprocessor = step  # le dernier step transformé sera le bon
                if preprocessor is not None:
                    X_enc = preprocessor.transform(X)
                    # Compact array → 1 ligne
                    if hasattr(X_enc, "toarray"):
                        X_enc = X_enc.toarray()
                    arr = np.asarray(X_enc).ravel()
                    print("\n" + "═" * 78)
                    print(f" 🧮 SORTIE PREPROCESSOR (vecteur encodé envoyé au modèle final)")
                    print("═" * 78)
                    print(f"   Shape    : {np.asarray(X_enc).shape}")
                    print(f"   Min/Max  : {arr.min():.4f} / {arr.max():.4f}")
                    print(f"   Mean/Std : {arr.mean():.4f} / {arr.std():.4f}")
                    # 10 premières valeurs (assez pour vérifier que c'est numérique)
                    preview = ", ".join(f"{v:.3f}" for v in arr[:12])
                    print(f"   Preview  : [{preview}, ...]  (12 premières / {len(arr)})")
            except Exception as e:
                print(f"   (impossible d'afficher la sortie preprocessor : {e})")

        # ─── Prédiction ───
        if DEBUG_PREDICT:
            print("\n" + "═" * 78)
            print(" 🤖 APPEL pipeline.predict(X)")
            print("═" * 78)

        y_raw = float(pipe.predict(X)[0])

        if DEBUG_PREDICT:
            print(f"   📈 Sortie brute du modèle : {y_raw:.6f}")

        rmse = float(meta.get("RMSE_test") or meta.get("rmse_test") or 0.0)
        r2 = float(meta.get("R²_test") or meta.get("r2_test") or 0.0)
        mae = float(meta.get("MAE_test") or meta.get("mae_test") or 0.0)

        # Clamp
        if cible == "rendement_q_ha":
            y = max(0.0, min(y_raw, 500.0))
        else:
            y = max(0.0, min(y_raw, 1.0))

        if DEBUG_PREDICT:
            if y != y_raw:
                print(f"   ⚙   Clamp appliqué : {y_raw:.4f} → {y:.4f}")
            print("\n" + "═" * 78)
            print(" ✅ RÉSULTAT FINAL")
            print("═" * 78)
            print(f"   Valeur     : {y:.3f}")
            print(f"   Intervalle : [{max(0, y - rmse):.3f} ; {y + rmse:.3f}]  (± RMSE = {rmse:.3f})")
            print(f"   Algo       : {meta.get('best_model', '?')}")
            print(f"   R²         : {r2:.4f}")
            print(f"   RMSE       : {rmse:.4f}")
            print(f"   MAE        : {mae:.4f}")
            print("█" * 78 + "\n")

        return {
            "valeur": round(y, 3),
            "intervalle": [round(max(0, y - rmse), 3), round(y + rmse, 3)],
            "algo": meta.get("best_model", "unknown"),
            "r2": r2,
            "rmse": rmse,
            "mae": mae,
            "espece": key,
            "cible": cible,
        }

    def predict_dual(self, espece_input: str, features: dict) -> dict:
        """Prédit rendement + qualité en un appel."""
        key = self._resolve_espece_key(espece_input)
        if not key:
            raise KeyError(f"Espèce inconnue : '{espece_input}'")

        out = {"espece": key, "model_info": {}}
        cibles_dispo = self.manifest["modeles"][key]

        if "rendement_q_ha" in cibles_dispo:
            out["rendement"] = self.predict(espece_input, "rendement_q_ha", features)
        if "Q_global" in cibles_dispo:
            out["qualite"] = self.predict(espece_input, "Q_global", features)

        out["model_info"] = {
            "version_manifest": self.manifest.get("version", "?"),
            "cibles_disponibles": list(cibles_dispo.keys()),
        }
        return out


# ════════════════════════════════════════════════════════════════════════════
# SINGLETON ACCESSOR
# ════════════════════════════════════════════════════════════════════════════

_registry: Optional[MLModelRegistry] = None


def get_registry() -> MLModelRegistry:
    """Accesseur global. Crée le singleton au 1er appel."""
    global _registry
    if _registry is None:
        _registry = MLModelRegistry()
    return _registry
