import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { ArrowLeft, Play, Loader2 } from 'lucide-react'
import PageHeader from '../../../components/common/PageHeader'
import { researchApi } from '../../../api/research'
import { useToast } from '../../../store/toast'
import { useTranslation } from 'react-i18next'

export default function AnalysisGge() {
  const { t } = useTranslation()
  const nav = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()

  const [datasets, setDatasets] = useState([])
  const [datasetId, setDatasetId] = useState(params.get('dataset') || '')
  const [traits, setTraits] = useState([])
  const [trait, setTrait] = useState('')
  const [centering, setCentering] = useState('env')
  const [running, setRunning] = useState(false)

  useEffect(() => { researchApi.listDatasets().then(({ data }) => setDatasets(data)) }, [])

  useEffect(() => {
    if (!datasetId) return
    researchApi.getDataset(datasetId).then(({ data }) => {
      const tcols = data.schema_map?.trait_cols || []
      setTraits(tcols); setTrait(tcols[0] || '')
    })
  }, [datasetId])

  async function handleRun() {
    if (!datasetId || !trait) return toast.error(t('researcher.runform.pick_dataset_trait'))
    setRunning(true)
    try {
      const { data } = await researchApi.runGge({
        dataset_id: parseInt(datasetId),
        trait, n_components: 2, centering,
      })
      toast.success(t('researcher.runform.gge_done'))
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
      <PageHeader title={t('researcher.runform.gge_title')} subtitle="Genotype + Genotype × Environment" />

      <div className="card-padded mt-6 space-y-5">
        <div>
          <label className="block text-sm font-medium mb-1">{t('researcher.runform.dataset')}</label>
          <select value={datasetId} onChange={(e) => setDatasetId(e.target.value)} className="input w-full">
            <option value="">{t('researcher.compare.select_ph')}</option>
            {datasets.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">{t('researcher.runform.trait')}</label>
          <select value={trait} onChange={(e) => setTrait(e.target.value)} className="input w-full" disabled={!datasetId}>
            <option value="">{t('researcher.compare.select_ph')}</option>
            {traits.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">{t('researcher.runform.centering')}</label>
          <select value={centering} onChange={(e) => setCentering(e.target.value)} className="input w-full">
            <option value="env">{t('researcher.runform.center_env')}</option>
            <option value="double">{t('researcher.runform.center_double')}</option>
          </select>
        </div>

        <div className="bg-purple-50 text-purple-900 text-xs p-3 rounded">
          {t('researcher.runform.gge_info')}
        </div>

        <div className="flex justify-end">
          <button onClick={handleRun} disabled={running || !datasetId || !trait} className="btn-primary flex items-center gap-2 disabled:opacity-50">
            {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            {t('researcher.runform.run_short')}
          </button>
        </div>
      </div>
    </div>
  )
}
