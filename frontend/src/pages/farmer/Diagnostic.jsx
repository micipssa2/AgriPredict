import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import api from '../../api/client'
import { useToast } from '../../store/toast'
import PageHeader from '../../components/common/PageHeader'
import { CheckCircle, Zap, Beaker, FlaskConical, ArrowRight } from 'lucide-react'
import DiagnosticStandard from './diagnostic/DiagnosticStandard'
import DiagnosticImproved from './diagnostic/DiagnosticImproved'
import DiagnosticComplete from './diagnostic/DiagnosticComplete'

const PLAN_META = [
  { id: 'standard', color: 'olive', icon: Zap,         badge: '~2 000 DA' },
  { id: 'improved', color: 'terra', icon: Beaker,      badge: '~3 000 DA' },
  { id: 'complete', color: 'olive', icon: FlaskConical, badgeKey: 'diagnostic.badge_quote' },
]

export default function FarmerDiagnostic() {
  const [selected, setSelected] = useState(null)
  const [credits, setCredits] = useState(null)
  const [loadingCredits, setLoadingCredits] = useState(true)
  const nav = useNavigate()
  const toast = useToast()
  const { t } = useTranslation()

  useEffect(() => {
    api.get('/api/payments/me')
      .then(({ data }) => setCredits({
        ...(data?.credits || { standard_remaining: 0, improved_remaining: 0, prediction_credits: 0 }),
        is_admin: data?.is_admin || false,
        has_complete_appointment: data?.has_complete_appointment || false,
      }))
      .catch(() => setCredits({
        standard_remaining: 0, improved_remaining: 0, prediction_credits: 0,
        is_admin: false, has_complete_appointment: false,
      }))
      .finally(() => setLoadingCredits(false))
  }, [])

  function handleSelect(planId) {
    const isAdmin = credits?.is_admin
    if (isAdmin) { setSelected(planId); return }

    if (planId === 'standard') {
      if ((credits?.standard_remaining || 0) <= 0) {
        toast.info(t('diagnostic.toast_no_standard'))
        nav('/farmer/subscription'); return
      }
    } else if (planId === 'improved') {
      if ((credits?.improved_remaining || 0) <= 0) {
        toast.info(t('diagnostic.toast_no_improved'))
        nav('/farmer/subscription'); return
      }
    } else if (planId === 'complete') {
      if (!(credits?.has_complete_appointment)) {
        toast.info(t('diagnostic.toast_no_complete'))
        nav('/farmer/subscription'); return
      }
    }
    setSelected(planId)
  }

  if (selected === 'standard') return <DiagnosticStandard onBack={() => setSelected(null)} />
  if (selected === 'improved') return <DiagnosticImproved onBack={() => setSelected(null)} />
  if (selected === 'complete') return <DiagnosticComplete onBack={() => setSelected(null)} />

  function remainingFor(planId) {
    if (!credits) return null
    if (planId === 'standard') return credits.standard_remaining
    if (planId === 'improved') return credits.improved_remaining
    return null
  }

  return (
    <div className="fade-in max-w-6xl">
      <PageHeader
        title={t('diagnostic.page_title')}
        subtitle={t('diagnostic.page_subtitle')}
      />

      <div className="grid lg:grid-cols-3 gap-5">
        {PLAN_META.map((plan) => (
          <PlanCard key={plan.id} plan={plan} t={t}
            remaining={remainingFor(plan.id)}
            loading={loadingCredits}
            onSelect={() => handleSelect(plan.id)} />
        ))}
      </div>

      {/* Tableau comparatif */}
      <div className="mt-10 card overflow-hidden">
        <div className="p-4 bg-cream-200 border-b border-cream-300">
          <h3 className="font-display text-lg">{t('diagnostic.comparison_title')}</h3>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-cream-100 text-ink-700">
            <tr>
              <th className="text-left p-3 font-medium">{t('diagnostic.th_plan')}</th>
              <th className="text-left p-3 font-medium">{t('diagnostic.th_sources')}</th>
              <th className="text-left p-3 font-medium">{t('diagnostic.th_precision')}</th>
              <th className="text-left p-3 font-medium">{t('diagnostic.th_delay')}</th>
              <th className="text-left p-3 font-medium">{t('diagnostic.th_intervention')}</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-cream-300">
              <td className="p-3 font-semibold text-olive-700">🟢 {t('diagnostic.plan_standard')}</td>
              <td className="p-3">{t('diagnostic.plans.standard.sources')}</td>
              <td className="p-3">{t('diagnostic.plans.standard.precision')}</td>
              <td className="p-3">{t('diagnostic.plans.standard.speed')}</td>
              <td className="p-3">{t('diagnostic.plans.standard.intervention')}</td>
            </tr>
            <tr className="border-t border-cream-300 bg-cream-50">
              <td className="p-3 font-semibold text-terra-700">🟡 {t('diagnostic.plan_improved')}</td>
              <td className="p-3">{t('diagnostic.plans.improved.sources')}</td>
              <td className="p-3">{t('diagnostic.plans.improved.precision')}</td>
              <td className="p-3">{t('diagnostic.plans.improved.speed')}</td>
              <td className="p-3">{t('diagnostic.plans.improved.intervention')}</td>
            </tr>
            <tr className="border-t border-cream-300">
              <td className="p-3 font-semibold text-olive-800">🟣 {t('diagnostic.plan_complete')}</td>
              <td className="p-3">{t('diagnostic.plans.complete.sources')}</td>
              <td className="p-3">{t('diagnostic.plans.complete.precision')}</td>
              <td className="p-3">{t('diagnostic.plans.complete.speed')}</td>
              <td className="p-3">{t('diagnostic.plans.complete.intervention_table')}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}

function PlanCard({ plan, onSelect, remaining, loading, t }) {
  const Icon = plan.icon
  const isOlive = plan.color === 'olive'
  const hasNoCredit = !loading && remaining !== null && remaining <= 0
  const badge = plan.badgeKey ? t(plan.badgeKey) : plan.badge
  const bullets = t(`diagnostic.plans.${plan.id}.bullets`, { returnObjects: true })

  return (
    <div className={`card overflow-hidden flex flex-col border-t-4 ${isOlive ? 'border-t-olive-600' : 'border-t-terra-600'}`}>
      <div className="p-5">
        <div className="flex items-start justify-between mb-4">
          <div className={`p-2 rounded-md ${isOlive ? 'bg-olive-100 text-olive-700' : 'bg-terra-100 text-terra-700'}`}>
            <Icon className="w-6 h-6" />
          </div>
          <span className="badge bg-terra-100 text-terra-800">{badge}</span>
        </div>

        <h3 className="font-display text-2xl mb-1">{t(`diagnostic.plan_${plan.id}`)}</h3>
        <p className="text-sm text-ink-600 mb-4">{t(`diagnostic.plans.${plan.id}.tagline`)}</p>

        {/* Compteur de crédits restants */}
        {remaining !== null && !loading && (
          <div className={`mb-4 text-xs px-2 py-1.5 rounded-md text-center font-medium ${hasNoCredit
            ? 'bg-terra-50 text-terra-800 border border-terra-200'
            : 'bg-olive-50 text-olive-800 border border-olive-200'}`}>
            {hasNoCredit ? t('diagnostic.no_credit') : t('diagnostic.available', { count: remaining })}
          </div>
        )}

        <ul className="space-y-2 mb-5">
          {(Array.isArray(bullets) ? bullets : []).map((b, i) => (
            <li key={i} className="flex items-start gap-2 text-sm text-ink-700">
              <CheckCircle className={`w-4 h-4 shrink-0 mt-0.5 ${isOlive ? 'text-olive-600' : 'text-terra-600'}`} />
              <span>{b}</span>
            </li>
          ))}
        </ul>

        <dl className="space-y-1 mb-5 text-xs">
          <div className="flex justify-between border-b border-cream-300 pb-1">
            <dt className="text-ink-500">{t('diagnostic.label_delay')}</dt>
            <dd className="font-medium">{t(`diagnostic.plans.${plan.id}.speed`)}</dd>
          </div>
          <div className="flex justify-between border-b border-cream-300 pb-1">
            <dt className="text-ink-500">{t('diagnostic.label_precision')}</dt>
            <dd className="font-medium">{t(`diagnostic.plans.${plan.id}.precision`)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ink-500">{t('diagnostic.label_intervention')}</dt>
            <dd className="font-medium">{t(`diagnostic.plans.${plan.id}.intervention`)}</dd>
          </div>
        </dl>
      </div>

      <button onClick={onSelect} disabled={loading}
        className={`mt-auto p-4 font-medium text-sm flex items-center justify-center gap-2 transition-colors ${hasNoCredit
          ? 'bg-terra-600 hover:bg-terra-700 text-white'
          : isOlive
            ? 'bg-olive-700 hover:bg-olive-800 text-white'
            : 'bg-terra-600 hover:bg-terra-700 text-white'}`}>
        {hasNoCredit
          ? <>{t('diagnostic.btn_buy')} <ArrowRight className="w-4 h-4" /></>
          : <>{t('diagnostic.btn_choose')} <ArrowRight className="w-4 h-4" /></>}
      </button>
    </div>
  )
}
