import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft, AlertTriangle, Filter, Loader2, RotateCcw, Zap, Wheat,
  Activity, Info, ChevronDown,
} from 'lucide-react'
import PageHeader from '../../../components/common/PageHeader'
import PlotlyChart from '../../../components/research/PlotlyChart'
import { researchApi } from '../../../api/research'
import { useToast } from '../../../store/toast'
import { useTranslation } from 'react-i18next'

/**
 * ANALYSES SUR LA BASE → Stabilité par espèce
 *
 * AMMI, Finlay-Wilkinson, Wricke — espèce obligatoire (logique agronomique).
 * Choix du mode :
 *   - G×E    : moyenne sur tous les managements (ou un management spécifique)
 *   - G×E×M  : management est un facteur de l'environnement (site × année × mgmt)
 */
const DEBOUNCE_MS = 400

export default function BaseStability() {
  const { t } = useTranslation()
  const toast = useToast()

  const [categories, setCategories] = useState([])
  const [especes, setEspeces]       = useState([])
  const [years, setYears]           = useState([])
  const [managements, setManagements] = useState([])

  const [catId, setCatId]           = useState('')
  const [espId, setEspId]           = useState('')
  const [yearStart, setYearStart]   = useState('')
  const [yearEnd, setYearEnd]       = useState('')
  const [mode, setMode]             = useState('ge')      // 'ge' | 'gem'
  const [mgmtId, setMgmtId]         = useState('')

  const [payload, setPayload]   = useState(null)
  const [loadingCats, setLoadingCats]   = useState(true)
  const [loadingEsps, setLoadingEsps]   = useState(false)
  const [loadingYears, setLoadingYears] = useState(false)
  const [loadingMgmts, setLoadingMgmts] = useState(false)
  const [loadingRun, setLoadingRun]     = useState(false)

  // 1) Catégories
  useEffect(() => {
    setLoadingCats(true)
    researchApi.baseCategories()
      .then(({ data }) => setCategories(data))
      .catch(() => toast.error(t('researcher.boverview.err_cats')))
      .finally(() => setLoadingCats(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 2) Espèces filtrées par catégorie
  useEffect(() => {
    setLoadingEsps(true); setEspId(''); setMgmtId('')
    researchApi.baseEspeces(catId || null)
      .then(({ data }) => setEspeces(data))
      .catch(() => toast.error(t('researcher.boverview.err_esps')))
      .finally(() => setLoadingEsps(false))
  }, [catId])

  // 3) Années + managements quand espèce sélectionnée
  useEffect(() => {
    if (!espId) {
      setYears([]); setManagements([]); setPayload(null); return
    }
    setLoadingYears(true)
    researchApi.baseYears({ especeId: espId })
      .then(({ data }) => {
        setYears(data.years || [])
        if (yearStart && !data.years.includes(Number(yearStart))) setYearStart('')
        if (yearEnd   && !data.years.includes(Number(yearEnd)))   setYearEnd('')
      })
      .finally(() => setLoadingYears(false))

    setLoadingMgmts(true)
    researchApi.baseManagements(espId)
      .then(({ data }) => setManagements(data))
      .finally(() => setLoadingMgmts(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [espId])

  // Quand on bascule en mode "gem", on neutralise le filtre management
  useEffect(() => {
    if (mode === 'gem') setMgmtId('')
  }, [mode])

  // 4) Auto-run (debounced) UNIQUEMENT si une espèce est sélectionnée
  const debounceTimer = useRef(null)
  useEffect(() => {
    if (!espId) { setPayload(null); return }
    if (yearStart && yearEnd && Number(yearStart) > Number(yearEnd)) return
    clearTimeout(debounceTimer.current)
    debounceTimer.current = setTimeout(() => { runAnalysis() }, DEBOUNCE_MS)
    return () => clearTimeout(debounceTimer.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [espId, yearStart, yearEnd, mode, mgmtId])

  function runAnalysis(bypassCache = false) {
    if (!espId) return
    setLoadingRun(true)
    researchApi.baseStabilityRun({
      especeId:     espId,
      anneeDebut:   yearStart || null,
      anneeFin:     yearEnd   || null,
      mode,
      managementId: mode === 'ge' ? (mgmtId || null) : null,
      bypassCache,
    })
      .then(({ data }) => setPayload(data))
      .catch(() => toast.error(t('researcher.boverview.err_run')))
      .finally(() => setLoadingRun(false))
  }

  function resetFilters() {
    setCatId(''); setEspId(''); setYearStart(''); setYearEnd('')
    setMode('ge'); setMgmtId('')
  }

  const yearEndOptions = useMemo(() =>
    yearStart ? years.filter(y => y >= Number(yearStart)) : years
  , [years, yearStart])
  const yearStartOptions = useMemo(() =>
    yearEnd ? years.filter(y => y <= Number(yearEnd)) : years
  , [years, yearEnd])

  const hasFilters = catId || espId || yearStart || yearEnd || mgmtId || mode !== 'ge'
  const summary    = payload?.summary || {}
  const figures    = payload?.figures || {}
  const scopeLabel = payload?.scope?.label || (espId ? t('researcher.bstability.calc_in_progress') : '—')
  const fromCache  = payload?._from_cache

  return (
    <div className="fade-in">
      <Link to="/researcher" className="text-sm text-ink-600 hover:underline flex items-center gap-1 mb-3">
        <ArrowLeft className="w-4 h-4" /> {t('researcher.boverview.back')}
      </Link>

      <PageHeader
        title={t('researcher.bstability.title')}
        subtitle={t('researcher.bstability.subtitle')}
      />

      {/* Bandeau explicatif */}
      <div className="card-padded mt-4 bg-olive-50/60 border-l-4 border-olive-600">
        <div className="flex items-start gap-3">
          <Activity className="w-5 h-5 text-olive-700 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-ink-700">
            <p className="font-medium text-ink-900 mb-1">{t('researcher.boverview.about_title')}</p>
            <p>{t('researcher.bstability.about_text')}</p>
          </div>
        </div>
      </div>

      {/* Filtres */}
      <div className="card-padded mt-4">
        <div className="flex items-center gap-2 mb-3">
          <Filter className="w-4 h-4 text-olive-700" />
          <h3 className="font-medium text-ink-800">{t('researcher.boverview.filters')}</h3>
          {hasFilters && (
            <button onClick={resetFilters}
                    className="ml-auto text-xs text-ink-500 hover:text-ink-800 flex items-center gap-1">
              <RotateCcw className="w-3 h-3" /> {t('researcher.boverview.reset')}
            </button>
          )}
        </div>

        {/* Ligne 1 : Catégorie + Espèce (espèce obligatoire) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <FilterField label={t('researcher.bstability.category_opt')} loading={loadingCats}>
            <select value={catId} onChange={(e) => setCatId(e.target.value)}
                    className="input w-full" disabled={loadingCats}>
              <option value="">{t('researcher.boverview.all_categories')}</option>
              {categories.map(c => (
                <option key={c.id_categorie} value={c.id_categorie}>
                  {c.nom} ({t('researcher.bstability.cat_species_count', { n: c.n_especes })})
                </option>
              ))}
            </select>
          </FilterField>

          <FilterField
            label={<>{t('researcher.boverview.species')} <span className="text-red-600">*</span></>}
            loading={loadingEsps}
          >
            <select value={espId} onChange={(e) => setEspId(e.target.value)}
                    className={`input w-full ${!espId ? 'ring-1 ring-amber-300' : ''}`}
                    disabled={loadingEsps || especes.length === 0}>
              <option value="">{t('researcher.bstability.select_species')}</option>
              {especes.map(e => (
                <option key={e.id_espece} value={e.id_espece}>
                  {e.nom_commun} · {e.n_genotypes}G · {e.n_obs.toLocaleString()} obs
                </option>
              ))}
            </select>
          </FilterField>
        </div>

        {/* Ligne 2 : Période + Mode + Management */}
        {espId && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 mt-3">
            <FilterField label={t('researcher.boverview.year_start')} loading={loadingYears}>
              <select value={yearStart} onChange={(e) => setYearStart(e.target.value)}
                      className="input w-full"
                      disabled={loadingYears || years.length === 0}>
                <option value="">{years.length ? t('researcher.boverview.all_since', { y: years[0] }) : '—'}</option>
                {yearStartOptions.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </FilterField>

            <FilterField label={t('researcher.boverview.year_end')} loading={loadingYears}>
              <select value={yearEnd} onChange={(e) => setYearEnd(e.target.value)}
                      className="input w-full"
                      disabled={loadingYears || years.length === 0}>
                <option value="">{years.length ? t('researcher.boverview.all_until', { y: years[years.length-1] }) : '—'}</option>
                {yearEndOptions.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </FilterField>

            {/* Mode G×E vs G×E×M (toggle) */}
            <FilterField label={t('researcher.bstability.analysis_type')}>
              <div className="flex rounded-md border border-ink-200 overflow-hidden h-[38px]">
                <button type="button" onClick={() => setMode('ge')}
                        className={`flex-1 text-sm font-medium transition
                                    ${mode === 'ge'
                                      ? 'bg-olive-700 text-white'
                                      : 'bg-white text-ink-600 hover:bg-olive-50'}`}>
                  G × E
                </button>
                <button type="button" onClick={() => setMode('gem')}
                        className={`flex-1 text-sm font-medium transition
                                    ${mode === 'gem'
                                      ? 'bg-olive-700 text-white'
                                      : 'bg-white text-ink-600 hover:bg-olive-50'}`}>
                  G × E × M
                </button>
              </div>
            </FilterField>

            {/* Management : visible UNIQUEMENT en mode G×E */}
            <FilterField label={mode === 'ge' ? t('researcher.bstability.mgmt_opt') : t('researcher.bstability.mgmt_in_e')}
                         loading={loadingMgmts}>
              <select value={mgmtId} onChange={(e) => setMgmtId(e.target.value)}
                      className="input w-full"
                      disabled={mode === 'gem' || loadingMgmts || managements.length === 0}>
                <option value="">{t('researcher.bstability.all_mgmt')}</option>
                {managements.map(m => (
                  <option key={m.id_management} value={m.id_management}>
                    {m.label} ({m.n_obs.toLocaleString()})
                  </option>
                ))}
              </select>
            </FilterField>
          </div>
        )}

        {yearStart && yearEnd && Number(yearStart) > Number(yearEnd) && (
          <p className="text-xs text-red-600 mt-2">
            {t('researcher.boverview.year_order')}
          </p>
        )}

        {/* Mini-explication mode actuel */}
        {espId && (
          <div className="mt-3 px-3 py-2 bg-ink-50 rounded text-xs text-ink-600 flex items-start gap-2">
            <Info className="w-3.5 h-3.5 text-ink-400 flex-shrink-0 mt-0.5" />
            <span>
              {mode === 'ge'
                ? <>{t('researcher.bstability.mode_ge_expl')}{mgmtId ? t('researcher.bstability.mode_ge_filtered') : t('researcher.bstability.mode_ge_avg')}</>
                : <>{t('researcher.bstability.mode_gem_expl')}</>}
            </span>
          </div>
        )}
      </div>

      {/* Si pas d'espèce, message d'invitation */}
      {!espId && !loadingEsps && especes.length > 0 && (
        <div className="card-padded mt-4 bg-amber-50 border border-amber-200">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-5 h-5 text-amber-700 mt-0.5 flex-shrink-0" />
            <div className="text-sm text-amber-900">
              <p className="font-medium mb-1">{t('researcher.bstability.pick_species_title')}</p>
              <p>{t('researcher.bstability.pick_species_hint')}</p>
            </div>
          </div>
        </div>
      )}

      {/* Périmètre + KPI */}
      {espId && (
        <>
          <div className="card-padded mt-4">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <p className="text-xs uppercase tracking-wider text-ink-500">{t('researcher.boverview.current_scope')}</p>
                <h3 className="font-display text-xl mt-0.5 flex items-center gap-2 flex-wrap">
                  {scopeLabel}
                  {fromCache && (
                    <span className="inline-flex items-center gap-1 text-xs font-normal text-olive-700 bg-olive-100 px-2 py-0.5 rounded">
                      <Zap className="w-3 h-3" /> {t('researcher.boverview.cache')}
                    </span>
                  )}
                </h3>
              </div>
              {loadingRun && (
                <span className="text-sm text-ink-500 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> {t('researcher.boverview.computing')}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mt-4">
              <KPI label={t('researcher.boverview.kpi_obs')} value={fmt(summary.n_obs_brut)} />
              <KPI label={t('researcher.boverview.kpi_geno')}    value={fmt(summary.n_genotypes)} />
              <KPI label={t('researcher.boverview.kpi_env')} value={fmt(summary.n_environments)}
                   hint={mode === 'gem' ? t('researcher.bstability.env_site_year_m') : t('researcher.bstability.env_site_year')} />
              <KPI label={t('researcher.boverview.kpi_mgmt')}  value={fmt(summary.n_managements)} />
              <KPI label={t('researcher.boverview.kpi_years')}       value={fmt(summary.n_years)} />
            </div>
          </div>

          {/* Warnings */}
          {payload?.warnings?.length > 0 && (
            <div className="card-padded mt-4 bg-amber-50 border border-amber-200">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-700 mt-0.5 flex-shrink-0" />
                <ul className="text-sm text-amber-900 list-disc list-inside">
                  {payload.warnings.map((w, i) => <li key={i}>{w}</li>)}
                </ul>
              </div>
            </div>
          )}

          {/* AMMI en grand */}
          <div className="card-padded mt-4">
            <div className="flex items-center gap-2 mb-2">
              <h3 className="font-display text-lg">{t('researcher.bstability.ammi_title')}</h3>
              <span className="text-xs text-ink-500">IPC1 × IPC2</span>
            </div>
            <p className="text-xs text-ink-500 mb-3">
              {t('researcher.bstability.ammi_sub')}
            </p>
            <PlotlyChart figure={figures.ammi_biplot} height={500} />
          </div>

          {/* FW + Wricke côte à côte */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mt-4">
            <div className="card-padded">
              <h3 className="font-display text-lg mb-1">{t('researcher.bstability.fw_title')}</h3>
              <p className="text-xs text-ink-500 mb-3">
                {t('researcher.bstability.fw_sub')}
              </p>
              <PlotlyChart figure={figures.finlay_wilkinson} height={420} />
            </div>

            <div className="card-padded">
              <h3 className="font-display text-lg mb-1">{t('researcher.bstability.wricke_title')}</h3>
              <p className="text-xs text-ink-500 mb-3">
                {t('researcher.bstability.wricke_sub')}
              </p>
              <PlotlyChart figure={figures.wricke} height={420} />
            </div>
          </div>

          {/* Top stables / instables */}
          {payload?.tables?.wricke?.length > 2 && (
            <TopStableTable wricke={payload.tables.wricke} fw={payload.tables.finlay_wilkinson} />
          )}
        </>
      )}

      <p className="text-xs text-ink-400 mt-6 italic">
        {t('researcher.bstability.footer')}
      </p>
    </div>
  )
}

// ─── Top stables / instables ───
function TopStableTable({ wricke, fw }) {
  const { t } = useTranslation()
  const fwMap = Object.fromEntries((fw || []).map(r => [r.genotype, r.b_FW]))
  const sorted = [...wricke].sort((a, b) => a.Wi_pct - b.Wi_pct)
  const top3 = sorted.slice(0, 3)
  const bot3 = sorted.slice(-3).reverse()

  return (
    <div className="card-padded mt-4">
      <h3 className="font-display text-lg mb-3">{t('researcher.bstability.synth_title')}</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <p className="text-sm font-medium text-olive-700 mb-2 flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-olive-600"/> {t('researcher.bstability.top3_stable')}
          </p>
          <table className="w-full text-sm">
            <thead className="text-xs uppercase tracking-wider text-ink-500 border-b border-ink-100">
              <tr><th className="text-left py-1">{t('researcher.bstability.th_variety')}</th>
                  <th className="text-right py-1">Wi %</th>
                  <th className="text-right py-1">β FW</th></tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {top3.map(r => (
                <tr key={r.genotype}>
                  <td className="py-1 font-medium">{r.genotype}</td>
                  <td className="text-right py-1">{r.Wi_pct.toFixed(1)} %</td>
                  <td className="text-right py-1">{fmt2(fwMap[r.genotype])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <p className="text-sm font-medium text-terra-700 mb-2 flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-terra-600"/> {t('researcher.bstability.top3_unstable')}
          </p>
          <table className="w-full text-sm">
            <thead className="text-xs uppercase tracking-wider text-ink-500 border-b border-ink-100">
              <tr><th className="text-left py-1">{t('researcher.bstability.th_variety')}</th>
                  <th className="text-right py-1">Wi %</th>
                  <th className="text-right py-1">β FW</th></tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {bot3.map(r => (
                <tr key={r.genotype}>
                  <td className="py-1 font-medium">{r.genotype}</td>
                  <td className="text-right py-1">{r.Wi_pct.toFixed(1)} %</td>
                  <td className="text-right py-1">{fmt2(fwMap[r.genotype])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

// ─── UI helpers ───
function FilterField({ label, loading, children }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <label className="text-xs font-medium text-ink-600 uppercase tracking-wider">{label}</label>
        {loading && <Loader2 className="w-3 h-3 animate-spin text-ink-400" />}
      </div>
      {children}
    </div>
  )
}

function KPI({ label, value, hint }) {
  return (
    <div className="bg-olive-50 border border-olive-100 rounded-lg px-3 py-2">
      <p className="text-xs uppercase tracking-wider text-ink-500">{label}</p>
      <p className="font-display text-lg text-olive-950">{value}</p>
      {hint && <p className="text-[10px] text-ink-500 italic mt-0.5">{hint}</p>}
    </div>
  )
}

function fmt(v) {
  if (v == null) return '—'
  if (typeof v === 'number') return v.toLocaleString()
  return v
}
function fmt2(v) {
  if (v == null) return '—'
  return (+v).toFixed(2)
}
