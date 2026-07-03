import { useEffect, useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { MapContainer, TileLayer, CircleMarker, Popup, Marker, Tooltip } from 'react-leaflet'
import L from 'leaflet'
import api from '../../api/client'
import { useToast } from '../../store/toast'
import PageHeader from '../../components/common/PageHeader'
import ParcelleModal from '../../components/farmer/ParcelleModal'
import {
  TYPES_SOL, TEXTURES, CLASSIFICATIONS_WRB, FERTILITES, RANGES,
} from '../../utils/mlVocabulary'
import {
  Loader2, Plus, MapPin, Pencil, Trash2, Sprout, Cpu, Maximize2, Building2,
  Calendar, FileText, AlertCircle, CheckCircle, Clock, Database, Satellite,
  Edit3, RefreshCw, Droplets, Thermometer, Beaker,
} from 'lucide-react'

delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
})

const farmerParcelIcon = L.divIcon({
  className: '',
  html: `<div style="width:26px;height:26px;background:#62712e;border:3px solid white;
    border-radius:50%;box-shadow:0 2px 6px rgba(0,0,0,0.4);
    display:flex;align-items:center;justify-content:center;color:white;
    font-size:13px;font-weight:bold;">★</div>`,
  iconSize: [26, 26], iconAnchor: [13, 13],
})

