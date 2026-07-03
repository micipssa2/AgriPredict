import { useEffect } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../store/auth'
import { LogOut, Sprout } from 'lucide-react'
import LanguageSwitcher from '../LanguageSwitcher'

/**
 * Sidebar avec support de sections + langues contextuelles.
 *
 * Format des items :
 *   - Item normal : { to, labelKey, icon, end?, fallback?, label? }
 *   - Section     : { type: 'section', label?, labelKey? }
 *
 * Prop `langs` : langues autorisées pour cet espace.
 *   - Agriculteur → ['fr', 'ar']
 *   - Chercheur   → ['fr', 'en']
 *   - Admin       → ['fr', 'ar', 'en']
 */
export function Sidebar({ items, title, langs = ['fr', 'ar'] }) {
  const user = useAuth((s) => s.user)
  const logout = useAuth((s) => s.logout)
  const navigate = useNavigate()
  const { t, i18n } = useTranslation()

  // Auto-correction : si la langue courante n'est pas autorisée dans cet
  // espace, on bascule sur la première langue autorisée (par défaut le FR).
  useEffect(() => {
    const base = (i18n.language || 'fr').split('-')[0]
    if (langs.length && !langs.includes(base)) {
      i18n.changeLanguage(langs[0])
    }
  }, [i18n, i18n.language, langs])

  return (
    <aside className="w-64 shrink-0 bg-olive-950 text-white flex flex-col">
      <div className="p-5 border-b border-olive-800">
        <div className="flex items-center gap-2 mb-1">
          <Sprout className="w-6 h-6 text-olive-300" />
          <span className="font-display text-2xl font-semibold">AgriPredict</span>
        </div>
        {title && <span className="text-xs text-olive-300 uppercase tracking-wider">{title}</span>}
      </div>

      <nav className="flex-1 p-3 overflow-y-auto">
        {items.map((item, idx) => {
          // ─── Titre de section ───
          if (item.type === 'section') {
            const sectionLabel = item.labelKey
              ? t(item.labelKey, { defaultValue: item.label || item.labelKey })
              : item.label
            return (
              <div
                key={`section-${idx}`}
                className={`px-3 pt-4 pb-1 text-[10px] font-semibold uppercase
                            tracking-[0.12em] text-olive-400/80
                            ${idx === 0 ? 'pt-1' : ''}`}
              >
                {sectionLabel}
              </div>
            )
          }

          // ─── Item de navigation ───
          const label = item.labelKey
            ? t(item.labelKey, { defaultValue: item.fallback || item.label || item.labelKey })
            : item.label
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors ${
                  isActive
                    ? 'bg-olive-700 text-white'
                    : 'text-olive-200 hover:bg-olive-900 hover:text-white'
                }`
              }
            >
              {item.icon}
              <span className="truncate">{label}</span>
            </NavLink>
          )
        })}
      </nav>

      <div className="p-3 border-t border-olive-800 space-y-2">
        <div className="px-2">
          <LanguageSwitcher langs={langs} />
        </div>

        <div className="px-2 py-2">
          <div className="text-xs text-olive-400">{t('auth.welcome')}</div>
          <div className="text-sm font-medium truncate">{user?.full_name}</div>
          <div className="text-xs text-olive-300 truncate">{user?.email}</div>
        </div>
        <button onClick={() => { logout(); navigate('/login') }}
                className="flex items-center gap-2 px-3 py-2 rounded-md text-sm
                           text-olive-200 hover:bg-terra-700 hover:text-white w-full">
          <LogOut className="w-4 h-4" /> {t('common.logout')}
        </button>
      </div>
    </aside>
  )
}

export function Layout({ items, title, children, langs = ['fr', 'ar'] }) {
  return (
    <div className="flex h-screen overflow-hidden bg-cream-100">
      <Sidebar items={items} title={title} langs={langs} />
      <main className="flex-1 overflow-y-auto p-6 lg:p-8">
        {children}
      </main>
    </div>
  )
}
