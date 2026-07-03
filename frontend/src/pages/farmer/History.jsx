import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import api from '../../api/client'
import { useToast } from '../../store/toast'
import PageHeader from '../../components/common/PageHeader'
import {
  Loader2, FileText, TrendingUp, MapPin, Calendar, AlertCircle,
  Trash2, AlertTriangle, X, Eye, Download,
} from 'lucide-react'

export default function FarmerHistory() {
  const toast = useToast()
  const nav = useNavigate()
  const { t, i18n } = useTranslation()
  const locale = 'fr-FR'
  const [data, setData] = useState({ diagnostics: [], predictions: [] })
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState('diagnostics')
  const [confirmAll, setConfirmAll] = useState(false)

  function load() {
    setLoading(true)
    api.get('/api/farmer/history')
      .then(({ data }) => setData(data || { diagnostics: [], predictions: [] }))
      .catch(() => {})
      .finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [])

  // Téléchargement direct du PDF depuis la liste
  async function downloadPdf(kind, id) {
    try {
      const res = await api.get(`/api/farmer/${kind}/${id}/pdf`,
                                { responseType: 'blob' })
      const url = URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = url
      a.download = `${kind.slice(0, -1)}_${id}.pdf`   // diagnostic_X.pdf / prediction_X.pdf
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      toast.error(t('history.pdf_error'))
    }
  }

  async function deleteDiag(id) {
    if (!confirm(t('history.confirm_delete_diag', { id }))) return
    try {
      await api.delete(`/api/farmer/diagnostics/${id}`)
      toast.success(t('history.diag_deleted'))
      load()
    } catch (e) { toast.error(e.response?.data?.detail || t('common.error')) }
  }

  async function deletePred(id) {
    if (!confirm(t('history.confirm_delete_pred', { id }))) return
    try {
      await api.delete(`/api/farmer/predictions/${id}`)
      toast.success(t('history.pred_deleted'))
      load()
    } catch (e) { toast.error(e.response?.data?.detail || t('common.error')) }
  }

  async function deleteAll() {
    setConfirmAll(false)
    try {
      const { data: r } = await api.delete('/api/farmer/history/all')
      toast.success(t('history.history_cleared', { d: r.diagnostics_supprimes, p: r.predictions_supprimees }))
      load()
    } catch (e) { toast.error(e.response?.data?.detail || t('common.error')) }
  }

  const total = (data.diagnostics?.length || 0) + (data.predictions?.length || 0)

  if (loading) return <div className="text-center py-20"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>

  return (
    <div className="fade-in max-w-6xl">
      <PageHeader
        title={t('history.title')}
        subtitle={t('farmer.history_subtitle')}
        actions={total > 0 && (
          <button onClick={() => setConfirmAll(true)}
                  className="btn-ghost text-xs text-terra-700 hover:bg-terra-50">
            <Trash2 className="w-4 h-4" /> {t('farmer.delete_all')}
          </button>
        )}
      />

      <div className="flex gap-2 mb-5">
        <TabBtn active={tab === 'diagnostics'} onClick={() => setTab('diagnostics')}
                count={data.diagnostics?.length || 0} icon={<FileText />} label={t('history.tab_diagnostics')} />
        <TabBtn active={tab === 'predictions'} onClick={() => setTab('predictions')}
                count={data.predictions?.length || 0} icon={<TrendingUp />} label={t('history.tab_predictions')} />
      </div>

      {tab === 'diagnostics' && (
        data.diagnostics?.length === 0 ? <Empty msg={t('farmer.no_diagnostics')} />
        : <div className="grid md:grid-cols-2 gap-3">
            {data.diagnostics.map((d) => (
              <div key={d.id}
                onClick={() => nav(`/farmer/diagnostic/${d.id}`)}
                className="card-padded relative group cursor-pointer hover:shadow-card transition-shadow">
                {/* Actions (PDF + Supprimer) */}
                <div className="absolute top-3 right-3 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button onClick={(e) => { e.stopPropagation(); downloadPdf('diagnostics', d.id) }}
                          className="p-1.5 rounded hover:bg-olive-50" title={t('history.download_pdf')}>
                    <Download className="w-4 h-4 text-olive-700" />
                  </button>
                  <button onClick={(e) => { e.stopPropagation(); deleteDiag(d.id) }}
                          className="p-1.5 rounded hover:bg-terra-50" title={t('common.delete')}>
                    <Trash2 className="w-4 h-4 text-terra-600" />
                  </button>
                </div>

                <div className="flex items-center justify-between mb-2 pr-16">
                  <span className={`badge ${
                    d.plan_type === 'standard' ? 'bg-olive-100 text-olive-800'
                    : d.plan_type === 'improved' ? 'bg-terra-100 text-terra-800'
                    : 'bg-cream-200 text-ink-800'
                  }`}>{d.plan_type}</span>
                  <span className="text-xs text-ink-500">#{d.id}</span>
                </div>
                <div className="font-display text-2xl mb-1">{d.score_global}/100</div>
                <div className="text-sm text-ink-700 mb-2">{d.label}</div>
                <div className="text-xs text-ink-500 space-y-1">
                  {(d.parcelle_nom || d.parcelle_id) && (
                    <div className="flex items-center gap-1 text-olive-700 font-medium">
                      <MapPin className="w-3 h-3" /> {d.parcelle_nom || t('history.col_parcelle') + ` #${d.parcelle_id}`}
                    </div>
                  )}
                  <div className="flex items-center gap-1">
                    <MapPin className="w-3 h-3" /> {d.latitude?.toFixed(3)}, {d.longitude?.toFixed(3)}
                  </div>
                  <div className="flex items-center gap-1">
                    <Calendar className="w-3 h-3" /> {new Date(d.created_at).toLocaleString(locale)}
                  </div>
                </div>
                <div className="mt-3 pt-2 border-t border-cream-200 flex items-center gap-1 text-xs text-olive-700">
                  <Eye className="w-3.5 h-3.5" /> {t('farmer.view_full_report')}
                </div>
              </div>
            ))}
          </div>
      )}

      {tab === 'predictions' && (
        data.predictions?.length === 0 ? <Empty msg={t('farmer.no_predictions')} />
        : <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-cream-100">
                <tr>
                  <th className="text-left p-3 font-medium">{t('history.col_parcelle')}</th>
                  <th className="text-left p-3 font-medium">{t('history.col_yield')}</th>
                  <th className="text-left p-3 font-medium">{t('history.col_quality')}</th>
                  <th className="text-left p-3 font-medium">{t('history.col_risk')}</th>
                  <th className="text-left p-3 font-medium">{t('history.col_date')}</th>
                  <th className="text-right p-3 font-medium">{t('history.col_actions')}</th>
                </tr>
              </thead>
              <tbody>
                {data.predictions.map((p) => (
                  <tr key={p.id}
                    onClick={() => nav(`/farmer/prediction/${p.id}`)}
                    className="border-t border-cream-300 hover:bg-cream-50 cursor-pointer">
                    <td className="p-3">{p.parcelle_nom || (p.parcelle_id ? `#${p.parcelle_id}` : '—')}</td>
                    <td className="p-3 font-mono">{p.rendement?.toFixed(1)} q/ha</td>
                    <td className="p-3 font-mono">{p.qualite != null ? p.qualite.toFixed(0) : '—'}/100</td>
                    <td className="p-3">
                      <span className={`badge ${
                        p.risk_level === 'Faible' ? 'bg-olive-100 text-olive-900'
                        : p.risk_level === 'Moyen' ? 'bg-cream-200'
                        : 'bg-terra-100 text-terra-900'
                      }`}>{p.risk_level}</span>
                    </td>
                    <td className="p-3 text-xs">{new Date(p.created_at).toLocaleString(locale)}</td>
                    <td className="p-3 text-right whitespace-nowrap">
                      <button onClick={(e) => { e.stopPropagation(); nav(`/farmer/prediction/${p.id}`) }}
                              className="p-1.5 rounded hover:bg-olive-50" title={t('history.see_detail')}>
                        <Eye className="w-4 h-4 text-olive-700" />
                      </button>
                      <button onClick={(e) => { e.stopPropagation(); downloadPdf('predictions', p.id) }}
                              className="p-1.5 rounded hover:bg-olive-50" title={t('history.download_pdf')}>
                        <Download className="w-4 h-4 text-olive-700" />
                      </button>
                      <button onClick={(e) => { e.stopPropagation(); deletePred(p.id) }}
                              className="p-1.5 rounded hover:bg-terra-50" title={t('common.delete')}>
                        <Trash2 className="w-4 h-4 text-terra-600" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
      )}

      {/* Modal de confirmation "Tout effacer" */}
      {confirmAll && (
        <div className="fixed inset-0 bg-ink-950/40 flex items-center justify-center p-4 z-50">
          <div className="card-padded max-w-md w-full">
            <div className="flex justify-between items-center mb-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-terra-600" />
                <h2 className="font-display text-xl">{t('history.clear_all_q')}</h2>
              </div>
              <button onClick={() => setConfirmAll(false)}><X className="w-5 h-5" /></button>
            </div>
            <div className="text-sm text-ink-700 mb-4 leading-relaxed">
              {t('history.clear_all_intro')}
              <ul className="mt-2 ml-4 list-disc text-sm">
                <li>{t('history.clear_all_diag', { count: data.diagnostics?.length || 0 })}</li>
                <li>{t('history.clear_all_pred', { count: data.predictions?.length || 0 })}</li>
              </ul>
            </div>
            <p className="text-xs text-terra-700 bg-terra-50 p-2 rounded mb-4">
              {t('history.clear_all_warning')}
            </p>
            <div className="flex gap-2">
              <button onClick={deleteAll} className="btn-terra flex-1">
                <Trash2 className="w-4 h-4" /> {t('history.confirm_deletion')}
              </button>
              <button onClick={() => setConfirmAll(false)} className="btn-ghost">
                {t('common.cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function TabBtn({ active, onClick, icon, label, count }) {
  return (
    <button onClick={onClick}
            className={`px-4 py-2 rounded-md text-sm font-medium flex items-center gap-2 ${
              active ? 'bg-olive-700 text-white' : 'bg-cream-200 text-ink-700 hover:bg-cream-300'
            }`}>
      {icon}{label} <span className={`badge ${active ? 'bg-olive-900' : 'bg-white'}`}>{count}</span>
    </button>
  )
}

function Empty({ msg }) {
  return (
    <div className="card-padded text-center py-12">
      <AlertCircle className="w-10 h-10 mx-auto text-ink-300 mb-2" />
      <p className="text-sm text-ink-600">{msg}</p>
    </div>
  )
}
