import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { ArrowLeft, Play, Loader2, Layers3, AlertTriangle } from 'lucide-react'
import PageHeader from '../../../components/common/PageHeader'
import { researchApi } from '../../../api/research'
import api from '../../../api/client'
import { useToast } from '../../../store/toast'
import { useTranslation } from 'react-i18next'

/**
 * Formulaire de lancement d'une analyse AMMI 3-way (G × E × M).
 * Nécessite que le dataset ait genotype_col, env_col ET management_col définis.
 */
export default function AnalysisAmmi3Way() {
  const { t } = useTranslation()
  const nav = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()

  const [datasets, setDatasets] = useState([])
  const [datasetId, setDatasetId] = useState(params.get('dataset') || '')
  const [currentDs, setCurrentDs] = useState(null)
  const [traits, setTraits] = useState([])
  const [trait, setTrait] = useState('')
  const [nComponents, setNComponents] = useState(2)
  const [notes, setNotes] = useState('')
  const [running, setRunning] = useState(false)

  useEffect(() => {
    researchApi.listDatasets().then(({ data }) => setDatasets(data))
  }, [])

  useEffect(() => {
    if (!datasetId) {
      setCurrentDs(null); setTraits([]); setTrait('')
      return
    }
    researchApi.getDataset(datasetId).then(({ data }) => {
      setCurrentDs(data)
      const tcols = data.schema_map?.trait_cols || []
      setTraits(tcols)
      setTrait(tcols[0] || '')
    })
  }, [datasetId])

  // Vérifier que le dataset a bien les 3 colonnes G/E/M
  const hasAllCols = currentDs && currentDs.schema_map
    && currentDs.schema_map.genotype_col
    && currentDs.schema_map.env_col
    && currentDs.schema_map.management_col

  async function handleRun() {
    if (!datasetId || !trait) {
      toast.error(t('researcher.runform.pick_dataset_trait'))
      return
    }
    if (!hasAllCols) {
      toast.error(t('researcher.ammi3w.need_gem'))
      return
    }
    setRunning(true)
    try {
      // Endpoint dédié 3-way
      const { data } = await api.post('/api/research/analyses/ammi3way', {
        dataset_id: parseInt(datasetId),
        trait,
        n_components: nComponents,
        notes: notes || null,
      })
      toast.success(t('researcher.ammi3w.done'))
      nav(`/researcher/analyses/3way/${data.id}`)
    } catch (e) {
      toast.error(e.response?.data?.detail || t('researcher.runform.run_error'))
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="fade-in max-w-3xl">
      <Link to="/researcher/analyses" className="text-sm text-ink-600 hover:underline flex items-center gap-1 mb-3">
        <ArrowLeft className="w-4 h-4" /> {t('researcher.adetail.back')}
      </Link>

      <div className="flex items-center gap-3 mb-2">
        <Layers3 className="w-7 h-7 text-amber-700" />
        <h1 className="font-display text-2xl">{t('researcher.ammi3w.title')}</h1>
      </div>
      <p className="text-sm text-ink-600 mb-6">
        {t('researcher.ammi3w.subtitle')}
      </p>

      <div className="card-padded space-y-5">
        {/* Sélection dataset */}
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

        {/* Avertissement si M manque */}
        {currentDs && !hasAllCols && (
          <div className="bg-amber-50 border border-amber-200 text-amber-900 text-sm p-3 rounded flex gap-2">
            <AlertTriangle className="w-5 h-5 flex-shrink-0" />
            <div>
              <p className="font-medium">{t('researcher.ammi3w.incomplete_title')}</p>
              <p className="text-xs mt-1">
                {t('researcher.ammi3w.incomplete_hint')}
              </p>
              <ul className="list-disc list-inside text-xs mt-1">
                <li>{t('researcher.ammi3w.col_geno')} : <strong>{currentDs.schema_map?.genotype_col || t('researcher.ammi3w.missing')}</strong></li>
                <li>{t('researcher.ammi3w.col_env')} : <strong>{currentDs.schema_map?.env_col || t('researcher.ammi3w.missing')}</strong></li>
                <li>{t('researcher.ammi3w.col_mgmt')} : <strong>{currentDs.schema_map?.management_col || t('researcher.ammi3w.missing')}</strong></li>
              </ul>
              <Link
                to={`/researcher/datasets/${datasetId}`}
                className="text-xs underline mt-2 inline-block"
              >
                {t('researcher.ammi3w.configure_link')}
              </Link>
            </div>
          </div>
        )}

        {/* Caractère */}
        <div>
          <label className="block text-sm font-medium mb-1">{t('researcher.runform.trait_full')}</label>
          <select value={trait} onChange={(e) => setTrait(e.target.value)}
            className="input w-full" disabled={!datasetId}>
            <option value="">{t('researcher.compare.select_ph')}</option>
            {traits.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">{t('researcher.runform.ipc_label')}</label>
          <input type="number" min={1} max={5}
            value={nComponents}
            onChange={(e) => setNComponents(parseInt(e.target.value) || 2)}
            className="input w-32" />
          <p className="text-xs text-ink-500 mt-1">{t('researcher.runform.ipc_hint')}</p>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">{t('researcher.runform.notes')}</label>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)}
            placeholder={t('researcher.ammi3w.notes_ph')}
            className="input w-full min-h-[60px]" />
        </div>

        <div className="bg-amber-50 text-amber-900 text-xs p-3 rounded space-y-2">
          <p>
            <strong>{t('researcher.ammi3w.info_title')}</strong>
          </p>
          <ul className="list-disc list-inside space-y-1">
            <li>{t('researcher.ammi3w.info1')}</li>
            <li>{t('researcher.ammi3w.info2')}</li>
            <li>{t('researcher.ammi3w.info3')}</li>
            <li>{t('researcher.ammi3w.info4')}</li>
            <li>{t('researcher.ammi3w.info5')}</li>
          </ul>
        </div>

        <div className="flex justify-end">
          <button
            onClick={handleRun}
            disabled={running || !datasetId || !trait || !hasAllCols}
            className="btn-primary flex items-center gap-2 disabled:opacity-50"
          >
            {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            {t('researcher.ammi3w.run')}
          </button>
        </div>
      </div>
    </div>
  )
}
