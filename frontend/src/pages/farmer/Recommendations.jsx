import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import api from '../../api/client'
import { useToast } from '../../store/toast'
import PageHeader from '../../components/common/PageHeader'
import {
  Loader2, FileText, Download, Eye, Trash2, MessageSquare,
  Calendar, Crown,
} from 'lucide-react'

export default function FarmerRecommendations() {
  const toast = useToast()
  const { t, i18n } = useTranslation()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)

  const locale = 'fr-FR'

  function load() {
    setLoading(true)
    api.get('/api/farmer/recommendations')
      .then(({ data }) => setItems(data || []))
      .catch(() => setItems([]))
      .finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [])

  async function previewPdf(id) {
    try {
      const res = await api.get(`/api/farmer/recommendations/${id}/pdf`,
                                { responseType: 'blob' })
      const url = URL.createObjectURL(res.data)
      window.open(url, '_blank')
      setTimeout(() => URL.revokeObjectURL(url), 30000)
    } catch {
      toast.error(t('common.error'))
    }
  }

  async function downloadPdf(id, filename) {
    try {
      const res = await api.get(`/api/farmer/recommendations/${id}/pdf`,
                                { responseType: 'blob' })
      const url = URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = url; a.download = filename || `recommandation_${id}.pdf`; a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      toast.error(t('common.error'))
    }
  }

  async function deleteReco(id) {
    if (!confirm(t('common.confirm') + ' ?')) return
    try {
      await api.delete(`/api/farmer/recommendations/${id}`)
      toast.success(t('common.delete') + ' ✓')
      load()
    } catch (e) {
      toast.error(e.response?.data?.detail || t('common.error'))
    }
  }

  if (loading) {
    return <div className="text-center py-20"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>
  }

  return (
    <div className="fade-in max-w-5xl">
      <PageHeader
        title={t('farmer.recommendations')}
        subtitle={t('farmer.recommendations_subtitle')}
      />

      {items.length === 0 ? (
        <div className="card-padded text-center py-16">
          <MessageSquare className="w-12 h-12 mx-auto text-ink-300 mb-3" />
          <h3 className="font-display text-lg mb-2">{t('farmer.no_recommendations')}</h3>
          <p className="text-sm text-ink-600 max-w-md mx-auto">
            {t('farmer.no_recommendations_hint')}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map(r => (
            <div key={r.id} className="card-padded">
              <div className="flex flex-wrap items-start justify-between gap-3 mb-2">
                <div className="flex-1 min-w-[200px]">
                  <h3 className="font-display text-lg flex items-center gap-2">
                    <FileText className="w-5 h-5 text-olive-700" />
                    {r.title}
                  </h3>
                  <div className="text-xs text-ink-500 mt-1 flex items-center gap-3 flex-wrap">
                    <span className="flex items-center gap-1">
                      <Crown className="w-3 h-3" />
                      {r.sender?.full_name || 'Agripredict'}
                    </span>
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {new Date(r.created_at).toLocaleString(locale)}
                    </span>
                    <span>{r.size_kb} KB</span>
                  </div>
                </div>
                <div className="flex gap-1">
                  <button onClick={() => previewPdf(r.id)}
                    className="btn-outline text-xs" title={t('common.view')}>
                    <Eye className="w-4 h-4" /> {t('common.view')}
                  </button>
                  <button onClick={() => downloadPdf(r.id, r.filename)}
                    className="btn-primary text-xs" title={t('common.download')}>
                    <Download className="w-4 h-4" /> {t('common.download')}
                  </button>
                  <button onClick={() => deleteReco(r.id)}
                    className="btn-ghost text-xs text-terra-700 hover:bg-terra-50"
                    title={t('common.delete')}>
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {r.description && (
                <p className="text-sm text-ink-700 mt-3 pt-3 border-t border-cream-200">
                  {r.description}
                </p>
              )}

              <div className="text-xs text-ink-400 mt-2 font-mono">
                {r.filename}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