export default function FarmerParcelles() {
  const toast = useToast()
  const navigate = useNavigate()
  const { t } = useTranslation()
  const [parcelles, setParcelles] = useState([])
  const [sites, setSites] = useState([])
  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [solManualOpen, setSolManualOpen] = useState(null)
  const [refreshingId, setRefreshingId] = useState(null)

  function load() {
    setLoading(true)
    Promise.all([
      api.get('/api/farmer/parcelles').catch(() => ({ data: [] })),
      api.get('/api/farmer/dashboard/sites').catch(() => ({ data: [] })),
    ])
      .then(([p, s]) => {
        setParcelles(Array.isArray(p.data) ? p.data : [])
        setSites(Array.isArray(s.data) ? s.data : [])
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [])

  function openCreate() { setEditing(null); setModalOpen(true) }
  function openEdit(p) { setEditing(p); setModalOpen(true) }

  async function doDelete(parcelle) {
    try {
      const { data } = await api.delete(`/api/farmer/parcelles/${parcelle.id}`)
      const note = (data.diagnostics_unlinked || data.predictions_unlinked)
        ? t('parcelles.deleted_note', { d: data.diagnostics_unlinked, p: data.predictions_unlinked })
        : ''
      toast.success(t('parcelles.deleted', { name: parcelle.nom, note }))
      setConfirmDelete(null)
      load()
    } catch (e) {
      toast.error(e.response?.data?.detail || t('common.error'))
    }
  }

  async function refreshData(parcelle) {
    setRefreshingId(parcelle.id)
    try {
      await api.post(`/api/farmer/parcelles/${parcelle.id}/refresh`)
      toast.success(t('parcelles.refreshed_api'))
      load()
    } catch (e) {
      toast.error(e.response?.data?.detail || t('parcelles.err_api'))
    } finally {
      setRefreshingId(null)
    }
  }

  async function resetToBd(parcelle) {
    try {
      await api.post(`/api/farmer/parcelles/${parcelle.id}/use-bd`)
      toast.success(t('parcelles.reset_itgc'))
      load()
    } catch (e) {
      toast.error(e.response?.data?.detail || t('common.error'))
    }
  }

  const mapCenter = useMemo(() => {
    if (parcelles.length === 0) return [28.0339, 1.6596]
    const lat = parcelles.reduce((s, p) => s + p.latitude, 0) / parcelles.length
    const lng = parcelles.reduce((s, p) => s + p.longitude, 0) / parcelles.length
    return [lat, lng]
  }, [parcelles])

  const totalSurface = useMemo(
    () => parcelles.reduce((s, p) => s + (p.surface_ha || 0), 0),
    [parcelles]
  )

  if (loading) {
    return <div className="text-center py-24">
      <Loader2 className="w-8 h-8 animate-spin mx-auto text-olive-600" />
    </div>
  }

  return (
    <div className="fade-in max-w-7xl">
      <PageHeader
        title={t('farmer.parcelles')}
        subtitle={parcelles.length === 0
          ? t('parcelles.subtitle_empty')
          : t('parcelles.subtitle_count', { count: parcelles.length, ha: totalSurface.toFixed(1) })}
        actions={
          <button onClick={openCreate} className="btn-primary">
            <Plus className="w-4 h-4" /> {t('parcelles.add')}
          </button>
        }
      />

      {parcelles.length === 0 ? (
        <EmptyState onCreate={openCreate} t={t} />
      ) : (
        <div className="grid lg:grid-cols-5 gap-6">
          {/* Carte */}
          <div className="lg:col-span-3 card overflow-hidden">
            <div className="p-4 border-b border-cream-300 bg-cream-100/50">
              <h3 className="font-display text-lg">🗺️ {t('parcelles.overview')}</h3>
              <p className="text-sm text-ink-500 mt-1">
                <span className="inline-block w-3.5 h-3.5 rounded-full bg-olive-700 align-middle mr-1.5"></span>
                {t('parcelles.legend_mine')}
                <span className="mx-2">·</span>
                <span className="inline-block w-3 h-3 rounded-full bg-terra-500 align-middle mr-1.5"></span>
                {t('parcelles.legend_sites')}
              </p>
            </div>
            <div style={{ height: 680 }}>
              <MapContainer center={mapCenter} zoom={parcelles.length === 1 ? 9 : 6}
                style={{ height: '100%', width: '100%' }}>
                <TileLayer attribution='&copy; OpenStreetMap'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                {sites.map((s) => (
                  <CircleMarker key={`s-${s.id_site}`}
                    center={[s.latitude, s.longitude]}
                    radius={5} pathOptions={{
                      color: '#cc6437', fillColor: '#cc6437',
                      fillOpacity: 0.35, weight: 1,
                    }}>
                    <Popup><div className="text-sm">
                      <strong>{s.nom_site}</strong><br />{s.region}, {s.pays}
                    </div></Popup>
                  </CircleMarker>
                ))}
                {parcelles.map((p) => (
                  <Marker key={`p-${p.id}`} position={[p.latitude, p.longitude]} icon={farmerParcelIcon}>
                    <Tooltip direction="top" offset={[0, -12]}>
                      <strong>{p.nom}</strong> — {p.surface_ha} ha
                    </Tooltip>
                    <Popup minWidth={340} maxWidth={380}>
                      <ParcellePopupContent parcelle={p} />
                    </Popup>
                  </Marker>
                ))}
              </MapContainer>
            </div>
          </div>

          {/* Liste des parcelles */}
          <div className="lg:col-span-2 space-y-4 lg:max-h-[680px] lg:overflow-y-auto lg:pr-2">
            {parcelles.map((p) => (
              <ParcelleCard
                key={p.id}
                parcelle={p}
                refreshing={refreshingId === p.id}
                onEdit={() => openEdit(p)}
                onDelete={() => setConfirmDelete(p)}
                onPredict={() => navigate('/farmer/prediction', { state: { parcelle_id: p.id } })}
                onSolManual={() => setSolManualOpen(p)}
                onRefreshApi={() => refreshData(p)}
                onResetBd={() => resetToBd(p)}
              />
            ))}
          </div>
        </div>
      )}

      {/* Modal création/édition */}
      <ParcelleModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={() => load()}
        parcelle={editing}
        sites={sites}
      />

      {/* Modal saisie sol manuelle */}
      <SolManualModal
        parcelle={solManualOpen}
        onClose={() => setSolManualOpen(null)}
        onSaved={() => { setSolManualOpen(null); load() }}
      />

      {/* Confirmation suppression */}
      {confirmDelete && (
        <div className="fixed inset-0 bg-ink-950/40 flex items-center justify-center p-4 z-50">
          <div className="card-padded max-w-md w-full">
            <div className="flex items-center gap-2 mb-4">
              <AlertCircle className="w-6 h-6 text-terra-600" />
              <h2 className="font-display text-xl">{t('parcelles.confirm_delete')}</h2>
            </div>
            <p className="text-base text-ink-700 mb-4">
              {t('parcelles.confirm_delete_q', { name: confirmDelete.nom })}
            </p>
            {(confirmDelete.n_diagnostics > 0 || confirmDelete.n_predictions > 0) && (
              <div className="text-sm bg-cream-100 p-3 rounded mb-4 text-ink-600">
                {t('parcelles.confirm_links', { d: confirmDelete.n_diagnostics, p: confirmDelete.n_predictions })}
              </div>
            )}
            <div className="flex gap-2">
              <button onClick={() => doDelete(confirmDelete)} className="btn-terra flex-1">
                <Trash2 className="w-4 h-4" /> {t('common.confirm')}
              </button>
              <button onClick={() => setConfirmDelete(null)} className="btn-ghost">
                {t('common.cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ═══════════════════ Sous-composants ═══════════════════

function EmptyState({ onCreate, t }) {
  return (
    <div className="card-padded text-center py-20">
      <div className="inline-flex p-5 rounded-full bg-olive-100 text-olive-700 mb-5">
        <MapPin className="w-12 h-12" />
      </div>
      <h3 className="font-display text-2xl mb-3">{t('parcelles.empty_title')}</h3>
      <p className="text-base text-ink-600 mb-6 max-w-md mx-auto">
        {t('parcelles.empty_hint')}
      </p>
      <button onClick={onCreate} className="btn-primary">
        <Plus className="w-4 h-4" /> {t('parcelles.empty_btn')}
      </button>
    </div>
  )
}

function ParcelleCard({ parcelle, refreshing, onEdit, onDelete, onPredict,
  onSolManual, onRefreshApi, onResetBd }) {
  const { t } = useTranslation()
  const p = parcelle
  const sol = p.agronomic_data?.sol
  const climat = p.agronomic_data?.climat
  const solSrc = p.sol_source
  const climSrc = p.climat_source

  return (
    <div className="card-padded relative group hover:shadow-card transition-shadow">
      <div className="flex items-start justify-between mb-3 gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-xl leading-tight truncate">{p.nom}</h3>
          <div className="text-sm text-ink-500 flex items-center gap-1.5 mt-1">
            <MapPin className="w-4 h-4" />
            {p.latitude.toFixed(3)}, {p.longitude.toFixed(3)}
          </div>
        </div>
        <div className="flex gap-1 opacity-70 group-hover:opacity-100">
          <button onClick={onEdit} className="p-2 rounded hover:bg-olive-50 text-olive-700" title={t('common.edit')}>
            <Pencil className="w-5 h-5" />
          </button>
          <button onClick={onDelete} className="p-2 rounded hover:bg-terra-50 text-terra-600" title={t('common.delete')}>
            <Trash2 className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 mb-4 text-sm">
        <div className="flex items-center gap-2 text-ink-700">
          <Maximize2 className="w-4 h-4 text-ink-400" />
          <span><strong>{p.surface_ha}</strong> ha</span>
        </div>
        {p.nearest_site && (
          <div className="flex items-center gap-2 text-ink-700 truncate">
            <Building2 className="w-4 h-4 text-ink-400 shrink-0" />
            <span className="truncate" title={p.nearest_site.nom_site}>
              {p.distance_to_site_km} km · {p.nearest_site.region}
            </span>
          </div>
        )}
      </div>

      <div className="border-t border-cream-300 pt-3 mb-3">
        <div className="text-xs uppercase tracking-wider text-ink-500 mb-2 flex items-center justify-between">
          <span>{t('parcelles.agro_data')}</span>
          {p.data_refreshed_at && (
            <span className="text-xs text-ink-400 normal-case">
              {t('parcelles.updated', { date: new Date(p.data_refreshed_at).toLocaleDateString('fr-FR') })}
            </span>
          )}
        </div>

        <div className="text-sm flex items-center justify-between mb-2">
          <span className="flex items-center gap-2">
            <Beaker className="w-4 h-4 text-ink-400" />
            <span className="text-ink-700">{t('parcelles.soil_label')}</span>
            <SourceBadge src={solSrc} />
          </span>
          {sol && (
            <span className="text-ink-500 text-sm">
              pH {sol.ph} · MO {sol.matiere_organique}%
            </span>
          )}
        </div>

        <div className="text-sm flex items-center justify-between">
          <span className="flex items-center gap-2">
            <Thermometer className="w-4 h-4 text-ink-400" />
            <span className="text-ink-700">{t('parcelles.climate_label')}</span>
            <SourceBadge src={climSrc} />
          </span>
          {climat && (
            <span className="text-ink-500 text-sm">
              {climat.temperature_moy}°C · {climat.precipitation_totale}mm
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-3">
        <button onClick={onRefreshApi} disabled={refreshing}
          className="flex-1 text-sm px-3 py-2 rounded border border-cream-300 hover:bg-blue-50 hover:border-blue-300 flex items-center justify-center gap-1.5">
          {refreshing
            ? <><Loader2 className="w-4 h-4 animate-spin" /> {t('parcelles.fetching')}</>
            : <><Satellite className="w-4 h-4" /> API</>}
        </button>
        <button onClick={onSolManual}
          className="flex-1 text-sm px-3 py-2 rounded border border-cream-300 hover:bg-olive-50 hover:border-olive-300 flex items-center justify-center gap-1.5">
          <Edit3 className="w-4 h-4" /> {t('parcelles.sol_manual')}
        </button>
        <button onClick={onResetBd}
          className="flex-1 text-sm px-3 py-2 rounded border border-cream-300 hover:bg-cream-100 flex items-center justify-center gap-1.5">
          <Database className="w-4 h-4" /> ITGC
        </button>
      </div>

      {p.notes && (
        <div className="text-sm text-ink-600 italic mb-3 line-clamp-2">
          "{p.notes}"
        </div>
      )}

      {p.last_diagnostic && (
        <div className="text-sm bg-cream-100/70 p-3 rounded mb-3 flex items-center justify-between">
          <div>
            <div className="text-ink-500 mb-0.5">{t('parcelles.last_diag')}</div>
            <div className="font-display text-base">
              {p.last_diagnostic.score_global}/100
              <span className="text-ink-500 ml-1.5 font-normal">({p.last_diagnostic.label})</span>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center gap-4 text-sm text-ink-500 mb-3">
        <span>📋 {t('parcelles.n_diag', { n: p.n_diagnostics })}</span>
        <span>📈 {t('parcelles.n_pred', { n: p.n_predictions })}</span>
        <span className="ml-auto flex items-center gap-1.5">
          <Calendar className="w-4 h-4" />
          {new Date(p.created_at).toLocaleDateString('fr-FR')}
        </span>
      </div>

      <div className="flex gap-2 pt-3 border-t border-cream-300">
        <button onClick={onPredict}
          className="flex-1 btn-ghost text-sm py-2 justify-center">
          <Cpu className="w-4 h-4" /> {t('parcelles.predict')}
        </button>
      </div>
    </div>
  )
}

function SourceBadge({ src }) {
  const { t } = useTranslation()
  const map = {
    'vide': { key: 'parcelles.src_empty', cls: 'bg-cream-200 text-ink-500' },
    'manual': { key: 'parcelles.src_manual', cls: 'bg-olive-100 text-olive-800' },
    'api': { key: 'parcelles.src_api', cls: 'bg-blue-100 text-blue-800' },
    'bd': { key: 'parcelles.src_itgc', cls: 'bg-terra-100 text-terra-800' },
  }
  const m = map[src] || map['vide']
  return <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${m.cls}`}>
    {t(m.key)}
  </span>
}

// ═════════ Modal saisie sol manuelle ═════════

function SolManualModal({ parcelle, onClose, onSaved }) {
  const toast = useToast()
  const { t } = useTranslation()
  const [form, setForm] = useState({
    ph: 7.0, salinite: 0.5, matiere_organique: 2.0,
    azote: 0.15, phosphore: 20, potassium: 140,
    type_sol: 'Limoneux', texture: 'Moyenne',
    classification: 'Cambisol', fertilite: 'Moyen',
  })
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!parcelle) return
    const sol = parcelle.agronomic_data?.sol
    if (sol && sol.source === 'manual') {
      setForm({
        ph: sol.ph ?? 7.0, salinite: sol.salinite ?? 0.5,
        matiere_organique: sol.matiere_organique ?? 2.0,
        azote: sol.azote ?? 0.15, phosphore: sol.phosphore ?? 20,
        potassium: sol.potassium ?? 140,
        type_sol: sol.type_sol || 'Limoneux',
        texture: sol.texture || 'Moyenne',
        classification: sol.classification || 'Cambisol',
        fertilite: sol.fertilite || 'Moyen',
      })
    } else {
      setForm({
        ph: 7.0, salinite: 0.5, matiere_organique: 2.0,
        azote: 0.15, phosphore: 20, potassium: 140,
        type_sol: 'Limoneux', texture: 'Moyenne',
        classification: 'Cambisol', fertilite: 'Moyen',
      })
    }
  }, [parcelle?.id])

  if (!parcelle) return null

  async function handleSubmit() {
    setSubmitting(true)
    try {
      await api.put(`/api/farmer/parcelles/${parcelle.id}/sol`, {
        ph: Number(form.ph), salinite: Number(form.salinite),
        matiere_organique: Number(form.matiere_organique),
        azote: Number(form.azote), phosphore: Number(form.phosphore),
        potassium: Number(form.potassium),
        type_sol: form.type_sol, texture: form.texture,
        classification: form.classification, fertilite: form.fertilite,
      })
      toast.success(t('parcelles.soil_saved'))
      onSaved && onSaved()
    } catch (e) {
      toast.error(e.response?.data?.detail || t('common.error'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-ink-950/40 flex items-center justify-center p-4 z-50">
      <div className="card max-w-2xl w-full max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-cream-300 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2">
            <Beaker className="w-6 h-6 text-olive-700" />
            <h2 className="font-display text-2xl">{t('parcelles.modal_soil_title', { name: parcelle.nom })}</h2>
          </div>
          <button onClick={onClose} className="p-2 rounded hover:bg-cream-200 text-xl leading-none">
            <span className="sr-only">{t('parcelles.close')}</span>×
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="text-sm text-ink-600 bg-cream-100 p-3 rounded">
            {t('parcelles.modal_soil_hint')}
          </div>

          <div className="grid grid-cols-3 gap-4">
            <NumField label={t('parcelles.f_ph')} suffix=""
              min={RANGES.ph.min} max={RANGES.ph.max} step={RANGES.ph.step}
              value={form.ph} onChange={v => setForm({ ...form, ph: v })} />
            <NumField label={t('parcelles.f_salinity')} suffix="dS/m"
              min={RANGES.salinite.min} max={RANGES.salinite.max} step={RANGES.salinite.step}
              value={form.salinite} onChange={v => setForm({ ...form, salinite: v })} />
            <NumField label={t('parcelles.f_mo')} suffix="%"
              min={RANGES.matiere_organique.min} max={RANGES.matiere_organique.max} step={RANGES.matiere_organique.step}
              value={form.matiere_organique} onChange={v => setForm({ ...form, matiere_organique: v })} />
          </div>
          <div className="grid grid-cols-3 gap-4">
            <NumField label={t('parcelles.f_n')} suffix="%"
              min={RANGES.azote.min} max={RANGES.azote.max} step={RANGES.azote.step}
              value={form.azote} onChange={v => setForm({ ...form, azote: v })} />
            <NumField label={t('parcelles.f_p')} suffix="mg/kg"
              min={RANGES.phosphore.min} max={RANGES.phosphore.max} step={1}
              value={form.phosphore} onChange={v => setForm({ ...form, phosphore: v })} />
            <NumField label={t('parcelles.f_k')} suffix="mg/kg"
              min={RANGES.potassium.min} max={RANGES.potassium.max} step={1}
              value={form.potassium} onChange={v => setForm({ ...form, potassium: v })} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">{t('parcelles.f_soil_type')}</label>
              <select value={form.type_sol} onChange={e => setForm({ ...form, type_sol: e.target.value })} className="input">
                {TYPES_SOL.map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            </div>
            <div>
              <label className="label">{t('parcelles.f_texture')}</label>
              <select value={form.texture} onChange={e => setForm({ ...form, texture: e.target.value })} className="input">
                {TEXTURES.map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">{t('parcelles.f_classification')}</label>
              <select value={form.classification} onChange={e => setForm({ ...form, classification: e.target.value })} className="input">
                {CLASSIFICATIONS_WRB.map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            </div>
            <div>
              <label className="label">{t('parcelles.f_fertility')}</label>
              <select value={form.fertilite} onChange={e => setForm({ ...form, fertilite: e.target.value })} className="input">
                {FERTILITES.map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            </div>
          </div>

          <div className="flex gap-2 pt-4 border-t border-cream-300">
            <button onClick={handleSubmit} disabled={submitting} className="btn-primary flex-1">
              {submitting ? <><Loader2 className="w-4 h-4 animate-spin" /> {t('parcelles.saving')}</>
                : <><Edit3 className="w-4 h-4" /> {t('parcelles.save_soil')}</>}
            </button>
            <button onClick={onClose} disabled={submitting} className="btn-ghost">
              {t('common.cancel')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function NumField({ label, suffix, value, onChange, ...rest }) {
  return (
    <div>
      <label className="label">{label}{suffix && <span className="text-ink-400 font-normal"> ({suffix})</span>}</label>
      <input type="number" value={value} onChange={e => onChange(e.target.value)} className="input" {...rest} />
    </div>
  )
}

// ════════════════ Popup détaillé d'une parcelle ════════════════
function ParcellePopupContent({ parcelle: p }) {
  const { t } = useTranslation()
  const sol = p.agronomic_data?.sol
  const climat = p.agronomic_data?.climat
  const [location, setLocation] = useState(null)
  const [locLoading, setLocLoading] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function fetchLoc() {
      setLocLoading(true)
      try {
        const url = `https://nominatim.openstreetmap.org/reverse?` +
          `lat=${p.latitude}&lon=${p.longitude}&format=json&accept-language=fr&zoom=10`
        const r = await fetch(url)
        const d = await r.json()
        if (cancelled) return
        const a = d.address || {}
        setLocation({
          wilaya: a.state || a.province || a.region || '—',
          daira: a.county || a.municipality || a.district || '—',
          commune: a.city || a.town || a.village || a.suburb || '—',
          country: a.country || 'Algérie',
        })
      } catch {
        if (!cancelled) setLocation(null)
      } finally {
        if (!cancelled) setLocLoading(false)
      }
    }
    fetchLoc()
    return () => { cancelled = true }
  }, [p.latitude, p.longitude])

  return (
    <div className="text-sm space-y-3 min-w-[320px] max-w-[360px]">
      <div className="border-b border-cream-300 pb-2">
        <div className="font-display text-lg text-olive-800 flex items-center gap-2">
          ⭐ {p.nom}
        </div>
        <div className="text-xs text-ink-500 mt-0.5">
          {t('parcelles.created_on', { date: new Date(p.created_at).toLocaleDateString('fr-FR') })}
        </div>
      </div>

      <div>
        <div className="font-semibold text-ink-700 mb-1.5 text-sm">📍 {t('parcelles.position')}</div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
          <PopupRow label={t('parcelles.latitude')} value={p.latitude.toFixed(5)} />
          <PopupRow label={t('parcelles.longitude')} value={p.longitude.toFixed(5)} />
          <PopupRow label={t('parcelles.surface')} value={`${p.surface_ha} ha`} />
          {p.nearest_site && (
            <PopupRow label={t('parcelles.site_itgc')} value={`${p.distance_to_site_km} km`} />
          )}
        </div>
        <div className="mt-1.5 text-xs">
          {locLoading && (
            <div className="text-ink-400 italic">{t('parcelles.loading_wilaya')}</div>
          )}
          {location && (
            <div className="grid grid-cols-1 gap-y-1">
              <PopupRow label={t('parcelles.wilaya')} value={location.wilaya} />
              <PopupRow label={t('parcelles.daira')} value={location.daira} />
              <PopupRow label={t('parcelles.commune')} value={location.commune} />
            </div>
          )}
          {p.nearest_site && (
            <div className="mt-1">
              <PopupRow label={t('parcelles.near_site')} value={p.nearest_site.nom_site} />
            </div>
          )}
        </div>
      </div>

      <div>
        <div className="font-semibold text-ink-700 mb-1.5 flex items-center gap-1 text-sm">
          🧪 {t('parcelles.soil')}
          {p.sol_source && (
            <span className="text-xs px-1.5 py-0.5 rounded bg-cream-200 text-ink-600 font-normal ml-1">
              {p.sol_source}
            </span>
          )}
        </div>
        {sol ? (
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            <PopupRow label="pH" value={sol.ph} />
            <PopupRow label={t('parcelles.f_salinity')} value={sol.salinite} suffix="dS/m" />
            <PopupRow label={t('parcelles.mo')} value={sol.matiere_organique} suffix="%" />
            <PopupRow label={t('parcelles.n')} value={sol.azote} suffix="%" />
            <PopupRow label={t('parcelles.p')} value={sol.phosphore} suffix="mg/kg" />
            <PopupRow label={t('parcelles.k')} value={sol.potassium} suffix="mg/kg" />
            <PopupRow label={t('parcelles.soil_type')} value={sol.type_sol} colSpan />
            <PopupRow label={t('parcelles.f_texture')} value={sol.texture} />
            <PopupRow label={t('parcelles.f_fertility')} value={sol.fertilite} />
            <PopupRow label={t('parcelles.classification')} value={sol.classification} colSpan />
          </div>
        ) : (
          <div className="text-ink-400 italic text-xs">{t('parcelles.no_soil')}</div>
        )}
      </div>

      <div>
        <div className="font-semibold text-ink-700 mb-1.5 flex items-center gap-1 text-sm">
          ☁️ {t('parcelles.climate')}
          {p.climat_source && (
            <span className="text-xs px-1.5 py-0.5 rounded bg-cream-200 text-ink-600 font-normal ml-1">
              {p.climat_source}
            </span>
          )}
        </div>
        {climat ? (
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            <PopupRow label={t('parcelles.t_moy')} value={climat.temperature_moy} suffix="°C" />
            <PopupRow label={t('parcelles.t_min')} value={climat.temperature_min} suffix="°C" />
            <PopupRow label={t('parcelles.t_max')} value={climat.temperature_max} suffix="°C" />
            <PopupRow label={t('parcelles.precip')} value={climat.precipitation_totale} suffix="mm/an" />
            <PopupRow label={t('parcelles.humidity')} value={climat.humidite_moyenne} suffix="%" />
            <PopupRow label={t('parcelles.radiation')} value={climat.rayonnement_solaire} suffix="MJ" />
            <PopupRow label={t('parcelles.wind')} value={climat.vent_moyen} suffix="m/s" />
            <PopupRow label={t('parcelles.aridity')}
              value={climat.score_aridite != null ? Number(climat.score_aridite).toFixed(2) : null} />
            <PopupRow label={t('parcelles.clim_class')} value={climat.classe_climatique} colSpan />
            <PopupRow label={t('parcelles.agro_zone')} value={climat.zone_agro} />
            <PopupRow label={t('parcelles.ref_year')} value={climat.annee} />
          </div>
        ) : (
          <div className="text-ink-400 italic text-xs">{t('parcelles.no_climate')}</div>
        )}
      </div>

      <div className="border-t border-cream-300 pt-2 text-xs text-ink-600 flex justify-between">
        <span>📋 {t('parcelles.diag_count', { n: p.n_diagnostics })}</span>
        <span>📈 {t('parcelles.pred_count', { n: p.n_predictions })}</span>
      </div>
    </div>
  )
}

function PopupRow({ label, value, suffix, colSpan = false }) {
  const isEmpty = value === undefined || value === null || value === ''
  return (
    <div className={`flex justify-between gap-1 ${colSpan ? 'col-span-2' : ''}`}>
      <span className="text-ink-500">{label}</span>
      <span className="font-mono text-ink-800 text-right truncate" title={String(value ?? '')}>
        {isEmpty
          ? <span className="text-ink-400 italic">—</span>
          : <>{value}{suffix && <span className="text-ink-400 ml-0.5">{suffix}</span>}</>}
      </span>
    </div>
  )
}