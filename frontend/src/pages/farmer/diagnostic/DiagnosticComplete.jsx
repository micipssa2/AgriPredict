import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { MapContainer, TileLayer, Marker, CircleMarker, Popup, Polygon } from 'react-leaflet'
import api from '../../../api/client'
import { useToast } from '../../../store/toast'
import MapPicker from '../../../components/farmer/MapPicker'
import LocationInfo from '../../../components/farmer/LocationInfo'
import {
  ArrowLeft, Loader2, MapPin, FlaskConical, Phone, Mail,
  CheckCircle2, AlertCircle, Building2,
} from 'lucide-react'

export default function DiagnosticComplete({ onBack, parcelle_id = null }) {
  const toast = useToast()
  const { t } = useTranslation()
  const [parcelles, setParcelles] = useState([])
  const [field, setField] = useState({
    mode: 'new', parcelle_id: null, parcelle: null,
    polygon: [], area_ha: 0, centroid: null, point: null, closed: false,
  })
  const [plan, setPlan] = useState(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    api.get('/api/farmer/parcelles')
      .then(({ data }) => setParcelles(data || []))
      .catch(() => setParcelles([]))
  }, [])

  async function generatePlan() {
    if (!field.point) {
      toast.warning(t('diagnostic.complete.warn_pick')); return
    }
    if (field.mode === 'existing') {
      toast.warning(t('diagnostic.complete.warn_need_polygon')); return
    }
    if (!field.closed) {
      toast.warning(t('diagnostic.complete.warn_close')); return
    }
    setLoading(true)
    setPlan(null)
    try {
      const pid = field.parcelle_id || parcelle_id
      const { data } = await api.post(
        `/api/farmer/diagnostic/complete/sampling-plan`,
        {
          latitude: field.point.lat,
          longitude: field.point.lng,
          surface_ha: field.area_ha,
          polygon: field.polygon,
          ...(pid ? { parcelle_id: Number(pid) } : {}),
        },
      )
      setPlan({ ...data, field_polygon: field.polygon })
      toast.success(t('diagnostic.complete.plan_ok', { n: data.n_points, ha: field.area_ha.toFixed(2) }))
    } catch (err) {
      toast.error(err.response?.data?.detail || t('diagnostic.complete.err_plan'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fade-in max-w-7xl">
      <div className="mb-6">
        <button onClick={onBack} className="btn-ghost mb-3 text-xs">
          <ArrowLeft className="w-4 h-4" /> {t('diagnostic.complete.back')}
        </button>
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-md bg-olive-100 text-olive-800">
            <FlaskConical className="w-7 h-7" />
          </div>
          <div>
            <h1 className="font-display text-3xl text-olive-950 leading-tight">{t('diagnostic.complete.title')}</h1>
            <p className="text-sm text-ink-600">{t('diagnostic.complete.subtitle')}</p>
          </div>
        </div>
      </div>

      {!plan && (
        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            <MapPicker onChange={setField} parcelles={parcelles} />
            {field.mode === 'existing' && (
              <div className="card-padded bg-amber-50 border border-amber-200">
                <p className="text-xs text-amber-900 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{t('diagnostic.complete.amber_note')}</span>
                </p>
              </div>
            )}
          </div>
          <div className="space-y-4">
            <LocationInfo
              point={field.point}
              area_ha={field.area_ha}
              polygon={field.polygon}
              closed={field.closed}
            />

            <div className="card-padded">
              <h3 className="font-display text-base mb-3 flex items-center gap-2">
                <FlaskConical className="w-5 h-5 text-olive-700" />
                {t('diagnostic.complete.steps')}
              </h3>
              <ol className="space-y-2 text-sm text-ink-700">
                <li className="flex gap-2"><span className="text-olive-700 font-bold">1.</span><span>{t('diagnostic.complete.step1')}</span></li>
                <li className="flex gap-2"><span className="text-olive-700 font-bold">2.</span><span>{t('diagnostic.complete.step2')}</span></li>
                <li className="flex gap-2"><span className="text-olive-700 font-bold">3.</span><span>{t('diagnostic.complete.step3')}</span></li>
                <li className="flex gap-2"><span className="text-olive-700 font-bold">4.</span><span>{t('diagnostic.complete.step4')}</span></li>
                <li className="flex gap-2"><span className="text-olive-700 font-bold">5.</span><span>{t('diagnostic.complete.step5')}</span></li>
              </ol>
            </div>

            <button onClick={generatePlan} disabled={!field.point || !field.closed || loading}
              className="btn-primary w-full py-3 text-base">
              {loading ? <><Loader2 className="w-5 h-5 animate-spin" /> {t('diagnostic.complete.generating')}</>
                : <><FlaskConical className="w-5 h-5" /> {t('diagnostic.complete.generate')}</>}
            </button>
          </div>
        </div>
      )}

      {plan && (
        <div className="space-y-5 fade-in">
          <div className="flex justify-between items-center flex-wrap gap-3">
            <div className="text-sm text-ink-500">
              📍 {t('diagnostic.complete.center')} : {plan.center.lat.toFixed(4)}, {plan.center.lon.toFixed(4)} •
              {' '}{t('diagnostic.complete.surface')} : {plan.surface_ha?.toFixed(3) || "?"} ha • {plan.n_points} {t('diagnostic.complete.points')}
            </div>
            <div className="flex gap-2">
              <button onClick={() => { setPlan(null); }} className="btn-ghost text-xs">
                {t('diagnostic.complete.new_plan')}
              </button>
            </div>
          </div>

          <div className="card overflow-hidden" style={{ height: 480 }}>
            <MapContainer center={[plan.center.lat, plan.center.lon]} zoom={17}
              style={{ height: '100%', width: '100%' }}>
              <TileLayer
                attribution='&copy; OpenStreetMap'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              {plan.field_polygon && plan.field_polygon.length >= 3 && (
                <Polygon
                  positions={plan.field_polygon.map(p => [p.lat, p.lng])}
                  pathOptions={{ color: '#62712e', weight: 3, fillColor: '#9ba954', fillOpacity: 0.2 }}
                />
              )}
              <Marker position={[plan.center.lat, plan.center.lon]} />
              {plan.sampling_points.map((p) => (
                <CircleMarker key={p.id}
                  center={[p.lat, p.lon]}
                  radius={6} fillOpacity={0.8}
                  color="#cc6437" fillColor="#cc6437">
                  <Popup>
                    <div className="text-xs">
                      <strong>{p.label}</strong><br />
                      {t('diagnostic.complete.lat')} : {p.lat}<br />
                      {t('diagnostic.complete.lon')} : {p.lon}
                    </div>
                  </Popup>
                </CircleMarker>
              ))}
            </MapContainer>
          </div>

          <div className="card-padded">
            <h3 className="font-display text-xl mb-4">📋 {t('diagnostic.complete.instructions')}</h3>
            <div className="space-y-3">
              {plan.instructions.map((step) => (
                <div key={step.step} className="flex gap-3">
                  <div className="shrink-0 w-8 h-8 rounded-full bg-olive-700 text-white flex items-center justify-center font-bold text-sm">
                    {step.step}
                  </div>
                  <div className="flex-1">
                    <div className="font-medium text-sm">{step.title}</div>
                    <p className="text-sm text-ink-600 mt-0.5">{step.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card-padded">
            <h3 className="font-display text-xl mb-4 flex items-center gap-2">
              <Building2 className="w-5 h-5 text-olive-700" /> {t('diagnostic.complete.labs')}
            </h3>
            <div className="space-y-3">
              {plan.laboratories.map((lab, i) => (
                <div key={i} className="p-4 border border-cream-300 rounded-md">
                  <div className="flex items-start justify-between flex-wrap gap-3">
                    <div>
                      <div className="font-medium">{lab.name}</div>
                      <div className="text-xs text-ink-500 mt-0.5">{lab.city}</div>
                      <div className="text-sm text-ink-700 mt-2">
                        <strong>{t('diagnostic.complete.analyses')} :</strong> {lab.analyses}
                      </div>
                      <div className="flex gap-4 mt-2 text-xs">
                        {lab.phone && <span className="flex items-center gap-1 text-ink-600">
                          <Phone className="w-3 h-3" /> {lab.phone}
                        </span>}
                        {lab.email && <span className="flex items-center gap-1 text-ink-600">
                          <Mail className="w-3 h-3" /> {lab.email}
                        </span>}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-ink-500">{t('diagnostic.complete.cost_est')}</div>
                      <div className="font-display text-2xl text-terra-600">
                        {lab.estimated_cost_da.toLocaleString('fr-FR')}
                      </div>
                      <div className="text-xs text-ink-500">DA</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
