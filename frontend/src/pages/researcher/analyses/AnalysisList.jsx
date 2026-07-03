import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Trash2, BarChart3, Layers3 } from 'lucide-react'
import PageHeader from '../../../components/common/PageHeader'
import { researchApi } from '../../../api/research'
import { useToast } from '../../../store/toast'
import { useTranslation } from 'react-i18next'

export default function AnalysisList() {
  const { t } = useTranslation()
  const toast = useToast()
  const [analyses, setAnalyses] = useState([])
  const [loading, setLoading] = useState(true)
  const [methodFilter, setMethodFilter] = useState('')

  function reload() {
    setLoading(true)
    const params = methodFilter ? { method: methodFilter } : {}
    researchApi.listAnalyses(params)
      .then(({ data }) => setAnalyses(data))
      .catch(() => toast.error(t('researcher.datasets.load_error')))
      .finally(() => setLoading(false))
  }
  useEffect(reload, [methodFilter])

  async function handleDelete(id) {
    if (!confirm(t('researcher.analyses.confirm_delete'))) return
    try {
      await researchApi.deleteAnalysis(id)
      toast.success(t('researcher.analyses.deleted')); reload()
    } catch { toast.error(t('common.error')) }
  }

  const colors = {
    AMMI:   'bg-green-100 text-green-800',
    AMMI3W: 'bg-amber-100 text-amber-800',
    GGE:    'bg-purple-100 text-purple-800',
    PCA:    'bg-blue-100 text-blue-800',
  }

  // URL de détail selon la méthode (3-way a son propre router)
  function detailUrl(a) {
    return a.method === 'AMMI3W'
      ? `/researcher/analyses/3way/${a.id}`
      : `/researcher/analyses/${a.id}`
  }

  return (
    <div className="fade-in">
      <PageHeader
        title={t('researcher.analyses.title')}
        subtitle={t('researcher.analyses.subtitle')}
        actions={
          <div className="flex gap-2 flex-wrap">
            <Link to="/researcher/analyses/new/ammi" className="btn-primary text-sm flex items-center gap-1">
              <Plus className="w-4 h-4" /> AMMI
            </Link>
            <Link to="/researcher/analyses/new/gge" className="btn-ghost text-sm">+ GGE</Link>
            <Link to="/researcher/analyses/new/pca" className="btn-ghost text-sm">+ PCA</Link>
            <Link
              to="/researcher/analyses/new/ammi3way"
              className="text-sm flex items-center gap-1 px-3 py-1.5 rounded-md
                         bg-amber-600 hover:bg-amber-700 text-white font-medium"
              title={t('researcher.analyses.ammi3way_tip')}
            >
              <Layers3 className="w-4 h-4" /> AMMI 3-way
            </Link>
          </div>
        }
      />

      <div className="flex gap-2 mt-4 flex-wrap">
        {['', 'AMMI', 'GGE', 'PCA', 'AMMI3W'].map(m => (
          <button key={m || 'all'}
                  onClick={() => setMethodFilter(m)}
                  className={`px-3 py-1 rounded-full text-sm border ${
                    methodFilter === m ? 'bg-ink-800 text-white border-ink-800' : 'bg-white border-ink-300'
                  }`}>
            {m === 'AMMI3W' ? 'AMMI 3-way' : (m || t('researcher.analyses.filter_all'))}
          </button>
        ))}
      </div>

      {loading
        ? <p className="text-sm text-ink-500 mt-6">{t('researcher.datasets.loading')}</p>
        : analyses.length === 0
          ? (
            <div className="card-padded text-center mt-6">
              <BarChart3 className="w-12 h-12 mx-auto text-ink-300 mb-3" />
              <p className="text-ink-600">{t('researcher.analyses.empty')}</p>
            </div>
          )
          : (
            <div className="card-padded mt-6 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-ink-200 text-left">
                    <th className="py-2 pr-4 font-semibold">{t('researcher.analyses.th_method')}</th>
                    <th className="py-2 pr-4 font-semibold">{t('researcher.analyses.th_trait')}</th>
                    <th className="py-2 pr-4 font-semibold">{t('researcher.analyses.th_notes')}</th>
                    <th className="py-2 pr-4 font-semibold">{t('researcher.analyses.th_date')}</th>
                    <th className="py-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {analyses.map(a => (
                    <tr key={a.id} className="border-b border-ink-100 hover:bg-ink-50">
                      <td className="py-2 pr-4">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${colors[a.method] || 'bg-ink-100'}`}>
                          {a.method}
                        </span>
                      </td>
                      <td className="py-2 pr-4">
                        <Link to={detailUrl(a)} className="font-medium hover:underline">
                          {a.trait}
                        </Link>
                      </td>
                      <td className="py-2 pr-4 text-ink-600 max-w-xs truncate">{a.notes || '—'}</td>
                      <td className="py-2 pr-4 text-ink-500">{new Date(a.created_at).toLocaleDateString()}</td>
                      <td className="py-2 text-right">
                        <button onClick={() => handleDelete(a.id)} className="p-1 text-red-600 hover:bg-red-50 rounded">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
    </div>
  )
}
