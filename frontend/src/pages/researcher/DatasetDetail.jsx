import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import {
  ArrowLeft, BarChart3, Network, Cpu, Save, Loader2,
  Activity, AlertTriangle, Play, Layers3,
} from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import PlotlyChart from '../../components/research/PlotlyChart'
import { researchApi } from '../../api/research'
import { useToast } from '../../store/toast'
import { useTranslation } from 'react-i18next'

export default function DatasetDetail() {
  const { t } = useTranslation()
  const { id } = useParams()
  const toast = useToast()

  const [ds, setDs] = useState(null)
  const [loading, setLoading] = useState(true)
  const [schema, setSchema] = useState(null)
  const [saving, setSaving] = useState(false)

  // NEW : analyses G×E sur ce dataset
  const [gxe, setGxe] = useState(null)
  const [gxeLoading, setGxeLoading] = useState(false)
  const [trait, setTrait] = useState('')
  const [qTrait, setQTrait] = useState('')

  useEffect(() => {
    researchApi.getDataset(id)
      .then(({ data }) => { setDs(data); setSchema(data.schema_map) })
      .catch(() => toast.error(t('researcher.dsdetail.not_found')))
      .finally(() => setLoading(false))
  }, [id])

  // initialiser le trait par défaut quand le schéma est chargé
  useEffect(() => {
    if (schema?.trait_cols?.length && !trait) {
      setTrait(schema.trait_cols[0])
    }
  }, [schema, trait])

  async function runGxe() {
    if (!trait) {
      toast.error(t('researcher.dsdetail.pick_trait'))
      return
    }
    setGxeLoading(true)
    try {
      const { data } = await researchApi.datasetGxe(id, { trait, qTrait: qTrait || null })
      setGxe(data)
    } catch (e) {
      toast.error(e.response?.data?.detail || t('researcher.dsdetail.analysis_failed'))
    } finally {
      setGxeLoading(false)
    }
  }

  async function saveSchema() {
    setSaving(true)
    try {
      const { data } = await researchApi.updateSchema(id, schema)
      setDs(data); setSchema(data.schema_map)
      toast.success(t('researcher.dsdetail.schema_saved'))
    } catch (e) {
      toast.error(e.response?.data?.detail || t('common.error'))
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <p className="text-sm text-ink-500 p-6">{t('researcher.datasets.loading')}</p>
  if (!ds) return null

  const allCols = (ds.columns_meta || []).map(c => c.name)
  const numCols = (ds.columns_meta || [])
                    .filter(c => c.dtype.startsWith('float') || c.dtype.startsWith('int'))
                    .map(c => c.name)

  return (
    <div className="fade-in">
      <Link to="/researcher/datasets" className="text-sm text-ink-600 hover:underline flex items-center gap-1 mb-3">
        <ArrowLeft className="w-4 h-4" /> {t('common.back')}
      </Link>

      <PageHeader
        title={ds.name}
        subtitle={ds.description || t('researcher.dsdetail.subtitle_fallback', { n: ds.n_rows, g: ds.n_genotypes, e: ds.n_environments })}
      />

      {/* Mapping colonnes */}
      <div className="card-padded mt-6">
        <h3 className="font-display text-lg mb-4">{t('researcher.dsdetail.mapping_title')}</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Field label={t('researcher.dsdetail.col_genotype')}>
            <select value={schema?.genotype_col || ''} onChange={(e) => setSchema({ ...schema, genotype_col: e.target.value })} className="input w-full">
              <option value="">{t('researcher.compare.select_ph')}</option>
              {allCols.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label={t('researcher.dsdetail.col_env')}>
            <select value={schema?.env_col || ''} onChange={(e) => setSchema({ ...schema, env_col: e.target.value })} className="input w-full">
              <option value="">{t('researcher.compare.select_ph')}</option>
              {allCols.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label={t('researcher.dsdetail.col_year')}>
            <select value={schema?.year_col || ''} onChange={(e) => setSchema({ ...schema, year_col: e.target.value })} className="input w-full">
              <option value="">{t('researcher.dsdetail.none_f')}</option>
              {allCols.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label={t('researcher.dsdetail.col_rep')}>
            <select value={schema?.rep_col || ''} onChange={(e) => setSchema({ ...schema, rep_col: e.target.value })} className="input w-full">
              <option value="">{t('researcher.dsdetail.none_f')}</option>
              {allCols.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
        </div>

        <div className="mt-4">
          <p className="text-sm font-medium mb-2">{t('researcher.dsdetail.traits_measured')}</p>
          <div className="flex flex-wrap gap-2">
            {numCols.map(c => {
              const sel = schema?.trait_cols?.includes(c)
              return (
                <button
                  key={c}
                  onClick={() => {
                    const list = schema?.trait_cols || []
                    const next = sel ? list.filter(x => x !== c) : [...list, c]
                    setSchema({ ...schema, trait_cols: next })
                  }}
                  className={`px-3 py-1 rounded-full text-sm border transition ${
                    sel ? 'bg-green-600 text-white border-green-700' : 'bg-white border-ink-300 hover:border-ink-500'
                  }`}
                >
                  {c}
                </button>
              )
            })}
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <button onClick={saveSchema} disabled={saving} className="btn-primary text-sm flex items-center gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {t('researcher.dsdetail.save_schema')}
          </button>
        </div>
      </div>

      {/* Lancer une analyse */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
        <AnalysisCard
          to={`/researcher/analyses/new/ammi?dataset=${ds.id}`}
          icon={<BarChart3 className="w-6 h-6 text-green-700"/>}
          title="AMMI"
          desc={t('researcher.dsdetail.card_ammi_desc')}
        />
        <AnalysisCard
          to={`/researcher/analyses/new/gge?dataset=${ds.id}`}
          icon={<Network className="w-6 h-6 text-purple-700"/>}
          title="GGE Biplot"
          desc={t('researcher.dsdetail.card_gge_desc')}
        />
        <AnalysisCard
          to={`/researcher/analyses/new/pca?dataset=${ds.id}`}
          icon={<Cpu className="w-6 h-6 text-blue-700"/>}
          title="PCA"
          desc={t('researcher.dsdetail.card_pca_desc')}
        />
        <AnalysisCard
          to={`/researcher/analyses/new/ammi3way?dataset=${ds.id}`}
          icon={<Layers3 className="w-6 h-6 text-amber-700"/>}
          title="AMMI 3-way"
          desc={t('researcher.dsdetail.card_3way_desc')}
          highlight
        />
      </div>

      {/* ═══════ NEW : Analyses G×E rapides (4 figures) ═══════ */}
      <div className="card-padded mt-6">
        <div className="flex items-center gap-2 mb-2">
          <Activity className="w-5 h-5 text-olive-700" />
          <h3 className="font-display text-lg">{t('researcher.dsdetail.quick_title')}</h3>
        </div>
        <p className="text-sm text-ink-600 mb-4">
          {t('researcher.dsdetail.quick_sub')}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
          <Field label={t('researcher.dsdetail.main_trait')}>
            <select
              value={trait}
              onChange={(e) => setTrait(e.target.value)}
              className="input w-full"
            >
              <option value="">{t('researcher.compare.select_ph')}</option>
              {(schema?.trait_cols || []).map(tc => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </Field>
          <Field label={t('researcher.dsdetail.quality_trait')}>
            <select
              value={qTrait}
              onChange={(e) => setQTrait(e.target.value)}
              className="input w-full"
            >
              <option value="">{t('researcher.dsdetail.none_m')}</option>
              {(schema?.trait_cols || []).filter(tc => tc !== trait).map(tc => (
                <option key={tc} value={tc}>{tc}</option>
              ))}
            </select>
          </Field>
          <div className="flex items-end">
            <button
              onClick={runGxe}
              disabled={gxeLoading || !trait}
              className="btn-primary text-sm flex items-center gap-2 w-full justify-center"
            >
              {gxeLoading
                ? <><Loader2 className="w-4 h-4 animate-spin"/> {t('researcher.dsdetail.computing')}</>
                : <><Play className="w-4 h-4"/> {t('researcher.dsdetail.run_4')}</>}
            </button>
          </div>
        </div>

        {gxe && (
          <>
            {/* Compteurs périmètre */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
              <MiniKpi label={t('researcher.dsdetail.kpi_obs')}    value={gxe.summary.n_obs} />
              <MiniKpi label={t('researcher.dsdetail.kpi_geno')}       value={gxe.summary.n_genotypes} />
              <MiniKpi label={t('researcher.dsdetail.kpi_env')}  value={gxe.summary.n_environments} />
              <MiniKpi label={t('researcher.dsdetail.kpi_mgmt')}     value={gxe.summary.n_managements}
                       hint={gxe.summary.has_management ? t('researcher.dsdetail.gem3') : t('researcher.dsdetail.ge2')} />
              <MiniKpi label={t('researcher.dsdetail.kpi_mean_yield')}  value={gxe.summary.rdt_moyen != null
                                                      ? gxe.summary.rdt_moyen.toFixed(2) : '—'} />
            </div>

            {/* Warnings */}
            {gxe.warnings?.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 mb-4">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 mt-0.5 flex-shrink-0"/>
                  <ul className="text-xs text-amber-900 list-disc list-inside space-y-0.5">
                    {gxe.warnings.map((w, i) => <li key={i}>{w}</li>)}
                  </ul>
                </div>
              </div>
            )}

            {/* 4 figures */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <FigBox title={t('researcher.dsdetail.fig1')}
                      figure={gxe.figures.variance_decomp} />
              <FigBox title={t('researcher.dsdetail.fig2')}
                      figure={gxe.figures.ammi_biplot} />
              <FigBox title={t('researcher.dsdetail.fig3')}
                      figure={gxe.figures.finlay_wilkinson} />
              <FigBox title={t('researcher.dsdetail.fig4')}
                      figure={gxe.figures.wricke} />
            </div>
          </>
        )}
      </div>

      {/* Preview */}
      <div className="card-padded mt-6 overflow-x-auto">
        <h3 className="font-display text-lg mb-3">{t('researcher.dsdetail.preview')}</h3>
        {ds.preview_rows.length === 0 ? (
          <p className="text-sm text-ink-500">{t('researcher.dsdetail.no_rows')}</p>
        ) : (
          <table className="text-xs w-full">
            <thead>
              <tr className="border-b border-ink-200">
                {Object.keys(ds.preview_rows[0]).map(k => (
                  <th key={k} className="text-left py-1 pr-3 font-semibold">{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ds.preview_rows.map((r, i) => (
                <tr key={i} className="border-b border-ink-100">
                  {Object.values(r).map((v, j) => (
                    <td key={j} className="py-1 pr-3">{v === null ? '—' : String(v)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

function Field({ label, children }) {
  return (
    <div>
      <label className="block text-xs font-medium text-ink-600 mb-1">{label}</label>
      {children}
    </div>
  )
}

function AnalysisCard({ to, icon, title, desc, highlight }) {
  const { t } = useTranslation()
  return (
    <Link
      to={to}
      className={`card-padded hover:shadow-lg transition flex gap-3 items-start
                  ${highlight ? 'ring-2 ring-amber-300 bg-amber-50/30' : ''}`}
    >
      <div className={`p-2 rounded-lg ${highlight ? 'bg-amber-100' : 'bg-ink-50'}`}>{icon}</div>
      <div>
        <h4 className="font-display text-lg">{title}</h4>
        <p className="text-sm text-ink-600 mt-1">{desc}</p>
        <p className={`text-xs font-medium mt-2 ${highlight ? 'text-amber-700' : 'text-green-700'}`}>
          {t('researcher.dsdetail.run_arrow')}
        </p>
      </div>
    </Link>
  )
}

function MiniKpi({ label, value, hint }) {
  return (
    <div className="bg-olive-50 border border-olive-100 rounded-lg px-3 py-2">
      <p className="text-xs uppercase tracking-wider text-ink-500">{label}</p>
      <p className="font-display text-lg text-olive-950">{value}</p>
      {hint && <p className="text-[10px] text-ink-500 italic mt-0.5">{hint}</p>}
    </div>
  )
}

function FigBox({ title, figure }) {
  return (
    <div className="bg-white border border-ink-100 rounded-lg p-3">
      <h4 className="text-sm font-semibold text-ink-700 mb-2">{title}</h4>
      <PlotlyChart figure={figure} height={380} />
    </div>
  )
}
