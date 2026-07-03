import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft, AlertTriangle, Filter, Loader2, RotateCcw, Zap,
  Layers3, Info,
} from 'lucide-react'
import PageHeader from '../../../components/common/PageHeader'
import PlotlyChart from '../../../components/research/PlotlyChart'
import { researchApi } from '../../../api/research'
import { useToast } from '../../../store/toast'
import { useTranslation } from 'react-i18next'

/**
 * ANALYSES SUR LA BASE → Vue d'ensemble G×E×M
 *
 * Décomposition de variance sur TOUTES les données filtrées.
 * Aucun cap : peut tourner sur 2M obs (agrégation SQL côté backend).
 * Adapté multi-espèces : utile pour comparer la part G/E/M entre catégories.
 */
const DEBOUNCE_MS = 400

export default function BaseOverview() {
  const { t } = useTranslation()
  const toast = useToast()

  const [categories, setCategories] = useState([])
  const [especes, setEspeces]       = useState([])
  const [years, setYears]           = useState([])

  const [catId, setCatId]           = useState('')
  const [espId, setEspId]           = useState('')
  const [yearStart, setYearStart]   = useState('')
  const [yearEnd, setYearEnd]       = useState('')

  const [payload, setPayload]       = useState(null)
  const [loadingCats, setLoadingCats]   = useState(true)
  const [loadingEsps, setLoadingEsps]   = useState(false)
  const [loadingYears, setLoadingYears] = useState(false)
  const [loadingRun, setLoadingRun]     = useState(false)

  useEffect(() => {
    setLoadingCats(true)
    researchApi.baseCategories()
      .then(({ data }) => setCategories(data))
      .catch(() => toast.error(t('researcher.boverview.err_cats')))
      .finally(() => setLoadingCats(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    setLoadingEsps(true); setEspId('')
    researchApi.baseEspeces(catId || null)
      .then(({ data }) => setEspeces(data))
      .catch(() => toast.error(t('researcher.boverview.err_esps')))
      .finally(() => setLoadingEsps(false))
  }, [catId])

  useEffect(() => {
    setLoadingYears(true)
    researchApi.baseYears({ categorieId: catId || null, especeId: espId || null })
      .then(({ data }) => {
        setYears(data.years || [])
        if (yearStart && !data.years.includes(Number(yearStart))) setYearStart('')
        if (yearEnd   && !data.years.includes(Number(yearEnd)))   setYearEnd('')
      })
      .catch(() => toast.error(t('researcher.boverview.err_years')))
      .finally(() => setLoadingYears(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catId, espId])

  const debounceTimer = useRef(null)
  useEffect(() => {
    if (yearStart && yearEnd && Number(yearStart) > Number(yearEnd)) return
    clearTimeout(debounceTimer.current)
    debounceTimer.current = setTimeout(() => { runAnalysis() }, DEBOUNCE_MS)
    return () => clearTimeout(debounceTimer.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catId, espId, yearStart, yearEnd])

  function runAnalysis(bypassCache = false) {
    setLoadingRun(true)
    researchApi.baseOverviewRun({
      categorieId: catId      || null,
      especeId:    espId      || null,
      anneeDebut:  yearStart  || null,
      anneeFin:    yearEnd    || null,
      bypassCache,
    })
      .then(({ data }) => setPayload(data))
      .catch(() => toast.error(t('researcher.boverview.err_run')))
      .finally(() => setLoadingRun(false))
  }

  function resetFilters() {
    setCatId(''); setEspId(''); setYearStart(''); setYearEnd('')
  }

  const yearEndOptions = useMemo(() =>
    yearStart ? years.filter(y => y >= Number(yearStart)) : years
  , [years, yearStart])
  const yearStartOptions = useMemo(() =>
    yearEnd ? years.filter(y => y <= Number(yearEnd)) : years
  , [years, yearEnd])

  const hasFilters = catId || espId || yearStart || yearEnd
  const summary    = payload?.summary || {}
  const figures    = payload?.figures || {}
  const scopeLabel = payload?.scope?.label || '—'
  const fromCache  = payload?._from_cache
  const isGEM      = summary.has_management
  const interpretRdt = useInterpretation(payload?.tables?.anova_rendement, t)

  return (
    <div className="fade-in">
      <Link to="/researcher" className="text-sm text-ink-600 hover:underline flex items-center gap-1 mb-3">
        <ArrowLeft className="w-4 h-4" /> {t('researcher.boverview.back')}
      </Link>

      <PageHeader
        title={t('researcher.boverview.title')}
        subtitle={t('researcher.boverview.subtitle')}
      />

      {/* Bandeau explicatif */}
      <div className="card-padded mt-4 bg-olive-50/60 border-l-4 border-olive-600">
        <div className="flex items-start gap-3">
          <Layers3 className="w-5 h-5 text-olive-700 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-ink-700">
            <p className="font-medium text-ink-900 mb-1">{t('researcher.boverview.about_title')}</p>
            <p>{t('researcher.boverview.about_text')}</p>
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

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <FilterField label={t('researcher.boverview.category')} loading={loadingCats}>
            <select value={catId} onChange={(e) => setCatId(e.target.value)}
                    className="input w-full" disabled={loadingCats}>
              <option value="">{t('researcher.boverview.all_categories')}</option>
              {categories.map(c => (
                <option key={c.id_categorie} value={c.id_categorie}>
                  {c.nom} ({c.n_obs.toLocaleString()})
                </option>
              ))}
            </select>
          </FilterField>

          <FilterField label={t('researcher.boverview.species')} loading={loadingEsps}>
            <select value={espId} onChange={(e) => setEspId(e.target.value)}
                    className="input w-full"
                    disabled={loadingEsps || especes.length === 0}>
              <option value="">{t('researcher.boverview.all_species')}</option>
              {especes.map(e => (
                <option key={e.id_espece} value={e.id_espece}>
                  {e.nom_commun} ({e.n_obs.toLocaleString()})
                </option>
              ))}
            </select>
          </FilterField>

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
        </div>

        {yearStart && yearEnd && Number(yearStart) > Number(yearEnd) && (
          <p className="text-xs text-red-600 mt-2">
            {t('researcher.boverview.year_order')}
          </p>
        )}
      </div>

      {/* Périmètre + KPI */}
      <div className="card-padded mt-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <p className="text-xs uppercase tracking-wider text-ink-500">{t('researcher.boverview.current_scope')}</p>
            <h3 className="font-display text-xl mt-0.5 flex items-center gap-2">
              {scopeLabel}
              {fromCache && (
                <span className="inline-flex items-center gap-1 text-xs font-normal text-olive-700 bg-olive-100 px-2 py-0.5 rounded">
                  <Zap className="w-3 h-3" /> {t('researcher.boverview.cache')}
                </span>
              )}
              <ModeBadge mode={isGEM ? 'gem' : 'ge'} />
            </h3>
          </div>
          {loadingRun && (
            <span className="text-sm text-ink-500 flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> {t('researcher.boverview.computing')}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-6 gap-3 mt-4">
          <KPI label={t('researcher.boverview.kpi_obs')} value={fmt(summary.n_obs_brut)}
               hint={t('researcher.boverview.kpi_cells', { n: fmt(summary.n_cells) })} />
          <KPI label={t('researcher.boverview.kpi_geno')}           value={fmt(summary.n_genotypes)} />
          <KPI label={t('researcher.boverview.kpi_env')}      value={fmt(summary.n_environments)}
               hint={t('researcher.boverview.site_year')} />
          <KPI label={t('researcher.boverview.kpi_years')}              value={fmt(summary.n_years)} />
          <KPI label={t('researcher.boverview.kpi_mgmt')}         value={fmt(summary.n_managements)}
               hint={isGEM ? t('researcher.boverview.f3') : t('researcher.boverview.f2')} />
          <KPI label={t('researcher.boverview.kpi_species')}             value={fmt(summary.n_especes)} />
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

      {/* Figure principale */}
      <div className="card-padded mt-4">
        <PlotlyChart figure={figures.variance_decomp} height={520} />
      </div>

      {/* Interprétation guidée */}
      {interpretRdt && (
        <div className="card-padded mt-4 bg-cream-50 border border-ink-100">
          <div className="flex items-start gap-3">
            <Info className="w-5 h-5 text-ink-600 flex-shrink-0 mt-0.5" />
            <div className="text-sm text-ink-800">
              <p className="font-medium mb-2">{t('researcher.boverview.read_title')}</p>
              <ul className="space-y-1 list-disc list-inside marker:text-ink-400">
                {interpretRdt.map((line, i) => <li key={i}>{line}</li>)}
              </ul>
            </div>
          </div>
        </div>
      )}

      <p className="text-xs text-ink-400 mt-6 italic">
        {t('researcher.boverview.footer')}
      </p>
    </div>
  )
}

// ─── Helper : interpréter ANOVA en phrases agronomiques ───
function useInterpretation(anova, t) {
  return useMemo(() => {
    if (!anova || anova.length === 0) return null
    const m = Object.fromEntries(anova.map(r => [r.Source, r.SS_pct]))
    const G = m['C(G)'] || 0, E = m['C(E)'] || 0
    const M = m['C(M)'] || 0, GE = m['C(G):C(E)'] || 0
    const lines = []

    const sorted = [['G', G], ['E', E], ['M', M], ['G×E', GE]].sort((a, b) => b[1] - a[1])
    const dom = sorted[0]
    lines.push(t('researcher.boverview.i_dom', { f: dom[0], pct: dom[1].toFixed(1) }))

    if (G > 20)       lines.push(t('researcher.boverview.i_g_high'))
    else if (G < 10)  lines.push(t('researcher.boverview.i_g_low'))

    if (E > 40)       lines.push(t('researcher.boverview.i_e_high'))
    if (M > 20)       lines.push(t('researcher.boverview.i_m_high'))
    if (GE > 15)      lines.push(t('researcher.boverview.i_ge_high'))
    if (GE < 5)       lines.push(t('researcher.boverview.i_ge_low'))

    return lines
  }, [anova, t])
}

// ─── Composants UI ───
function FilterField({ label, loading, children }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <label className="text-xs font-medium text-ink-600 uppercase tracking-wider">
          {label}
        </label>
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

function ModeBadge({ mode }) {
  if (mode === 'gem') {
    return (
      <span className="inline-flex items-center text-xs font-medium text-olive-700 bg-olive-100 px-2 py-0.5 rounded">
        G×E×M
      </span>
    )
  }
  return (
    <span className="inline-flex items-center text-xs font-medium text-ink-600 bg-ink-100 px-2 py-0.5 rounded">
      G×E
    </span>
  )
}

function fmt(v) {
  if (v == null) return '—'
  if (typeof v === 'number') return v.toLocaleString()
  return v
}
