import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import LanguageDetector from 'i18next-browser-languagedetector'

import fr from './locales/fr.json'
import ar from './locales/ar.json'
import en from './locales/en.json'

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    fallbackLng: 'fr',
    supportedLngs: ['fr', 'ar', 'en'],
    interpolation: {
      escapeValue: false, // React échappe déjà
    },
    detection: {
      order: ['localStorage', 'navigator'],
      caches: ['localStorage'],
      lookupLocalStorage: 'agripredict_lang',
    },
    resources: {
      fr: { translation: fr },
      ar: { translation: ar },
      en: { translation: en },
    },
  })

// Applique la direction RTL pour l'arabe (fr/en = LTR)
function applyDirection(lang) {
  const dir = lang === 'ar' ? 'rtl' : 'ltr'
  document.documentElement.dir = dir
  document.documentElement.lang = lang
}

applyDirection(i18n.language)
i18n.on('languageChanged', applyDirection)

export default i18n
