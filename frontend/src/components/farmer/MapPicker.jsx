import { useTranslation } from 'react-i18next'
import { useState, useEffect, useMemo } from 'react'
import {
  MapContainer, TileLayer, Marker, Polygon, Polyline, CircleMarker,
  useMapEvents, useMap,
} from 'react-leaflet'
import L from 'leaflet'
import {
  Trash2, Check, Undo2, MapPin, Pencil, Folder, Plus, Star,
} from 'lucide-react'

// Fix icônes Leaflet
delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
})

// Sommets du polygone : petits cercles terra
const vertexIcon = L.divIcon({
  className: '',
  html: '<div style="width:12px;height:12px;background:#cc6437;border:2px solid white;border-radius:50%;box-shadow:0 0 4px rgba(0,0,0,0.4);"></div>',
  iconSize: [12, 12],
  iconAnchor: [6, 6],
})

// Icône pour les parcelles existantes : étoile olive
const parcelleIcon = L.divIcon({
  className: '',
  html: '<div style="width:24px;height:24px;display:flex;align-items:center;justify-content:center;background:#9ba954;color:white;border:2px solid white;border-radius:50%;box-shadow:0 1px 4px rgba(0,0,0,0.3);font-size:13px;line-height:1;">★</div>',
  iconSize: [24, 24],
  iconAnchor: [12, 12],
})

const parcelleSelectedIcon = L.divIcon({
  className: '',
  html: '<div style="width:30px;height:30px;display:flex;align-items:center;justify-content:center;background:#cc6437;color:white;border:3px solid white;border-radius:50%;box-shadow:0 2px 6px rgba(0,0,0,0.4);font-size:16px;line-height:1;">★</div>',
  iconSize: [30, 30],
  iconAnchor: [15, 15],
})

// ════════════════ HELPERS GÉOMÉTRIQUES ════════════════

export function computeAreaHectares(points) {
  if (!points || points.length < 3) return 0
  const R = 6371000
  const n = points.length
  const lat0 = points.reduce((s, p) => s + p.lat, 0) / n
  const cosLat = Math.cos(lat0 * Math.PI / 180)
  const xy = points.map(p => ({
    x: p.lng * Math.PI / 180 * R * cosLat,
    y: p.lat * Math.PI / 180 * R,
  }))
  let area = 0
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    area += xy[i].x * xy[j].y - xy[j].x * xy[i].y
  }
  return Math.abs(area) / 2 / 10000
}

export function computeCentroid(points) {
  if (!points || points.length === 0) return null
  const lat = points.reduce((s, p) => s + p.lat, 0) / points.length
  const lng = points.reduce((s, p) => s + p.lng, 0) / points.length
  return { lat, lng }
}

/** Test si un point est dans un polygone (ray casting) */
export function isPointInPolygon(point, polygon) {
  if (!polygon || polygon.length < 3) return true
  let inside = false
  const n = polygon.length
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = polygon[i].lng, yi = polygon[i].lat
    const xj = polygon[j].lng, yj = polygon[j].lat
    const intersect = ((yi > point.lat) !== (yj > point.lat)) &&
      (point.lng < (xj - xi) * (point.lat - yi) / (yj - yi) + xi)
    if (intersect) inside = !inside
  }
  return inside
}

// ════════════════ HANDLERS ════════════════

function ClickHandler({ onClick, enabled }) {
  useMapEvents({
    click(e) {
      if (!enabled) return
      onClick({ lat: e.latlng.lat, lng: e.latlng.lng })
    },
  })
  return null
}

function FlyTo({ coords, zoom = 14 }) {
  const map = useMap()
  useEffect(() => {
    if (coords) map.setView([coords.lat, coords.lng], Math.max(map.getZoom(), zoom))
  }, [coords])
  return null
}

// ════════════════ COMPOSANT PRINCIPAL ════════════════

