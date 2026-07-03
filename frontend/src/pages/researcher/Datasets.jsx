import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Trash2, Database } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import { researchApi } from '../../api/research'
import { useToast } from '../../store/toast'
import { useTranslation } from 'react-i18next'

export default function Datasets() {
  const { t } = useTranslation()
  const [datasets, setDatasets] = useState([])
  const [loading, setLoading] = useState(true)
  const toast = useToast()

  function reload() {
    setLoading(true)
    researchApi.listDatasets()
      .then(({ data }) => setDatasets(data))
      .catch(() => toast.error(t('researcher.datasets.load_error')))
      .finally(() => setLoading(false))
  }
  useEffect(reload, [])

  async function handleDelete(id) {
    if (!confirm(t('researcher.datasets.confirm_delete'))) return
    try {
      await researchApi.deleteDataset(id)
      toast.success(t('researcher.datasets.deleted'))
      reload()
    } catch (e) {
      toast.error(t('researcher.datasets.delete_error'))
    }
  }

  return (
    <div className="fade-in">
      <PageHeader
        title={t('researcher.datasets.title')}
        subtitle={t('researcher.datasets.subtitle')}
        actions={
          <Link to="/researcher/datasets/upload" className="btn-primary text-sm flex items-center gap-2">
            <Plus className="w-4 h-4" /> {t('researcher.datasets.upload_csv')}
          </Link>
        }
      />

      {loading
        ? <p className="text-sm text-ink-500 mt-6">{t('researcher.datasets.loading')}</p>
        : datasets.length === 0
          ? (
            <div className="card-padded text-center mt-6">
              <Database className="w-12 h-12 mx-auto text-ink-300 mb-3" />
              <p className="text-ink-600">{t('researcher.datasets.empty')}</p>
              <Link to="/researcher/datasets/upload" className="btn-primary mt-4 inline-block">
                {t('researcher.datasets.upload_first')}
              </Link>
            </div>
          )
          : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
              {datasets.map(d => (
                <div key={d.id} className="card-padded hover:shadow-lg transition">
                  <div className="flex justify-between items-start">
                    <Link to={`/researcher/datasets/${d.id}`} className="block min-w-0 flex-1">
                      <h3 className="font-display text-lg truncate">{d.name}</h3>
                      {d.description && (
                        <p className="text-sm text-ink-600 mt-1 line-clamp-2">{d.description}</p>
                      )}
                      <div className="flex flex-wrap gap-2 mt-3 text-xs">
                        <span className="px-2 py-0.5 bg-ink-100 rounded">{t('researcher.datasets.rows', { n: d.n_rows })}</span>
                        <span className="px-2 py-0.5 bg-green-100 rounded">{t('researcher.datasets.genotypes', { n: d.n_genotypes })}</span>
                        <span className="px-2 py-0.5 bg-blue-100 rounded">{t('researcher.datasets.environments', { n: d.n_environments })}</span>
                        {d.n_years > 0 && (
                          <span className="px-2 py-0.5 bg-amber-100 rounded">{t('researcher.datasets.years', { n: d.n_years })}</span>
                        )}
                      </div>
                      <p className="text-xs text-ink-500 mt-2">
                        {t('researcher.datasets.uploaded_on', { date: new Date(d.created_at).toLocaleDateString() })}
                      </p>
                    </Link>
                    <button
                      onClick={() => handleDelete(d.id)}
                      className="p-2 text-red-600 hover:bg-red-50 rounded"
                      title={t('researcher.datasets.delete')}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
    </div>
  )
}
