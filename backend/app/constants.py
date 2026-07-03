"""
Constantes globales — informations entreprise AGRIPREDICT.
Centralise toutes les infos affichées sur les factures, l'UI et
les liens WhatsApp pour qu'un changement se fasse à un seul endroit.
"""

# ════════════════ ENTREPRISE ════════════════
COMPANY_NAME      = "AGRIPREDICT"
COMPANY_PHONE     = "0558732890"
COMPANY_WHATSAPP  = "+213558732890"
COMPANY_WHATSAPP_DIGITS = "213558732890"   # sans le "+", pour les liens wa.me/...
COMPANY_CCP       = "26986011 Clé 22"
COMPANY_BARIDIMOB = "007999990026986011"
COMPANY_ADDRESS   = "Algérie"   # à compléter quand l'adresse exacte sera fournie
COMPANY_EMAIL     = "contact@agripredict.dz"

# ════════════════ POINT DE DÉPART POUR DÉPLACEMENTS ════════════════
# Base depuis laquelle on calcule la distance pour le Plan Amélioré.
# Par défaut : Alger-Centre. Modifiable selon l'implantation réelle.
BASE_LATITUDE  = 36.731783
BASE_LONGITUDE = 3.182981

# ════════════════ PLANS ET PRIX ════════════════
PLAN_CODES = {
    "predictions_pack": "Pack 15 prédictions",
    "standard": "Plan Standard",
    "improved": "Plan Amélioré",
    "complete": "Plan Complet",
}

PRICE_PREDICTIONS_PACK = 2000   # DA pour 15 prédictions
PREDICTIONS_PER_PACK   = 15

PRICE_STANDARD         = 2000   # DA → 3 diagnostics
STANDARD_DIAGNOSTICS   = 2

# Plan Amélioré (variable)
PRICE_IMPROVED_TRAVEL_PER_100KM = 500   # DA / 100 km
PRICE_IMPROVED_FIELD_WORK       = 3000  # DA
IMPROVED_DIAGNOSTICS            = 2

PRICE_COMPLETE         = 1000   # DA — frais de rendez-vous

# Diagnostics offerts à l'inscription
FREE_DIAGNOSTICS_ON_SIGNUP = 1
