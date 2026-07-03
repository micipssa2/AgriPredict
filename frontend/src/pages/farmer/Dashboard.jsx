/**
 * Dashboard.jsx — AgriPredict V3
 * Carte enrichie : popup site avec sol, climat, cultures, courbes T° et précipitations
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import api from '../../api/client'
import { useToast } from '../../store/toast'
import PageHeader from '../../components/common/PageHeader'
import {
  Loader2, Sprout, Microscope, Leaf, Database, MapPin,
  TrendingUp, FileText, X, Droplets, Thermometer, Wind
} from 'lucide-react'
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Legend
} from 'recharts'

const OLIVE = '#62712e'
const TERRA = '#cc6437'

let leafletReady = false
let leafletPromise = null
function ensureLeaflet() {
  if (leafletReady) return Promise.resolve()
  if (leafletPromise) return leafletPromise
  leafletPromise = new Promise(resolve => {
    if (window.L) { leafletReady = true; resolve(); return }
    const addCss = href => {
      if (!document.querySelector(`link[href="${href}"]`)) {
        const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l)
      }
    }
    addCss('https://unpkg.com/leaflet@1.9.4/dist/leaflet.css')
    const s = document.createElement('script'); s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'
    s.onload = () => { leafletReady = true; resolve() }; document.head.appendChild(s)
  })
  return leafletPromise
}

function makeDashIcon(L, hasData = true) {
  return L.divIcon({
    className: '',
    html: `<div style="width:36px;height:36px;border-radius:50% 50% 50% 0;
      background:${hasData ? OLIVE : '#9ca3af'};transform:rotate(-45deg);
      border:3px solid white;box-shadow:0 3px 10px rgba(0,0,0,.35)">
      <span style="display:block;transform:rotate(45deg);text-align:center;line-height:30px;font-size:16px">🌾</span>
    </div>`,
    iconSize: [36, 36], iconAnchor: [18, 36], popupAnchor: [0, -38]
  })
}

// Données mensuelles pour les graphiques (labels de mois passés en paramètre i18n)
function buildMonthlyChart(climat, MOIS) {
  if (!climat) return []
  const tMoy = climat.temperature_moy || 18
  const tMin = climat.temperature_min || (tMoy - 8)
  const tMax = climat.temperature_max || (tMoy + 8)
  const pAnn = climat.precipitation_totale || 400
  const pDist = [0.12, 0.10, 0.10, 0.08, 0.06, 0.02, 0.01, 0.01, 0.04, 0.10, 0.14, 0.12]
  return MOIS.map((m, i) => {
    const phase = (i / 12) * 2 * Math.PI
    const tVar = Math.cos(phase + Math.PI) * ((tMax - tMin) / 2)
    return {
      mois: m,
      t_moy: Math.round((tMoy + tVar) * 10) / 10,
      t_min: Math.round((tMin + tVar * 0.8) * 10) / 10,
      t_max: Math.round((tMax + tVar * 0.8) * 10) / 10,
      precip: Math.round(pAnn * pDist[i] * 10) / 10,
    }
  })
}

function SitePanel({ site, onClose, t }) {
  if (!site) return null
  const months = t('fdash.months', { returnObjects: true })
  const chartData = buildMonthlyChart(site.climat, Array.isArray(months) ? months : [])

  const soilRows = [
    { l: t('fdash.soil_type'), v: site.sol?.type_sol, icon: '🌍' },
    { l: t('fdash.soil_texture'), v: site.sol?.texture, icon: '🔬' },
    { l: t('fdash.soil_fertility'), v: site.sol?.fertilite, icon: '⭐' },
    { l: t('fdash.soil_ph'), v: site.sol?.ph, icon: '🧪' },
    { l: t('fdash.soil_mo'), v: site.sol?.matiere_organique, icon: '🌱' },
    { l: t('fdash.soil_salinity'), v: site.sol?.salinite, icon: '🧂' },
    { l: t('fdash.soil_n'), v: site.sol?.azote, icon: 'N' },
    { l: t('fdash.soil_p'), v: site.sol?.phosphore, icon: 'P' },
    { l: t('fdash.soil_k'), v: site.sol?.potassium, icon: 'K' },
  ]

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full max-w-xl bg-white shadow-2xl border-l border-gray-200
                    flex flex-col overflow-hidden" style={{ top: '64px' }}>
      <div className="flex items-center justify-between px-5 py-4 flex-shrink-0" style={{ background: OLIVE }}>
        <div>
          <h2 className="text-base font-bold text-white">{site.nom_site}</h2>
          <div className="text-xs text-green-200">{site.region} · {site.pays}</div>
        </div>
        <button onClick={onClose} className="text-white/70 hover:text-white p-1">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <div className="p-3 rounded-xl bg-gray-50 border border-gray-100">
            <div className="text-xs text-gray-500 mb-0.5">{t('fdash.agro_zone')}</div>
            <div className="text-sm font-semibold text-gray-800 leading-tight">{site.zone_agro || '—'}</div>
          </div>
          <div className="p-3 rounded-xl bg-gray-50 border border-gray-100">
            <div className="text-xs text-gray-500 mb-0.5">{t('fdash.altitude')}</div>
            <div className="text-sm font-semibold text-gray-800">{site.altitude ?? '—'} m</div>
          </div>
          {site.climat && (
            <>
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-100">
                <div className="text-xs text-amber-600 mb-0.5">{t('fdash.temp_annual')}</div>
                <div className="text-sm font-semibold text-amber-800">{site.climat.temperature_moy}°C</div>
              </div>
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-100">
                <div className="text-xs text-blue-600 mb-0.5">{t('fdash.precip_annual')}</div>
                <div className="text-sm font-semibold text-blue-800">{site.climat.precipitation_totale} mm</div>
              </div>
            </>
          )}
        </div>

        {site.cultures?.length > 0 && (
          <div>
            <div className="text-sm font-semibold text-gray-700 mb-2">🌱 {t('fdash.cultures_title')}</div>
            <div className="flex flex-wrap gap-2">
              {site.cultures.map(c => (
                <span key={c} className="px-2.5 py-1 rounded-full text-xs font-medium"
                  style={{ background: '#f0f4e3', color: OLIVE }}>{c}</span>
              ))}
            </div>
          </div>
        )}

        {site.sol && (
          <div>
            <div className="text-sm font-semibold text-gray-700 mb-2">🪨 {t('fdash.soil_title')}</div>
            <div className="grid grid-cols-3 gap-2">
              {soilRows.map(({ l, v, icon }) => v != null ? (
                <div key={l} className="p-2 rounded-lg bg-gray-50 text-center border border-gray-100">
                  <div className="text-base mb-0.5">{icon}</div>
                  <div className="text-xs font-semibold text-gray-800">{typeof v === 'number' ? v.toLocaleString() : v}</div>
                  <div className="text-xs text-gray-400">{l}</div>
                </div>
              ) : null)}
            </div>
            {site.sol.classification && (
              <div className="mt-2 text-xs text-gray-500 text-center">
                {t('fdash.classification')} : <span className="font-medium text-gray-700">{site.sol.classification}</span>
              </div>
            )}
          </div>
        )}

        {chartData.length > 0 && (
          <>
            <div>
              <div className="text-sm font-semibold text-gray-700 mb-3">
                🌡️ {t('fdash.temp_chart_title')}
                <span className="text-xs font-normal text-gray-400 ml-2">{t('fdash.temp_chart_note')}</span>
              </div>
              <ResponsiveContainer width="100%" height={180}>
                <AreaChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="mois" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} unit="°" />
                  <Tooltip formatter={(v) => `${v}°C`} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area type="monotone" dataKey="t_max" stroke={TERRA}
                    fill="#fde8d8" name={t('fdash.temp_max')} strokeWidth={2} />
                  <Area type="monotone" dataKey="t_moy" stroke={OLIVE}
                    fill="#f0f4e3" name={t('fdash.temp_moy')} strokeWidth={2} />
                  <Area type="monotone" dataKey="t_min" stroke="#3b82f6"
                    fill="#dbeafe" name={t('fdash.temp_min')} strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div>
              <div className="text-sm font-semibold text-gray-700 mb-3">
                🌧️ {t('fdash.precip_chart_title')}
                <span className="text-xs font-normal text-gray-400 ml-2">{t('fdash.precip_chart_note')}</span>
              </div>
              <ResponsiveContainer width="100%" height={160}>
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="mois" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} unit="mm" />
                  <Tooltip formatter={(v) => `${v} mm`} />
                  <Bar dataKey="precip" fill="#3b82f6" name={t('fdash.precip_legend')} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        )}

        {site.climat && (
          <div className="grid grid-cols-3 gap-2">
            {[
              { icon: Thermometer, label: t('fdash.hum_moy'), value: `${site.climat.humidite_moyenne}%`, color: 'blue' },
              { icon: Wind, label: t('fdash.clima_class'), value: site.climat.classe_climatique, color: 'gray' },
              { icon: Droplets, label: t('fdash.aridity'), value: site.climat.score_aridite?.toFixed(2) || '—', color: 'amber' },
            ].map(({ icon: Icon, label, value, color }) => (
              <div key={label} className={`p-2 rounded-xl bg-${color}-50 text-center`}>
                <Icon className={`w-4 h-4 text-${color}-500 mx-auto mb-1`} />
                <div className={`text-xs font-bold text-${color}-800 leading-tight`}>{value || '—'}</div>
                <div className={`text-xs text-${color}-500 mt-0.5`}>{label}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default function FarmerDashboard() {
  const toast = useToast()
  const { t } = useTranslation()
  const mapRef = useRef(null)
  const mapInst = useRef(null)
  const isMounted = useRef(true)

  const [summary, setSummary] = useState(null)
  const [sites, setSites] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedSite, setSelectedSite] = useState(null)

  useEffect(() => {
    Promise.all([
      api.get('/api/farmer/dashboard/summary').catch(() => ({ data: null })),
      api.get('/api/farmer/dashboard/sites').catch(() => ({ data: [] })),
    ]).then(([s, st]) => {
      setSummary(s.data)
      setSites(Array.isArray(st.data) ? st.data : [])
    }).finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (!sites.length || !mapRef.current) return
    isMounted.current = true
    const clickHint = t('fdash.click_details')

    ensureLeaflet().then(() => {
      if (!isMounted.current || !mapRef.current) return
      const L = window.L

      if (mapInst.current) { try { mapInst.current.remove() } catch (e) { }; mapInst.current = null }

      const map = L.map(mapRef.current, { center: [28.0339, 1.6596], zoom: 5, preferCanvas: true })
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors', maxZoom: 19
      }).addTo(map)

      sites.forEach(site => {
        if (!site.latitude || !site.longitude) return

        const hasData = !!(site.sol || site.climat)
        const marker = L.marker([site.latitude, site.longitude], {
          icon: makeDashIcon(L, hasData)
        })

        const tip = `<div style="font-family:Manrope,sans-serif;min-width:160px">
          <b style="color:${OLIVE};font-size:13px">${site.nom_site}</b><br>
          <span style="color:#555;font-size:11px">📍 ${site.region}, ${site.pays}</span><br>
          ${site.zone_agro ? `<span style="font-size:11px;color:#777">${site.zone_agro}</span><br>` : ''}
          ${site.cultures?.length ? `<span style="font-size:11px">🌱 ${site.cultures.slice(0, 3).join(' · ')}</span><br>` : ''}
          ${site.sol?.type_sol ? `<span style="font-size:11px">🪨 ${site.sol.type_sol}</span><br>` : ''}
          ${site.climat?.temperature_moy != null ? `<span style="font-size:11px">🌡️ ${site.climat.temperature_moy}°C  🌧️ ${site.climat.precipitation_totale} mm</span><br>` : ''}
          <span style="font-size:10px;color:#aaa">📏 ${site.altitude ?? '?'} m — ${clickHint}</span>
        </div>`

        marker.bindTooltip(tip, { direction: 'top', maxWidth: 260, offset: [0, -10] })
        marker.on('click', () => {
          if (isMounted.current) setSelectedSite(site)
        })
        marker.addTo(map)
      })

      mapInst.current = map
    })

    return () => {
      isMounted.current = false
      if (mapInst.current) { try { mapInst.current.remove() } catch (e) { }; mapInst.current = null }
    }
  }, [sites, t])

  if (loading) {
    return <div className="text-center py-20"><Loader2 className="w-6 h-6 animate-spin mx-auto text-olive-600" /></div>
  }

  return (
    <div className="fade-in max-w-6xl">
      <PageHeader
        title={t('farmer.dashboard')}
        subtitle={t('fdash.subtitle')}
      />

      <div className="mb-6">
        <h3 className="font-display text-lg mb-3">📊 {t('fdash.section_data')}</h3>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard icon={<Database />} label={t('fdash.stat_categories')} value={summary?.global?.categories ?? 0} color="olive" />
          <StatCard icon={<Sprout />} label={t('fdash.stat_species')} value={summary?.global?.especes ?? 0} color="olive" />
          <StatCard icon={<Microscope />} label={t('fdash.stat_varieties')} value={summary?.global?.genotypes ?? 0} color="terra" />
          <StatCard icon={<MapPin />} label={t('fdash.stat_sites')} value={summary?.global?.sites ?? 0} color="terra" />
        </div>
      </div>

      <div className="mb-6">
        <h3 className="font-display text-lg mb-3">👤 {t('fdash.section_activity')}</h3>
        <div className="grid grid-cols-3 gap-3">
          <StatCard icon={<Leaf />} label={t('fdash.stat_my_parcelles')} value={summary?.my_activity?.parcelles ?? 0} color="olive" />
          <StatCard icon={<FileText />} label={t('fdash.stat_my_diag')} value={summary?.my_activity?.diagnostics ?? 0} color="terra" />
          <StatCard icon={<TrendingUp />} label={t('fdash.stat_my_pred')} value={summary?.my_activity?.predictions ?? 0} color="olive" />
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="p-4 border-b border-cream-300 flex items-center justify-between">
          <div>
            <h3 className="font-display text-lg">🗺️ {t('fdash.section_sites')}</h3>
            <p className="text-xs text-ink-500 mt-0.5">
              {t('fdash.sites_hint', { count: sites.length })}
            </p>
          </div>
          {selectedSite && (
            <button onClick={() => setSelectedSite(null)}
              className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 flex items-center gap-1">
              <X className="w-3.5 h-3.5" /> {t('fdash.close_details')}
            </button>
          )}
        </div>
        <div ref={mapRef} style={{ height: 460 }} className="w-full z-0" />
      </div>

      {selectedSite && (
        <>
          <div className="fixed inset-0 bg-black/20 z-40" onClick={() => setSelectedSite(null)} />
          <SitePanel site={selectedSite} onClose={() => setSelectedSite(null)} t={t} />
        </>
      )}
    </div>
  )
}

function StatCard({ icon, label, value, color = 'olive' }) {
  const colors = { olive: 'text-olive-700', terra: 'text-terra-600' }
  return (
    <div className="card-padded">
      <div className={`${colors[color]} mb-2`}>{icon}</div>
      <div className="text-xs uppercase tracking-wider text-ink-500 mb-1">{label}</div>
      <div className="font-display text-3xl text-olive-950">{value}</div>
    </div>
  )
}