/**
 * MapPicker v2 — sélection parcelle existante OU dessin d'une nouvelle.
 *
 * Modes :
 *  - 'existing' : choix d'une parcelle déjà créée (par clic carte ou liste)
 *  - 'new'      : tracé d'un polygone + point d'analyse comme avant
 *
 * Props :
 *   onChange(payload) où payload = {
 *     mode: 'existing' | 'new',
 *     parcelle_id?: number,         // si mode='existing'
 *     parcelle?: object,            // l'objet parcelle complet
 *     polygon: [{lat,lng}],
 *     area_ha, centroid,
 *     point: {lat,lng}|null,
 *     closed,
 *   }
 *   parcelles : array de {id, nom, latitude, longitude, surface_ha, agronomic_data}
 *               passée par le parent (chargée depuis /api/farmer/parcelles)
 *   height (défaut 420)
 *   defaultCenter
 */
export default function MapPicker({
  onChange, height = 420, defaultCenter,
  parcelles = [],
}) {
  const { t } = useTranslation()
  const hasParcelles = parcelles && parcelles.length > 0
  // Onglet actif : si pas de parcelles, on force "new"
  const [tab, setTab] = useState(hasParcelles ? 'existing' : 'new')

  // ─── Mode "existing" : parcelle choisie
  const [selectedId, setSelectedId] = useState(null)

  // ─── Mode "new" : polygone + point comme avant
  const [polygon, setPolygon] = useState([])
  const [closed, setClosed] = useState(false)
  const [point, setPoint] = useState(null)
  const [step, setStep] = useState('polygon') // 'polygon' | 'point'

  // Auto-switch sur 'new' si pas de parcelles
  useEffect(() => {
    if (!hasParcelles && tab === 'existing') setTab('new')
  }, [hasParcelles])

  // Centre carte selon contexte
  const selectedParcelle = useMemo(
    () => parcelles.find((p) => p.id === selectedId) || null,
    [parcelles, selectedId]
  )

  const center = (() => {
    if (tab === 'existing' && selectedParcelle) {
      return { lat: selectedParcelle.latitude, lng: selectedParcelle.longitude }
    }
    if (polygon[0]) return polygon[0]
    if (point) return point
    if (hasParcelles) {
      const lat = parcelles.reduce((s, p) => s + p.latitude, 0) / parcelles.length
      const lng = parcelles.reduce((s, p) => s + p.longitude, 0) / parcelles.length
      return { lat, lng }
    }
    return defaultCenter || { lat: 28.0339, lng: 1.6596 }
  })()

  // ─── Émission unifiée ───
  function emitExisting(parcelle) {
    if (!parcelle) {
      onChange && onChange({
        mode: 'existing', parcelle_id: null, parcelle: null,
        polygon: [], area_ha: 0, centroid: null,
        point: null, closed: false,
      })
      return
    }
    const pt = { lat: parcelle.latitude, lng: parcelle.longitude }
    onChange && onChange({
      mode: 'existing',
      parcelle_id: parcelle.id,
      parcelle,
      polygon: [],
      area_ha: parcelle.surface_ha || 0,
      centroid: pt,
      point: pt,
      closed: true,
    })
  }

  function emitNew(poly, isClosed, pt) {
    const area_ha = isClosed && poly.length >= 3 ? computeAreaHectares(poly) : 0
    const centroid = poly.length > 0 ? computeCentroid(poly) : null
    onChange && onChange({
      mode: 'new',
      parcelle_id: null,
      parcelle: null,
      polygon: poly, area_ha, centroid,
      point: pt, closed: isClosed,
    })
  }

  // ─── Switch d'onglet : on RESET et on ré-émet le bon état ───
  function switchTab(t) {
    if (t === tab) return
    setTab(t)
    if (t === 'existing') {
      setPolygon([]); setClosed(false); setPoint(null); setStep('polygon')
      emitExisting(selectedParcelle)
    } else {
      setSelectedId(null)
      emitNew(polygon, closed, point)
    }
  }

  function selectParcelle(p) {
    setSelectedId(p.id)
    emitExisting(p)
  }

  function handleMapClick(c) {
    if (tab !== 'new') return
    if (step === 'polygon') {
      if (closed) return
      const pts = [...polygon, c]
      setPolygon(pts)
      emitNew(pts, false, point)
    } else {
      setPoint(c)
      emitNew(polygon, closed, c)
    }
  }

  function closePolygon() {
    if (polygon.length < 3) return
    setClosed(true); setStep('point')
    emitNew(polygon, true, point)
  }

  function undo() {
    if (step === 'point' && point) {
      setPoint(null); emitNew(polygon, closed, null); return
    }
    if (closed) {
      setClosed(false); setStep('polygon'); emitNew(polygon, false, point); return
    }
    const pts = polygon.slice(0, -1)
    setPolygon(pts); emitNew(pts, false, point)
  }

  function reset() {
    setPolygon([]); setClosed(false); setPoint(null); setStep('polygon')
    emitNew([], false, null)
  }

  function backToPolygon() {
    setStep('polygon'); setClosed(false); setPoint(null)
    emitNew(polygon, false, null)
  }

  const pointOutside = closed && point && !isPointInPolygon(point, polygon)

  let instruction = ''
  if (tab === 'new') {
    if (step === 'polygon' && polygon.length === 0) instruction = t('mappicker.poly0')
    else if (step === 'polygon' && polygon.length === 1) instruction = t('mappicker.poly1')
    else if (step === 'polygon' && polygon.length === 2) instruction = t('mappicker.poly2')
    else if (step === 'polygon' && polygon.length >= 3 && !closed) instruction = t('mappicker.poly3', { n: polygon.length })
    else if (step === 'point' && !point) instruction = t('mappicker.point0')
    else if (step === 'point' && point && pointOutside) instruction = t('mappicker.point_out')
    else if (step === 'point' && point) instruction = t('mappicker.point_ok')
  } else {
    if (!selectedParcelle) instruction = t('mappicker.exist0')
    else instruction = t('mappicker.exist_ok', { name: selectedParcelle.nom })
  }

  return (
    <div className="space-y-3">
      {/* ─── Onglets ─── */}
      <div className="flex gap-1 bg-cream-100 rounded-md p-1 w-fit">
        <button
          onClick={() => switchTab('existing')}
          disabled={!hasParcelles}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors ${
            tab === 'existing'
              ? 'bg-white shadow-sm text-olive-800'
              : 'text-ink-600 hover:text-ink-800'
          } ${!hasParcelles ? 'opacity-50 cursor-not-allowed' : ''}`}
        >
          <Folder className="w-3.5 h-3.5" />
          {t('mappicker.my_parcelles')} {hasParcelles && `(${parcelles.length})`}
        </button>
        <button
          onClick={() => switchTab('new')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors ${
            tab === 'new'
              ? 'bg-white shadow-sm text-olive-800'
              : 'text-ink-600 hover:text-ink-800'
          }`}
        >
          <Plus className="w-3.5 h-3.5" />
          {t('mappicker.new_draw')}
        </button>
      </div>

      {/* ─── ONGLET "EXISTING" : liste de parcelles ─── */}
      {tab === 'existing' && hasParcelles && (
        <div className="card-padded bg-olive-50/50">
          <div className="max-h-32 overflow-y-auto space-y-1">
            {parcelles.map((p) => (
              <button
                key={p.id}
                onClick={() => selectParcelle(p)}
                className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-left text-xs transition-colors ${
                  selectedId === p.id
                    ? 'bg-olive-700 text-white'
                    : 'hover:bg-olive-100 text-ink-700'
                }`}
              >
                <Star className={`w-3.5 h-3.5 ${selectedId === p.id ? 'fill-white' : 'text-olive-600'}`} />
                <span className="font-medium flex-1 truncate">{p.nom}</span>
                <span className={selectedId === p.id ? 'text-olive-100' : 'text-ink-500'}>
                  {(p.surface_ha || 0).toFixed(2)} ha
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ─── ONGLET "NEW" : stepper + actions ─── */}
      {tab === 'new' && (
        <>
          <div className="flex items-center gap-2 text-xs">
            <StepBadge active={step === 'polygon'} done={closed}
              icon={<Pencil className="w-3.5 h-3.5" />} label={t('mappicker.step1')} />
            <span className="text-ink-400">→</span>
            <StepBadge active={step === 'point'} done={!!point && !pointOutside}
              icon={<MapPin className="w-3.5 h-3.5" />} label={t('mappicker.step2')}
              disabled={!closed} />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-ink-700 flex-1 min-w-[180px]">{instruction}</span>
            <div className="flex gap-1.5 flex-wrap">
              {step === 'polygon' && polygon.length >= 3 && !closed && (
                <button onClick={closePolygon} className="btn-primary text-xs px-3 py-1.5">
                  <Check className="w-3.5 h-3.5" /> {t('mappicker.close_field')}
                </button>
              )}
              {step === 'point' && (
                <button onClick={backToPolygon} className="btn-ghost text-xs px-3 py-1.5">
                  <Pencil className="w-3.5 h-3.5" /> {t('mappicker.edit_field')}
                </button>
              )}
              {(polygon.length > 0 || point) && (
                <button onClick={undo} className="btn-ghost text-xs px-3 py-1.5">
                  <Undo2 className="w-3.5 h-3.5" /> {t('mappicker.undo')}
                </button>
              )}
              {(polygon.length > 0 || point) && (
                <button onClick={reset} className="btn-ghost text-xs px-3 py-1.5 text-terra-700">
                  <Trash2 className="w-3.5 h-3.5" /> {t('mappicker.clear')}
                </button>
              )}
            </div>
          </div>
        </>
      )}

      {/* ─── Bandeau instruction (mode existing) ─── */}
      {tab === 'existing' && (
        <div className="text-xs text-ink-700 px-1">{instruction}</div>
      )}

      {/* ─── CARTE ─── */}
      <div className="card overflow-hidden" style={{ height }}>
        <MapContainer
          center={[center.lat, center.lng]}
          zoom={
            tab === 'existing'
              ? (selectedParcelle ? 13 : (hasParcelles ? 7 : 5))
              : (polygon.length > 0 || point ? 14 : 5)
          }
          style={{
            height: '100%', width: '100%',
            cursor: tab === 'new' ? 'crosshair' : 'grab',
          }}
        >
          <TileLayer
            attribution='&copy; OpenStreetMap'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <ClickHandler onClick={handleMapClick} enabled={tab === 'new'} />

          {tab === 'new' && polygon[0] && <FlyTo coords={polygon[0]} zoom={14} />}
          {tab === 'existing' && selectedParcelle && (
            <FlyTo coords={{ lat: selectedParcelle.latitude, lng: selectedParcelle.longitude }} zoom={13} />
          )}

          {/* ─── MODE "EXISTING" : étoiles des parcelles existantes ─── */}
          {tab === 'existing' && parcelles.map((p) => (
            <Marker
              key={`pe-${p.id}`}
              position={[p.latitude, p.longitude]}
              icon={selectedId === p.id ? parcelleSelectedIcon : parcelleIcon}
              eventHandlers={{ click: () => selectParcelle(p) }}
            />
          ))}

          {tab === 'existing' && selectedParcelle && (
            <CircleMarker
              center={[selectedParcelle.latitude, selectedParcelle.longitude]}
              radius={Math.min(40, Math.sqrt((selectedParcelle.surface_ha || 1) * 10000 / Math.PI) / 8)}
              pathOptions={{ color: '#cc6437', weight: 2, fillColor: '#cc6437', fillOpacity: 0.15 }}
            />
          )}

          {/* ─── MODE "NEW" : polygone + sommets + point ─── */}
          {tab === 'new' && polygon.map((p, i) => (
            <Marker key={`v${i}`} position={[p.lat, p.lng]} icon={vertexIcon} />
          ))}

          {tab === 'new' && !closed && polygon.length >= 2 && (
            <Polyline
              positions={polygon.map(p => [p.lat, p.lng])}
              pathOptions={{ color: '#cc6437', weight: 3, dashArray: '8 4' }}
            />
          )}

          {tab === 'new' && closed && polygon.length >= 3 && (
            <Polygon
              positions={polygon.map(p => [p.lat, p.lng])}
              pathOptions={{
                color: '#62712e', weight: 3,
                fillColor: '#9ba954', fillOpacity: 0.25,
              }}
            />
          )}

          {tab === 'new' && point && <Marker position={[point.lat, point.lng]} />}
        </MapContainer>
      </div>
    </div>
  )
}

function StepBadge({ active, done, icon, label, disabled }) {
  let cls = 'flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium '
  if (done) cls += 'bg-olive-100 text-olive-800'
  else if (active) cls += 'bg-olive-700 text-white'
  else if (disabled) cls += 'bg-cream-200 text-ink-400'
  else cls += 'bg-cream-200 text-ink-600'
  return <span className={cls}>{icon}{label}</span>
}
