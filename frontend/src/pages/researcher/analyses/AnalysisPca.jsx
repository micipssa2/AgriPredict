import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { ArrowLeft, Play, Loader2 } from 'lucide-react'
import PageHeader from '../../../components/common/PageHeader'
import { researchApi } from '../../../api/research'
import { useToast } from '../../../store/toast'
import { useTranslation } from 'react-i18next'

export default function AnalysisPca() {
  const { t } = useTranslation()
  const nav = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()

  const [datasets, setDatasets] = useState([])
  const [datasetId, setDatasetId] = useState(params.get('dataset') || '')
  const [availableTraits, setAvailableTraits] = useState([])
  const [selectedTraits, setSelectedTraits] = useState([])
  const [scope, setScope] = useState('genotype')
  const [running, setRunning] = useState(false)

  useEffect(() => { researchApi.listDatasets().then(({ data }) => setDatasets(data)) }, [])

  useEffect(() => {
    if (!datasetId) return
    researchApi.getDataset(datasetId).then(({ data }) => {
      const tcols = data.schema_map?.trait_cols || []
      setAvailableTraits(tcols)
      setSelectedTraits(tcols.slice(0, Math.min(tcols.length, 5)))
    })
  }, [datasetId])

  function toggleTrait(t) {
    setSelectedTraits(selectedTraits.includes(t)
      ? selectedTraits.filter(x => x !== t)
      : [...selectedTraits, t])
  }

  async function handleRun() {
    if (!datasetId) return toast.error(t('researcher.runform.pick_dataset'))
    if (selectedTraits.length < 2) return toast.error(t('researcher.runform.need_2_traits'))
    setRunning(true)
    try {
      const { data } = await researchApi.runPca({
        dataset_id: parseInt(datasetId), scope,
        traits: selectedTraits, n_components: 2,
      })
      toast.success(t('researcher.runform.pca_done'))
      nav(`/researcher/analyses/${data.id}`)
    } catch (e) {
      toast.error(e.response?.data?.detail || t('common.error'))
    } finally { setRunning(false) }
  }

  return (
    <div className="fade-in max-w-3xl">
      <Link to="/researcher/analyses" className="text-sm text-ink-600 hover:underline flex items-center gap-1 mb-3">
        <ArrowLeft className="w-4 h-4" /> {t('common.back')}
      </Link>
      <PageHeader title={t('researcher.runform.pca_title')} subtitle={t('researcher.runform.pca_subtitle')} />

      <div className="card-padded mt-6 space-y-5">
        <div>
          <label className="block text-sm font-medium mb-1">{t('researcher.runform.dataset')}</label>
          <select value={datasetId} onChange={(e) => setDatasetId(e.target.value)} className="input w-full">
            <option value="">{t('researcher.compare.select_ph')}</option>
            {datasets.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">{t('researcher.runform.profiles_by')}</label>
          <select value={scope} onChange={(e) => setScope(e.target.value)} className="input w-full">
            <option value="genotype">{t('researcher.runform.genotype')}</option>
            <option value="environment">{t('researcher.runform.environment')}</option>
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">{t('researcher.runform.traits_include')}</label>
          <div className="flex flex-wrap gap-2">
            {availableTraits.map(t => {
              const sel = selectedTraits.includes(t)
              return (
                <button key={t} onClick={() => toggleTrait(t)}
                        className={`px-3 py-1 rounded-full text-sm border transition ${
                          sel ? 'bg-green-600 text-white border-green-700' : 'bg-white border-ink-300 hover:border-ink-500'
                        }`}>
                  {t}
                </button>
              )
            })}
          </div>
        </div>

        <div className="bg-blue-50 text-blue-900 text-xs p-3 rounded">
          {t('researcher.runform.pca_info')}
        </div>

        <div className="flex justify-end">
          <button onClick={handleRun} disabled={running || !datasetId || selectedTraits.length < 2}
                  className="btn-primary flex items-center gap-2 disabled:opacity-50">
            {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            {t('researcher.runform.run_short')}
          </button>
        </div>
      </div>
    </div>
  )
}
