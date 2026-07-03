import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  Layers3, Activity, Database, Upload, BarChart3, GitCompareArrows,
  ChevronRight, Sparkles,
} from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'

/**
 * Dashboard chercheur — 2 grandes sections séparées :
 *   A. Analyses sur la base AgriPredict (données intégrées 2M obs)
 *   B. Mes datasets (CSV uploadés par le chercheur)
 *
 * Interface bilingue FR/EN (namespace i18n « researcher.dashboard »).
 */
export default function ResearcherDashboard() {
  const { t } = useTranslation()
  return (
    <div className="fade-in">
      <PageHeader
        title={t('researcher.dashboard.title')}
        subtitle={t('researcher.dashboard.subtitle')}
      />

      {/* ════════ SECTION A — Analyses sur la base ════════ */}
      <Section
        id="base"
        icon={<Database className="w-5 h-5" />}
        title={t('researcher.dashboard.base_title')}
        subtitle={t('researcher.dashboard.base_subtitle')}
        accent="olive"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
          <ActionCard
            to="/researcher/base/overview"
            icon={<Layers3 className="w-7 h-7" />}
            title={t('researcher.dashboard.overview_title')}
            description={t('researcher.dashboard.overview_desc')}
            badge={t('researcher.dashboard.overview_badge')}
            accent="olive"
          />
          <ActionCard
            to="/researcher/base/stability"
            icon={<Activity className="w-7 h-7" />}
            title={t('researcher.dashboard.stability_title')}
            description={t('researcher.dashboard.stability_desc')}
            badge={t('researcher.dashboard.stability_badge')}
            accent="olive"
          />
        </div>
      </Section>

      {/* ════════ SECTION B — Mes datasets ════════ */}
      <Section
        id="mes-datasets"
        icon={<Upload className="w-5 h-5" />}
        title={t('researcher.dashboard.datasets_title')}
        subtitle={t('researcher.dashboard.datasets_subtitle')}
        accent="terra"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
          <ActionCard
            to="/researcher/datasets"
            icon={<Database className="w-7 h-7" />}
            title={t('researcher.dashboard.card_datasets_title')}
            description={t('researcher.dashboard.card_datasets_desc')}
            small
            accent="terra"
          />
          <ActionCard
            to="/researcher/datasets/upload"
            icon={<Upload className="w-7 h-7" />}
            title={t('researcher.dashboard.card_upload_title')}
            description={t('researcher.dashboard.card_upload_desc')}
            small
            accent="terra"
          />
          <ActionCard
            to="/researcher/analyses"
            icon={<BarChart3 className="w-7 h-7" />}
            title={t('researcher.dashboard.card_analyses_title')}
            description={t('researcher.dashboard.card_analyses_desc')}
            small
            accent="terra"
          />
          <ActionCard
            to="/researcher/comparison"
            icon={<GitCompareArrows className="w-7 h-7" />}
            title={t('researcher.dashboard.card_compare_title')}
            description={t('researcher.dashboard.card_compare_desc')}
            small
            accent="terra"
          />
        </div>
      </Section>

      {/* Conseil de démarrage */}
      <div className="card-padded mt-8 bg-cream-50 border border-ink-100">
        <div className="flex items-start gap-3">
          <Sparkles className="w-5 h-5 text-olive-700 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-ink-700">
            <p className="font-medium text-ink-900 mb-1">{t('researcher.dashboard.tips_title')}</p>
            <ol className="list-decimal list-inside space-y-0.5">
              <li>{t('researcher.dashboard.tip_1')}</li>
              <li>{t('researcher.dashboard.tip_2')}</li>
              <li>{t('researcher.dashboard.tip_3')}</li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  )
}

// ════════════════════ Composants ════════════════════

function Section({ id, icon, title, subtitle, accent, children }) {
  const accents = {
    olive: 'text-olive-700 bg-olive-50 border-olive-200',
    terra: 'text-terra-700 bg-terra-50 border-terra-200',
  }
  return (
    <section id={id} className="mt-8">
      <div className="flex items-start gap-3">
        <span className={`p-2 rounded-lg border ${accents[accent]} flex-shrink-0`}>
          {icon}
        </span>
        <div>
          <h2 className="font-display text-xl text-ink-900">{title}</h2>
          <p className="text-sm text-ink-600">{subtitle}</p>
        </div>
      </div>
      {children}
    </section>
  )
}

function ActionCard({ to, icon, title, description, badge, small = false, accent = 'olive' }) {
  const accents = {
    olive: {
      iconBg: 'bg-olive-100 text-olive-700',
      hover:  'hover:border-olive-400 hover:bg-olive-50/30',
      arrow:  'text-olive-600',
      badge:  'bg-olive-100 text-olive-800 border-olive-200',
    },
    terra: {
      iconBg: 'bg-terra-100 text-terra-700',
      hover:  'hover:border-terra-400 hover:bg-terra-50/30',
      arrow:  'text-terra-600',
      badge:  'bg-terra-100 text-terra-800 border-terra-200',
    },
  }
  const a = accents[accent]

  return (
    <Link
      to={to}
      className={`group bg-white rounded-xl border border-ink-200 ${a.hover}
                  transition-all duration-150 ${small ? 'p-4' : 'p-5'}
                  flex flex-col justify-between min-h-[150px]`}
    >
      <div>
        <div className="flex items-start justify-between mb-3">
          <div className={`p-2 rounded-lg ${a.iconBg}`}>{icon}</div>
          <ChevronRight className={`w-5 h-5 ${a.arrow} opacity-0 group-hover:opacity-100 transition`} />
        </div>
        <h3 className={`font-display ${small ? 'text-base' : 'text-lg'} text-ink-900`}>
          {title}
        </h3>
        <p className="text-sm text-ink-600 mt-1">{description}</p>
      </div>
      {badge && (
        <span className={`inline-block self-start text-[10px] font-medium uppercase
                          tracking-wider px-2 py-0.5 rounded border mt-3 ${a.badge}`}>
          {badge}
        </span>
      )}
    </Link>
  )
}
