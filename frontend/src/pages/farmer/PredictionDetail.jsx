import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import api from '../../api/client'
import { useToast } from '../../store/toast'
import PageHeader from '../../components/common/PageHeader'
import {
  Loader2, ArrowLeft, Download, Printer, Calendar,
  Wheat, Award, AlertTriangle, DollarSign, Sliders,
} from 'lucide-react'

export default function PredictionDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const { t } = useTranslation()
  const [pred, setPred] = useState(null)
  const [loading, setLoading] = useState(true)

  const SOIL_LABELS = t('detail.soil', { returnObjects: true })
  const CLIMAT_LABELS = t('detail.climat', { returnObjects: true })
  const RISK_STYLES = {
    low: { color: 'bg-olive-100 text-olive-800', label: t('detail.risk_low') },
    medium: { color: 'bg-amber-100 text-amber-800', label: t('detail.risk_medium') },
    high: { color: 'bg-red-100 text-red-800', label: t('detail.risk_high') },
    faible: { color: 'bg-olive-100 text-olive-800', label: t('detail.risk_low') },
    'modéré': { color: 'bg-amber-100 text-amber-800', label: t('detail.risk_medium') },
    'élevé': { color: 'bg-red-100 text-red-800', label: t('detail.risk_high') },
  }

  useEffect(() => {
    api.get(`/api/farmer/predictions/${id}`)
      .then(({ data }) => setPred(data))
      .catch(e => toast.error(e.response?.data?.detail || t('detail.not_found_pred')))
      .finally(() => setLoading(false))
  }, [id])

  async function downloadPdf() {
    try {
      const res = await api.get(`/api/farmer/predictions/${id}/pdf`, { responseType: 'blob' })
      const url = URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = url; a.download = `prediction_${id}.pdf`; a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch { toast.error(t('detail.dl_error')) }
  }

  async function printPdf() {
    try {
      const res = await api.get(`/api/farmer/predictions/${id}/pdf`, { responseType: 'blob' })
      const url = URL.createObjectURL(res.data)
      const w = window.open(url, '_blank')
      if (w) w.onload = () => w.print()
    } catch { toast.error(t('detail.print_error')) }
  }

  if (loading) {
    return <div className="text-center py-20"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>
  }
  if (!pred) return null

  const risk = (pred.risk_level || '').toLowerCase()
  const riskCfg = RISK_STYLES[risk] || RISK_STYLES.medium
  const inputs = pred.input_features || {}

  return (
    <div className="fade-in max-w-5xl">
      <button onClick={() => nav(-1)} className="btn-ghost mb-3 text-xs">
        <ArrowLeft className="w-4 h-4" /> {t('common.back')}
      </button>

      <PageHeader
        title={t('detail.pred_title', { id: pred.id })}
        subtitle={pred.created_at && new Date(pred.created_at).toLocaleString('fr-FR')}
      />

      <div className="flex gap-2 mb-5">
        <button onClick={downloadPdf} className="btn-outline">
          <Download className="w-4 h-4" /> {t('detail.download_pdf')}
        </button>
        <button onClick={printPdf} className="btn-outline">
          <Printer className="w-4 h-4" /> {t('detail.print')}
        </button>
      </div>

      <div className="card-padded mb-5">
        <dl className="grid sm:grid-cols-3 gap-3 text-sm">
          <Field label={t('detail.date')} icon={<Calendar className="w-4 h-4" />}
            value={pred.created_at && new Date(pred.created_at).toLocaleString('fr-FR')} />
          {(pred.parcelle_nom || pred.parcelle_id) && (
            <Field label={t('detail.parcelle')} value={pred.parcelle_nom || `#${pred.parcelle_id}`} />
          )}
        </dl>
      </div>

      <div className="grid sm:grid-cols-3 gap-4 mb-5">
        <ResultBox icon={<Wheat />} label={t('detail.yield_pred')}
          value={pred.rendement_predicted != null
            ? pred.rendement_predicted.toFixed(1) : '—'}
          unit="q/ha" color="olive" />
        <ResultBox icon={<Award />} label={t('detail.quality_est')}
          value={pred.qualite_predicted != null
            ? Math.round(pred.qualite_predicted <= 1
              ? pred.qualite_predicted * 100
              : pred.qualite_predicted)
            : '—'}
          unit="/100" color="terra" />
        <div className="card-padded text-center">
          <div className="flex items-center justify-center gap-1 text-xs uppercase tracking-wider text-ink-500 mb-2">
            <AlertTriangle className="w-4 h-4" /> {t('detail.risk_level')}
          </div>
          <div className={`inline-block px-4 py-2 rounded-md font-display text-xl ${riskCfg.color}`}>
            {riskCfg.label}
          </div>
        </div>
      </div>

      {Object.keys(inputs).length > 0 && (
        <Section title={t('detail.params')} icon={<Sliders className="w-4 h-4" />}>
          <KVBlock title={t('detail.sec_soil')} data={inputs} labels={SOIL_LABELS} />
          <KVBlock title={t('detail.sec_climate')} data={inputs} labels={CLIMAT_LABELS} />
          <OtherFields data={inputs} title={t('detail.others')}
            excludeKeys={[...Object.keys(SOIL_LABELS || {}), ...Object.keys(CLIMAT_LABELS || {})]} />
        </Section>
      )}
    </div>
  )
}

function ResultBox({ icon, label, value, unit, color }) {
  const colorMap = { olive: 'text-olive-700', terra: 'text-terra-700' }
  return (
    <div className="card-padded text-center">
      <div className="flex items-center justify-center gap-1 text-xs uppercase tracking-wider text-ink-500 mb-2">
        <span className="w-4 h-4">{icon}</span> {label}
      </div>
      <div className={`font-display text-4xl ${colorMap[color]}`}>
        {value}<span className="text-base text-ink-400 ml-1">{unit}</span>
      </div>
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

function KVBlock({ title, data, labels }) {
  const lbls = labels && typeof labels === 'object' ? labels : {}
  const items = Object.entries(lbls)
    .filter(([k]) => data[k] != null && data[k] !== '')
    .map(([k, lbl]) => [lbl, data[k]])
  if (items.length === 0) return null
  return (
    <div className="mb-3">
      <h4 className="text-xs uppercase tracking-wider text-terra-700 mb-2">{title}</h4>
      <div className="grid sm:grid-cols-2 gap-2 text-sm">
        {items.map(([k, v], i) => (
          <div key={i} className="flex justify-between py-1 border-b border-cream-200">
            <span className="text-ink-600">{k}</span>
            <span className="font-mono">{String(v)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function OtherFields({ data, excludeKeys, title }) {
  const items = Object.entries(data)
    .filter(([k, v]) => !excludeKeys.includes(k)
      && v != null && v !== ''
      && typeof v !== 'object')
  if (items.length === 0) return null
  return (
    <div>
      <h4 className="text-xs uppercase tracking-wider text-terra-700 mb-2">{title}</h4>
      <div className="grid sm:grid-cols-2 gap-2 text-sm">
        {items.map(([k, v], i) => (
          <div key={i} className="flex justify-between py-1 border-b border-cream-200">
            <span className="text-ink-600 capitalize">{k.replace(/_/g, ' ')}</span>
            <span className="font-mono">{String(v)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function Field({ label, value, mono, icon }) {
  return (
    <div className="flex items-start gap-2">
      {icon && <span className="text-ink-400 mt-0.5">{icon}</span>}
      <div>
        <dt className="text-xs text-ink-500">{label}</dt>
        <dd className={mono ? 'font-mono text-sm' : 'text-sm'}>{value || '—'}</dd>
      </div>
    </div>
  )
}
