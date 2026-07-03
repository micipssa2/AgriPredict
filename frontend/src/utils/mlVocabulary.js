/**
 * mlVocabulary.js — Vocabulaire training v4 (côté frontend).
 *
 * ⚠️ DOIT RESTER 100% IDENTIQUE à backend/app/services/ml_vocabulary.py
 *
 * Toutes les listes ci-dessous correspondent aux catégories admises par les
 * modèles ML Kaggle (10 espèces × 2 cibles). Toute valeur hors de ces listes
 * sera rejetée (HTTP 422) par le backend grâce aux Literal[...] Pydantic.
 */

// ════════════════ CATÉGORIES ════════════════

// Nominale : 5 catégories (NEW : ajout "hyper_aride" pour le Sahara)
export const CLIMAT_CLASSES = [
  'aride', 'humide', 'hyper_aride', 'semi_aride', 'sub_humide',
]

// Pas dans le modèle ML, juste pour métadonnées
export const ZONE_AGRO = [
  'littoral', 'sublittoral', 'hauts_plateaux', 'steppe', 'sahara',
]

// Nominale : 11 catégories (remplace les 15 précédentes)
export const TYPES_SOL = [
  'Argileux',
  'Calcaire',
  'Limoneux',
  'Rouge méditerranéen',
  'Sableux',
  'Sablo-argileux',
  'Sablo-limoneux',
  'Sol brun',
  'Sol forestier',
  'Sol salin',
  'Sol steppique',
]

// Nominale : 3 catégories (Sablo-limoneux SUPPRIMÉ — c'est un type de sol, pas une texture)
export const TEXTURES = ['Fine', 'Grossière', 'Moyenne']

// Nominale : 9 catégories
export const CLASSIFICATIONS_WRB = [
  'Arenosol', 'Calcisol', 'Cambisol', 'Fluvisol', 'Kastanozem',
  'Luvisol', 'Solonchak', 'Umbrisol', 'Vertisol',
]

// ⚠️ ORDINALE — du pire au meilleur (Pauvre < Moyen < Riche)
export const FERTILITES = ['Pauvre', 'Moyen', 'Riche']

// Nominale : 7 catégories (avec tirets cadratins exacts)
export const TYPES_IRRIGATION = [
  'Aspersion',
  'Aspersion pilotée',
  'Complément',
  'Goutte-à-goutte',
  'Goutte-à-goutte piloté',
  'Pluvial',
  'Raie',
]

// Nominale : 16 catégories
export const SYSTEMES_CULTURE = [
  'Biologique',
  'Compost 10t/ha',
  'Compost 5t/ha',
  'Economique',
  'Haute azote',
  'Haute intensité',
  'Intensif',
  'Minimal',
  'Precision farming',
  'Semi-direct',
  'Semi-intensif',
  'Sous serre',
  'Sous serre climatisée',
  'Standard',
  'Sécurisation',
  'Traditionnel',
]

// ⚠️ ORDINALE — du moins au plus intensif
export const NIVEAUX_INTRANT = ['Très faible', 'Faible', 'Moyen', 'Élevé', 'Très élevé']

// Nominale : type de traitement phytosanitaire (NEW v22)
export const TYPES_TRAITEMENT = [
  'Aucun',
  'Complet',
  'Complet+',
  'Complet+biostimulant',
  'Fongicide',
  'Herbicide',
]


// ════════════════ PLAGES NUMÉRIQUES ════════════════

export const RANGES = {
  // Climat
  temperature_moy: { min: 12, max: 25, step: 0.1 },
  temperature_min: { min: 0, max: 17, step: 0.1 },
  temperature_max: { min: 22, max: 50, step: 0.1 },
  precipitation_totale: { min: 10, max: 1000, step: 1 },
  humidite_moyenne: { min: 15, max: 90, step: 1 },
  rayonnement_solaire: { min: 10, max: 30, step: 0.1 },
  vent_moyen: { min: 0, max: 6, step: 0.1 },
  score_aridite: { min: 0, max: 1, step: 0.01 },

  // Sol
  ph: { min: 5, max: 9, step: 0.1 },
  salinite: { min: 0, max: 6, step: 0.1 },
  matiere_organique: { min: 0, max: 5, step: 0.1 },
  azote: { min: 0, max: 0.25, step: 0.01 },
  phosphore: { min: 5, max: 40, step: 1 },
  potassium: { min: 50, max: 300, step: 1 },

  // Génotype
  cycle_theorique_jours: { min: 48, max: 275, step: 1 },
  rust_resistance: { min: 5, max: 9, step: 0.5 },
  tolerance_secheresse: { min: 5.5, max: 9.5, step: 0.5 },
  tolerance_chaleur: { min: 5, max: 9.5, step: 0.5 },
  potentiel_rendement: { min: 13, max: 85, step: 1 },

  // Management
  quantite_irrigation: { min: 0, max: 1500, step: 10 },
  freq_irrigation: { min: 0, max: 5, step: 1 },              // NEW v22
  fertilisation_azote: { min: 0, max: 150, step: 5 },
  fertilisation_phosphore: { min: 0, max: 110, step: 5 },
  fertilisation_potassium: { min: 0, max: 120, step: 5 },
  nb_apports_N: { min: 0, max: 4, step: 1 },                 // NEW v22
  dose_traitement: { min: 0, max: 3, step: 0.1 },            // NEW v22
}


// ════════════════ HELPERS ════════════════

export function clampValue(value, key) {
  const r = RANGES[key]
  if (!r || value === '' || value === null || value === undefined) return value
  const n = Number(value)
  if (Number.isNaN(n)) return value
  return Math.max(r.min, Math.min(r.max, n))
}