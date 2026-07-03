import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import api from '../../api/client'
import { useToast } from '../../store/toast'
import PageHeader from '../../components/common/PageHeader'
import {
  Loader2, ArrowLeft, Download, Printer, MapPin, Calendar,
  Stethoscope, Cloud, Sprout, AlertCircle, CheckCircle, Award,
  MessageSquare,
} from 'lucide-react'

const SEVERITY_STYLES = {
  critical: 'bg-red-50 border-red-200 text-red-800',
  warning: 'bg-amber-50 border-amber-200 text-amber-800',
  info: 'bg-olive-50 border-olive-200 text-olive-800',
}

export default function DiagnosticDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const { t } = useTranslation()
  const [diag, setDiag] = useState(null)
  const [loading, setLoading] = useState(true)

  const PLAN_LABELS = {
    standard: t('detail.plan_standard'),
    improved: t('detail.plan_improved'),
    complete: t('detail.plan_complete'),
  }
  const SOIL_LABELS = t('detail.soil', { returnObjects: true })
  const CLIMAT_LABELS = t('detail.climat', { returnObjects: true })

  useEffect(() => {
    api.get(`/api/farmer/diagnostics/${id}`)
      .then(({ data }) => setDiag(data))
      .catch(e => toast.error(e.response?.data?.detail || t('detail.not_found_diag')))
      .finally(() => setLoading(false))
  }, [id])

  async function downloadPdf() {
    try {
      const res = await api.get(`/api/farmer/diagnostics/${id}/pdf`, { responseType: 'blob' })
      const url = URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = url
      a.download = `diagnostic_${id}.pdf`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch { toast.error(t('detail.dl_error')) }
  }

  async function printPdf() {
    try {
      const res = await api.get(`/api/farmer/diagnostics/${id}/pdf`, { responseType: 'blob' })
      const url = URL.createObjectURL(res.data)
      const w = window.open(url, '_blank')
      if (w) w.onload = () => w.print()
    } catch { toast.error(t('detail.print_error')) }
  }

  if (loading) {
    return <div className="text-center py-20"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>
  }
  if (!diag) return null

  const score = diag.score_global || 0
  const scoreColor = score >= 70 ? 'olive' : score >= 50 ? 'amber' : 'red'

  return (
    <div className="fade-in max-w-5xl">
      <button onClick={() => nav(-1)} className="btn-ghost mb-3 text-xs">
        <ArrowLeft className="w-4 h-4" /> {t('common.back')}
      </button>

      <PageHeader
        title={`${PLAN_LABELS[diag.plan_type] || t('detail.plan_default')} #${diag.id}`}
        subtitle={diag.created_at && new Date(diag.created_at).toLocaleString('fr-FR')}
      />

      <div className="flex gap-2 mb-5">
        <button onClick={downloadPdf} className="btn-outline">
          <Download className="w-4 h-4" /> {t('detail.download_pdf')}
        </button>
        <button onClick={printPdf} className="btn-outline">
          <Printer className="w-4 h-4" /> {t('detail.print')}
        </button>
      </div>

      <div className="grid md:grid-cols-2 gap-4 mb-5">
        <div className="card-padded">
          <h3 className="font-display text-base mb-3">{t('detail.info')}</h3>
          <dl className="space-y-2 text-sm">
            <Field label={t('detail.date')} value={diag.created_at && new Date(diag.created_at).toLocaleString('fr-FR')} icon={<Calendar className="w-4 h-4" />} />
            {diag.latitude != null && diag.longitude != null && (
              <Field label={t('detail.gps')}
                value={`${diag.latitude}, ${diag.longitude}`} mono
                icon={<MapPin className="w-4 h-4" />} />
            )}
            {diag.maps_url && (
              <div>
                <a href={diag.maps_url} target="_blank" rel="noreferrer"
                  className="inline-flex items-center gap-1 text-olive-700 hover:underline text-sm">
                  <MapPin className="w-3.5 h-3.5" /> {t('detail.view_gmaps')}
                </a>
              </div>
            )}
            {(diag.parcelle_nom || diag.parcelle_id) && (
              <Field label={t('detail.parcelle')} value={diag.parcelle_nom || `#${diag.parcelle_id}`} />
            )}
          </dl>
        </div>

        <div className={`card-padded text-center ${scoreColor === 'olive' ? 'bg-olive-50 border-olive-300'
          : scoreColor === 'amber' ? 'bg-amber-50 border-amber-300'
            : 'bg-red-50 border-red-300'
          } border-2`}>
          <div className="text-xs uppercase tracking-wider text-ink-500 mb-1">{t('detail.score_global')}</div>
          <div className={`font-display text-6xl ${scoreColor === 'olive' ? 'text-olive-700'
            : scoreColor === 'amber' ? 'text-amber-700'
              : 'text-red-700'
            }`}>
            {score}
            <span className="text-2xl text-ink-400">/100</span>
          </div>
          <div className="font-display text-xl mt-1">{diag.label || '—'}</div>
        </div>
      </div>

      {diag.sol_data && Object.keys(diag.sol_data).length > 0 && (
        <Section title={t('detail.soil_analysis')} icon={<Sprout className="w-4 h-4" />}>
          <KVGrid data={diag.sol_data} labels={SOIL_LABELS} />
        </Section>
      )}

      {diag.climat_data && Object.keys(diag.climat_data).length > 0 && (
        <Section title={t('detail.climate_analysis')} icon={<Cloud className="w-4 h-4" />}>
          <KVGrid data={diag.climat_data} labels={CLIMAT_LABELS} />
        </Section>
      )}

      {diag.problemes?.length > 0 && (
        <Section title={t('detail.problems', { n: diag.problemes.length })}
          icon={<AlertCircle className="w-4 h-4" />}>
          <div className="space-y-2">
            {diag.problemes.map((p, i) => (
              <div key={i}
                className={`p-3 rounded-md border ${SEVERITY_STYLES[p.severity] || SEVERITY_STYLES.warning}`}>
                <div className="font-medium text-sm">{p.title || p.code || t('detail.problem_default')}</div>
                {p.description && <div className="text-xs mt-0.5">{p.description}</div>}
              </div>
            ))}
          </div>
        </Section>
      )}

      {diag.solutions?.length > 0 && (
        <Section title={t('detail.solutions', { n: diag.solutions.length })}
          icon={<CheckCircle className="w-4 h-4" />}>
          <div className="space-y-2">
            {diag.solutions.map((s, i) => (
              <div key={i} className="p-3 rounded-md bg-olive-50 border border-olive-200">
                <div className="font-medium text-sm text-olive-900">
                  ✓ {s.title || '—'}
                </div>
                {(s.detail || s.description) && (
                  <div className="text-xs text-ink-700 mt-1">{s.detail || s.description}</div>
                )}
              </div>
            ))}
          </div>
        </Section>
      )}

      {diag.cultures_adaptees?.length > 0 && (
        <Section title={t('detail.cultures', { n: diag.cultures_adaptees.length })}
          icon={<Award className="w-4 h-4" />}>
          <div className="overflow-x-auto -mx-4 px-4">
            <table className="w-full text-sm">
              <thead className="bg-cream-200 text-xs uppercase tracking-wider text-ink-500">
                <tr>
                  <th className="text-left px-3 py-2">{t('detail.th_species')}</th>
                  <th className="text-left px-3 py-2">{t('detail.th_variety')}</th>
                  <th className="text-right px-3 py-2">{t('detail.th_score')}</th>
                  <th className="text-left px-3 py-2">{t('detail.th_justification')}</th>
                </tr>
              </thead>
              <tbody>
                {diag.cultures_adaptees.map((c, i) => (
                  <tr key={i} className="border-t border-cream-200">
                    <td className="px-3 py-2 font-medium">
                      {c.espece || c.nom_commun || '—'}
                    </td>
                    <td className="px-3 py-2">{c.genotype || c.variete || '—'}</td>
                    <td className="px-3 py-2 text-right font-mono">{c.score ?? '—'}</td>
                    <td className="px-3 py-2 text-xs text-ink-600">
                      {c.justification || c.note || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
    </div>
  )
}

function Section({ title, icon, children }) {
  return (
    <div className="card-padded mb-5">
      <h3 className="font-display text-base mb-3 flex items-center gap-2 text-olive-800">
        {icon} {title}
      </h3>
      {children}
    </div>
  )
}

function KVGrid({ data, labels }) {
  const lbls = labels && typeof labels === 'object' ? labels : {}
  const knownEntries = Object.entries(lbls)
    .filter(([k]) => data[k] != null && data[k] !== '')
    .map(([k, lbl]) => [lbl, data[k]])
  const otherEntries = Object.entries(data)
    .filter(([k, v]) => !(k in lbls) && v != null && v !== ''
      && typeof v !== 'object')
    .map(([k, v]) => [k, v])
  const all = [...knownEntries, ...otherEntries]
  return (
    <div className="grid sm:grid-cols-2 gap-2 text-sm">
      {all.map(([k, v], i) => (
        <div key={i} className="flex justify-between border-b border-cream-200 py-1.5">
          <span className="text-ink-600">{k}</span>
          <span className="font-mono text-ink-900">{String(v)}</span>
        </div>
      ))}
    </div>
  )
}

function Field({ label, value, mono, icon }) {
  return (
    <div className="flex items-start gap-2">
      {icon && <span className="text-ink-400 mt-0.5">{icon}</span>}
      <div className="flex-1">
        <dt className="text-xs text-ink-500">{label}</dt>
        <dd className={mono ? 'font-mono text-sm' : 'text-sm'}>{value || '—'}</dd>
      </div>
    </div>
  )
}
