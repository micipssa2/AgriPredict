import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { ArrowLeft, Play, Loader2 } from 'lucide-react'
import PageHeader from '../../../components/common/PageHeader'
import { researchApi } from '../../../api/research'
import { useToast } from '../../../store/toast'
import { useTranslation } from 'react-i18next'

export default function AnalysisAmmi() {
  const { t } = useTranslation()
  const nav = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()

  const [datasets, setDatasets] = useState([])
  const [datasetId, setDatasetId] = useState(params.get('dataset') || '')
  const [traits, setTraits] = useState([])
  const [trait, setTrait] = useState('')
  const [nComponents, setNComponents] = useState(2)
  const [notes, setNotes] = useState('')
  const [running, setRunning] = useState(false)

  // Charger la liste des datasets
  useEffect(() => {
    researchApi.listDatasets().then(({ data }) => setDatasets(data))
  }, [])

  // Quand un dataset est sélectionné → recharger ses traits
  useEffect(() => {
    if (!datasetId) { setTraits([]); setTrait(''); return }
    researchApi.getDataset(datasetId).then(({ data }) => {
      const tcols = data.schema_map?.trait_cols || []
      setTraits(tcols)
      setTrait(tcols[0] || '')
    })
  }, [datasetId])

  async function handleRun() {
    if (!datasetId || !trait) {
      toast.error(t('researcher.runform.pick_dataset_trait'))
      return
    }
    setRunning(true)
    try {
      const { data } = await researchApi.runAmmi({
        dataset_id: parseInt(datasetId),
        trait,
        n_components: nComponents,
        notes: notes || null,
      })
      toast.success(t('researcher.runform.ammi_done'))
      nav(`/researcher/analyses/${data.id}`)
    } catch (e) {
      toast.error(e.response?.data?.detail || t('researcher.runform.run_error'))
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="fade-in max-w-3xl">
      <Link to="/researcher/analyses" className="text-sm text-ink-600 hover:underline flex items-center gap-1 mb-3">
        <ArrowLeft className="w-4 h-4" /> {t('common.back')}
      </Link>
      <PageHeader
        title={t('researcher.runform.ammi_title')}
        subtitle="Additive Main effects and Multiplicative Interaction"
      />

      <div className="card-padded mt-6 space-y-5">
        <div>
          <label className="block text-sm font-medium mb-1">{t('researcher.runform.dataset')}</label>
          <select value={datasetId} onChange={(e) => setDatasetId(e.target.value)} className="input w-full">
            <option value="">{t('researcher.compare.select_ph')}</option>
            {datasets.map(d => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.n_genotypes}G × {d.n_environments}E)
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">{t('researcher.runform.trait_full')}</label>
          <select value={trait} onChange={(e) => setTrait(e.target.value)} className="input w-full" disabled={!datasetId}>
            <option value="">{t('researcher.compare.select_ph')}</option>
            {traits.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
          {datasetId && traits.length === 0 && (
            <p className="text-xs text-amber-700 mt-1">
              {t('researcher.runform.no_traits')} <Link to={`/researcher/datasets/${datasetId}`} className="underline">{t('researcher.runform.configure_schema')}</Link>.
            </p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">{t('researcher.runform.ipc_label')}</label>
          <input
            type="number"
            min={1} max={5}
            value={nComponents}
            onChange={(e) => setNComponents(parseInt(e.target.value) || 2)}
            className="input w-32"
          />
          <p className="text-xs text-ink-500 mt-1">{t('researcher.runform.ipc_hint')}</p>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">{t('researcher.runform.notes')}</label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t('researcher.runform.notes_ph')}
            className="input w-full min-h-[60px]"
          />
        </div>

        <div className="bg-blue-50 text-blue-900 text-xs p-3 rounded">
          {t('researcher.runform.ammi_info')}
        </div>

        <div className="flex justify-end">
          <button onClick={handleRun} disabled={running || !datasetId || !trait}
                  className="btn-primary flex items-center gap-2 disabled:opacity-50">
            {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            {t('researcher.runform.run')}
          </button>
        </div>
      </div>
    </div>
  )
}
