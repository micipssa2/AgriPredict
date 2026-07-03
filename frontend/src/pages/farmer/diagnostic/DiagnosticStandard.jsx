import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import api from '../../../api/client'
import { useToast } from '../../../store/toast'
import MapPicker from '../../../components/farmer/MapPicker'
import LocationInfo from '../../../components/farmer/LocationInfo'
import {
  ArrowLeft, Loader2, MapPin, Zap, Beaker, Droplet, Thermometer,
  AlertTriangle, AlertCircle, CheckCircle, Sprout, Award, Info,
  CloudRain, Sun, Wind,
} from 'lucide-react'
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
} from 'recharts'

export default function DiagnosticStandard({ onBack, parcelle_id = null }) {
  const toast = useToast()
  const { t } = useTranslation()
  const [parcelles, setParcelles] = useState([])
  const [field, setField] = useState({
    mode: 'new', parcelle_id: null, parcelle: null,
    polygon: [], area_ha: 0, centroid: null, point: null, closed: false,
  })
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    api.get('/api/farmer/parcelles')
      .then(({ data }) => setParcelles(data || []))
      .catch(() => setParcelles([]))
  }, [])

  async function runAnalysis() {
    if (!field.point) {
      toast.warning(t('diagnostic.standard.warn_pick'))
      return
    }
    setLoading(true)
    setResult(null)
    try {
      const pid = field.parcelle_id || parcelle_id
      const { data } = await api.post('/api/farmer/diagnostic/standard', {
        latitude: field.point.lat,
        longitude: field.point.lng,
        ...(pid ? { parcelle_id: pid } : {}),
      })
      setResult({
        ...data,
        field_polygon: field.polygon,
        field_area_ha: field.area_ha,
        used_parcelle: field.parcelle,
      })
      toast.success(t('diagnostic.standard.toast_done', { label: data.verdict?.label, score: data.verdict?.score_global }))
    } catch (e) {
      toast.error(e.response?.data?.detail || t('diagnostic.standard.err'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fade-in max-w-7xl">
      <div className="mb-6">
        <button onClick={onBack} className="btn-ghost mb-3 text-xs">
          <ArrowLeft className="w-4 h-4" /> {t('diagnostic.standard.back')}
        </button>
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-md bg-olive-100 text-olive-700">
            <Zap className="w-7 h-7" />
          </div>
          <div>
            <h1 className="font-display text-3xl text-olive-950 leading-tight">
              {t('diagnostic.standard.title')}
            </h1>
            <p className="text-sm text-ink-600">
              {t('diagnostic.standard.subtitle')}
            </p>
          </div>
        </div>
      </div>

      {!result && (
        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <MapPicker onChange={setField} parcelles={parcelles} />
          </div>

          <div className="space-y-4">
            <LocationInfo
              point={field.point}
              area_ha={field.area_ha}
              polygon={field.polygon}
              closed={field.closed}
            />

            {field.mode === 'existing' && field.parcelle && (
              <div className="card-padded bg-olive-50 border-olive-200">
                <p className="text-xs text-olive-800 font-medium mb-1">📍 {t('diagnostic.standard.selected')}</p>
                <p className="text-sm font-display text-olive-950">{field.parcelle.nom}</p>
                <p className="text-xs text-ink-600 mt-1">
                  {(field.parcelle.surface_ha || 0).toFixed(2)} ha · {field.parcelle.latitude.toFixed(3)}, {field.parcelle.longitude.toFixed(3)}
                </p>
              </div>
            )}

            <button onClick={runAnalysis} disabled={!field.point || loading}
              className="btn-primary w-full py-3 text-base">
              {loading ? <><Loader2 className="w-5 h-5 animate-spin" /> {t('diagnostic.standard.analyzing')}</>
                : <><Zap className="w-5 h-5" /> {t('diagnostic.standard.run')}</>}
            </button>

            {field.mode === 'new' && !field.closed && (
              <p className="text-xs text-ink-500 leading-relaxed">
                {t('diagnostic.standard.tip_new')}
              </p>
            )}
            {field.mode === 'existing' && !field.parcelle && parcelles.length > 0 && (
              <p className="text-xs text-ink-500 leading-relaxed">
                {t('diagnostic.standard.tip_existing')}
              </p>
            )}
          </div>
        </div>
      )}

      {result && <DiagnosticResults result={result} onReset={() => setResult(null)} />}
    </div>
  )
}


function DiagnosticResults({ result, onReset }) {
  const { t } = useTranslation()
  const { verdict, type_sol, type_sol_info, score_breakdown,
    sol_input: sol, climat_local: climat, monthly_climate,
    problemes, solutions, cultures_adaptees, sources } = result
  const monthsRaw = t('diagnostic.standard.months', { returnObjects: true })
  const MONTH_NAMES = Array.isArray(monthsRaw) ? monthsRaw : []

  return (
    <div className="space-y-6 fade-in">
      <div className="flex justify-between items-center">
        <div className="text-sm text-ink-500">
          📍 {result.coords.latitude.toFixed(4)}, {result.coords.longitude.toFixed(4)}
        </div>
        <button onClick={onReset} className="btn-ghost text-xs">
          {t('diagnostic.standard.new_diag')}
        </button>
      </div>

      <ScoreCard score={verdict.score_global} label={verdict.label} t={t} />

      {type_sol_info && (
        <TypeSolCard info={type_sol_info} breakdown={score_breakdown} t={t} />
      )}

      <Section title={`🌱 ${t('diagnostic.standard.sec_soil')}`}
        subtitle={t('diagnostic.standard.source', { src: sources?.soil || t('diagnostic.standard.estimation') })}>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <SoilStat label="pH" value={sol.ph} hint={t(ph_hint(sol.ph))} />
          <SoilStat label={t('diagnostic.standard.mo')} value={sol.matiere_organique} suffix="%" hint={t(mo_hint(sol.matiere_organique))} />
          <SoilStat label={t('diagnostic.standard.salinity')} value={sol.salinite} suffix="dS/m" hint={t(salinity_hint(sol.salinite))} />
          <SoilStat label={t('diagnostic.standard.texture')} value={sol.texture} text />
          <SoilStat label={t('diagnostic.standard.fertility_est')}
            value={t(fertility_label(sol))} text
            hint={t('diagnostic.standard.hints.fertility_hint')} />
        </div>
        <div className="grid grid-cols-3 gap-3 mt-3">
          <SoilStat label={t('diagnostic.standard.n')} value={sol.azote} suffix="%" />
          <SoilStat label={t('diagnostic.standard.p')} value={sol.phosphore} suffix="mg/kg" />
          <SoilStat label={t('diagnostic.standard.k')} value={sol.potassium} suffix="mg/kg" />
        </div>
      </Section>

      <Section title={`🌤️ ${t('diagnostic.standard.sec_climate')}`}
        subtitle={t('diagnostic.standard.source', { src: sources?.climate || 'Open-Meteo' })}>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <ClimateStat icon={<Thermometer />} label={t('diagnostic.standard.temp_moy')}
            value={climat.temperature_moy} suffix="°C" color="terra" />
          <ClimateStat icon={<CloudRain />} label={t('diagnostic.standard.precip_an')}
            value={climat.precipitation_totale} suffix="mm" color="olive" />
          <ClimateStat icon={<Sun />} label={t('diagnostic.standard.aridity_idx')}
            value={climat.score_aridite} color="terra" />
          <ClimateStat icon={<Wind />} label={t('diagnostic.standard.clim_class')}
            value={climat.classe_climatique} text color="olive" />
        </div>
      </Section>

      {monthly_climate?.length > 0 && (
        <div className="grid lg:grid-cols-2 gap-5">
          <Section title={`🌡️ ${t('diagnostic.standard.sec_temp')}`}
            subtitle={t('diagnostic.standard.temp_sub')}>
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={monthly_climate.map(m => ({
                month: MONTH_NAMES[m.month - 1],
                max: m.t_max_avg, mean: m.t_mean_avg, min: m.t_min_avg,
              }))}>
                <CartesianGrid stroke="#e8e8e0" />
                <XAxis dataKey="month" stroke="#888879" fontSize={11} />
                <YAxis stroke="#888879" fontSize={11} unit="°C" />
                <Tooltip contentStyle={{ background: '#fff', border: '1px solid #d4d4c8', borderRadius: 6 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="max" stroke="#cc6437" strokeWidth={2} name={t('diagnostic.standard.max')} dot={false} />
                <Line type="monotone" dataKey="mean" stroke="#62712e" strokeWidth={2} name={t('diagnostic.standard.moy')} dot={false} />
                <Line type="monotone" dataKey="min" stroke="#185FA5" strokeWidth={2} name={t('diagnostic.standard.min')} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </Section>

          <Section title={`🌧️ ${t('diagnostic.standard.sec_precip')}`}
            subtitle={t('diagnostic.standard.precip_sub')}>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={monthly_climate.map(m => ({
                month: MONTH_NAMES[m.month - 1],
                precip: m.precip_total,
              }))}>
                <CartesianGrid stroke="#e8e8e0" />
                <XAxis dataKey="month" stroke="#888879" fontSize={11} />
                <YAxis stroke="#888879" fontSize={11} unit="mm" />
                <Tooltip contentStyle={{ background: '#fff', border: '1px solid #d4d4c8', borderRadius: 6 }} />
                <Bar dataKey="precip" fill="#62712e" name={t('diagnostic.standard.precip_legend')} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </Section>
        </div>
      )}

      <Section title={`🚨 ${t('diagnostic.standard.sec_problems')}`}
        subtitle={t('diagnostic.standard.problems_sub', { count: problemes?.length || 0 })}>
        {!problemes?.length ? (
          <div className="flex items-center gap-2 p-3 bg-olive-50 rounded-md text-olive-800">
            <CheckCircle className="w-5 h-5" />
            <span className="text-sm">{t('diagnostic.standard.no_problems')}</span>
          </div>
        ) : (
          <div className="space-y-2">
            {problemes.map((p, i) => <ProblemCard key={i} problem={p} t={t} />)}
          </div>
        )}
      </Section>

      {solutions?.length > 0 && (
        <Section title={`💡 ${t('diagnostic.standard.sec_reco')}`}
          subtitle={t('diagnostic.standard.reco_sub')}>
          <div className="space-y-3">
            {solutions.map((s, i) => <SolutionCard key={i} solution={s} />)}
          </div>
        </Section>
      )}

      <Section title={`🌾 ${t('diagnostic.standard.sec_cultures')}`}
        subtitle={t('diagnostic.standard.cultures_sub')}>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {(cultures_adaptees || []).slice(0, 6).map((c, i) => (
            <CultureCard key={c.id_genotype || i} culture={c} rank={i + 1} t={t} />
          ))}
        </div>
      </Section>
    </div>
  )
}

// ════════════════ COMPOSANTS ════════════════

function TypeSolCard({ info, breakdown, t }) {
  return (
    <div className="card-padded">
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <div className="text-xs uppercase tracking-wider text-ink-500 mb-1">{t('diagnostic.standard.type_sol_detected')}</div>
          <div className="flex items-center gap-3 mb-2">
            <span className="text-3xl">{info.icone}</span>
            <h3 className="font-display text-2xl text-olive-950">{info.nom}</h3>
          </div>
          <p className="text-sm text-ink-700 mb-3">{info.description}</p>

          <div className="grid sm:grid-cols-2 gap-3 mt-3">
            {info.qualites?.length > 0 && (
              <div>
                <div className="text-xs font-medium text-olive-700 mb-1">✓ {t('diagnostic.standard.atouts')}</div>
                <ul className="text-xs text-ink-700 space-y-0.5">
                  {info.qualites.map((q, i) => (
                    <li key={i} className="flex items-start gap-1">
                      <span className="text-olive-600">·</span><span>{q}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {info.defauts?.length > 0 && (
              <div>
                <div className="text-xs font-medium text-terra-700 mb-1">⚠ {t('diagnostic.standard.limites')}</div>
                <ul className="text-xs text-ink-700 space-y-0.5">
                  {info.defauts.map((d, i) => (
                    <li key={i} className="flex items-start gap-1">
                      <span className="text-terra-500">·</span><span>{d}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>

        {breakdown && (
          <div className="bg-cream-100 rounded-md p-3 text-xs min-w-[200px]">
            <div className="font-medium text-ink-700 mb-2">{t('diagnostic.standard.score_decomp')}</div>
            <div className="flex justify-between mb-1">
              <span className="text-ink-500">{t('diagnostic.standard.score_soil')} :</span>
              <span className="font-mono font-bold">{breakdown.soil_score}/100</span>
            </div>
            <div className="flex justify-between mb-1">
              <span className="text-ink-500">{t('diagnostic.standard.climate_x', { label: breakdown.climate_label })} :</span>
              <span className="font-mono">×{breakdown.climate_factor}</span>
            </div>
            <div className="flex justify-between mb-1">
              <span className="text-ink-500">{t('diagnostic.standard.soiltype_x')} :</span>
              <span className="font-mono">×{breakdown.soil_type_factor}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}


function ScoreCard({ score, label, t }) {
  const bgClass = score >= 70 ? 'bg-olive-50 border-olive-300'
    : score >= 50 ? 'bg-terra-50 border-terra-300'
      : 'bg-terra-100 border-terra-400'

  return (
    <div className={`card-padded border-2 ${bgClass}`}>
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <div className="text-xs uppercase tracking-wider text-ink-500 mb-1">{t('diagnostic.standard.score_global')}</div>
          <div className="font-display text-5xl text-olive-950">{score}<span className="text-2xl text-ink-500">/100</span></div>
          <div className={`badge mt-2 ${score >= 70 ? 'bg-olive-200 text-olive-900' : 'bg-terra-200 text-terra-900'
            }`}>{label}</div>
        </div>
        <ScoreGauge score={score} />
      </div>
    </div>
  )
}

function ScoreGauge({ score }) {
  const radius = 60
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (score / 100) * circumference
  const color = score >= 70 ? '#62712e' : score >= 50 ? '#cc6437' : '#943c25'

  return (
    <svg width="140" height="140" className="-rotate-90">
      <circle cx="70" cy="70" r={radius} stroke="#e8e8e0" strokeWidth="10" fill="none" />
      <circle cx="70" cy="70" r={radius} stroke={color} strokeWidth="10" fill="none"
        strokeDasharray={circumference} strokeDashoffset={offset}
        strokeLinecap="round" />
    </svg>
  )
}

function Section({ title, subtitle, children }) {
  return (
    <div className="card-padded">
      <div className="mb-4">
        <h3 className="font-display text-xl text-olive-950">{title}</h3>
        {subtitle && <p className="text-xs text-ink-500 mt-0.5">{subtitle}</p>}
      </div>
      {children}
    </div>
  )
}

function SoilStat({ label, value, suffix, hint, text }) {
  return (
    <div className="p-3 bg-cream-100 rounded-md">
      <div className="text-xs text-ink-500 uppercase tracking-wider mb-1">{label}</div>
      <div className="font-display text-xl text-olive-950">
        {text ? value : (typeof value === 'number' ? value.toFixed(2) : value)}
        {suffix && <span className="text-xs text-ink-500 ml-1 font-sans">{suffix}</span>}
      </div>
      {hint && <div className="text-xs text-ink-500 mt-1">{hint}</div>}
    </div>
  )
}

function ClimateStat({ icon, label, value, suffix, hint, text, color }) {
  const colors = {
    olive: 'text-olive-700 bg-olive-50',
    terra: 'text-terra-600 bg-terra-50',
  }
  return (
    <div className={`p-3 rounded-md ${colors[color] || 'bg-cream-100'}`}>
      <div className="flex items-center gap-2 mb-1">
        <span className={colors[color]?.split(' ')[0] || 'text-ink-500'}>{icon}</span>
        <div className="text-xs uppercase tracking-wider text-ink-600">{label}</div>
      </div>
      <div className="font-display text-xl text-olive-950">
        {text ? value : (typeof value === 'number' ? value : value)}
        {suffix && <span className="text-xs ml-1 font-sans text-ink-500">{suffix}</span>}
      </div>
      {hint && <div className="text-xs text-ink-500 mt-1">{hint}</div>}
    </div>
  )
}

function ProblemCard({ problem, t }) {
  const severity = problem.severity || 'warning'
  const styles = severity === 'critical'
    ? 'border-l-4 border-terra-600 bg-terra-50 text-terra-900'
    : 'border-l-4 border-terra-300 bg-cream-100 text-ink-800'
  const Icon = severity === 'critical' ? AlertTriangle : AlertCircle

  return (
    <div className={`p-3 rounded-md flex items-start gap-3 ${styles}`}>
      <Icon className="w-5 h-5 shrink-0 mt-0.5" />
      <div>
        <div className="font-medium text-sm">
          {severity === 'critical' ? `🔴 ${t('diagnostic.standard.critical')}` : `🟡 ${t('diagnostic.standard.attention')}`}
        </div>
        <div className="text-sm mt-0.5">{problem.description}</div>
      </div>
    </div>
  )
}

function SolutionCard({ solution }) {
  return (
    <div className="p-4 rounded-md border border-olive-200 bg-olive-50">
      <div className="flex items-start gap-3">
        <CheckCircle className="w-5 h-5 text-olive-700 shrink-0 mt-0.5" />
        <div>
          <div className="font-display text-base text-olive-900">{solution.title}</div>
          <p className="text-sm text-ink-700 mt-1 leading-relaxed">{solution.detail}</p>
        </div>
      </div>
    </div>
  )
}

function CultureCard({ culture, rank, t }) {
  const score = (culture.score_compatibilite ?? 0) * 100
  const isTop = rank <= 2

  return (
    <div className={`p-3 rounded-md border ${isTop ? 'border-olive-400 bg-olive-50' : 'border-cream-300 bg-white'
      }`}>
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <span className={`text-xs font-bold ${isTop ? 'text-olive-700' : 'text-ink-500'}`}>
            #{rank}
          </span>
          <Sprout className={`w-4 h-4 ${isTop ? 'text-olive-700' : 'text-ink-500'}`} />
        </div>
        {isTop && <Award className="w-4 h-4 text-terra-600" />}
      </div>
      <div className="font-display text-base mb-0.5 truncate" title={culture.nom_variete}>
        {culture.nom_variete}
      </div>
      <div className="text-xs text-ink-500 mb-2">{culture.nom_commun}</div>
      <div className="flex items-center justify-between text-xs">
        <span className="text-ink-500">{t('diagnostic.standard.compat')}</span>
        <span className="font-mono font-bold text-olive-700">{score.toFixed(0)}%</span>
      </div>
      <div className="mt-1 h-1.5 bg-cream-300 rounded-full overflow-hidden">
        <div className="h-full bg-olive-600" style={{ width: `${score}%` }} />
      </div>
      {culture.raison && (
        <div className="text-xs text-ink-600 mt-2 leading-snug">{culture.raison}</div>
      )}
    </div>
  )
}

// ════════════════ HELPERS (renvoient des clés i18n) ════════════════

function ph_hint(v) {
  if (v < 6.0) return 'diagnostic.standard.hints.ph_acid'
  if (v < 6.5) return 'diagnostic.standard.hints.ph_slightly_acid'
  if (v <= 7.5) return 'diagnostic.standard.hints.ph_optimal'
  if (v <= 8.0) return 'diagnostic.standard.hints.ph_slightly_alkaline'
  return 'diagnostic.standard.hints.ph_alkaline'
}
function mo_hint(v) {
  if (v < 1.0) return 'diagnostic.standard.hints.very_low'
  if (v < 2.0) return 'diagnostic.standard.hints.low'
  if (v < 3.5) return 'diagnostic.standard.hints.medium'
  return 'diagnostic.standard.hints.good'
}
function salinity_hint(v) {
  if (v < 1.0) return 'diagnostic.standard.hints.non_saline'
  if (v < 2.0) return 'diagnostic.standard.hints.low'
  if (v < 4.0) return 'diagnostic.standard.hints.moderate'
  return 'diagnostic.standard.hints.high'
}
function fertility_label(sol) {
  const score = (sol.matiere_organique > 2 ? 1 : 0) +
    (sol.azote > 0.1 ? 1 : 0) +
    (sol.phosphore > 15 ? 1 : 0) +
    (sol.potassium > 120 ? 1 : 0)
  if (score >= 3) return 'diagnostic.standard.hints.good'
  if (score >= 2) return 'diagnostic.standard.hints.medium'
  return 'diagnostic.standard.hints.low'
}
