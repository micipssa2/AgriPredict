import { useTranslation } from 'react-i18next'
import { Languages } from 'lucide-react'

/**
 * Sélecteur de langue dépendant du contexte (rôle).
 *
 *   - Espace agriculteur  → langs = ['fr', 'ar']
 *   - Espace chercheur    → langs = ['fr', 'en']
 *   - Espace admin        → langs = ['fr', 'ar', 'en']
 *
 * Le composant n'affiche QUE les langues passées dans `langs`.
 * Si la langue courante n'en fait pas partie, le bouton actif retombe
 * proprement sur la première langue autorisée (la bascule réelle est
 * gérée par le Layout via un effet, voir Sidebar).
 */

const META = {
  fr: { short: 'FR', long: 'Français' },
  ar: { short: 'AR', long: 'العربية' },
  en: { short: 'EN', long: 'English' },
}

function normalize(lng) {
  if (!lng) return 'fr'
  const base = lng.split('-')[0]
  return META[base] ? base : 'fr'
}

export default function LanguageSwitcher({ compact = false, langs = ['fr', 'ar'] }) {
  const { i18n } = useTranslation()
  const current = normalize(i18n.language)
  const list = langs.filter((l) => META[l])

  // Mode compact : un seul bouton qui fait défiler les langues autorisées
  if (compact) {
    const idx = Math.max(0, list.indexOf(current))
    const next = list[(idx + 1) % list.length]
    const shown = list.includes(current) ? current : list[0]
    return (
      <button
        onClick={() => i18n.changeLanguage(next)}
        className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs
                   border border-cream-300 hover:bg-cream-100 transition-colors"
        title="Changer de langue"
      >
        <Languages className="w-3.5 h-3.5" />
        <span className="font-medium">{META[shown].short}</span>
      </button>
    )
  }

  // Mode complet : un bouton par langue autorisée
  return (
    <div className="inline-flex rounded-md border border-orange-300 overflow-hidden">
      {list.map((l) => {
        const active = current === l
        return (
          <button
            key={l}
            onClick={() => i18n.changeLanguage(l)}
            className={`px-3 py-1.5 text-xs font-medium transition-colors ${
              active
                ? 'bg-olive-700 text-white'
                : 'bg-orange-500 text-white hover:bg-orange-600'
            }`}
          >
            {META[l].long}
          </button>
        )
      })}
    </div>
  )
}
