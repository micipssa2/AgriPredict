import { useEffect, useState } from 'react'
import api from '../../api/client'
import { useTranslation } from 'react-i18next'
import {
    MapPin, Compass, Mountain, Maximize2, Move, Building2, Hash,
} from 'lucide-react'

/**
 * Bloc d'infos de localisation, à côté de la carte.
 *
 * Props :
 *   point: {lat, lng} | null    — le point d'analyse
 *   area_ha: number             — surface du polygone (0 si pas fermé)
 *   polygon: [{lat,lng}]        — points du polygone (pour bbox)
 *   closed: boolean
 */
export default function LocationInfo({ point, area_ha = 0, polygon = [], closed = false }) {
    const { t } = useTranslation()
    const [region, setRegion] = useState(null)
    const [nearestSite, setNearestSite] = useState(null)
    const [sites, setSites] = useState([])

    // Charge la liste des sites une seule fois
    useEffect(() => {
        api.get('/api/farmer/dashboard/sites')
            .then(({ data }) => setSites(Array.isArray(data) ? data : []))
            .catch(() => { })
    }, [])

    // Reverse-geocoding via Nominatim (gratuit, sans clé)
    useEffect(() => {
        if (!point) { setRegion(null); return }
        const ctrl = new AbortController()
        fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${point.lat}&lon=${point.lng}&zoom=10&addressdetails=1`,
            { signal: ctrl.signal, headers: { 'Accept-Language': 'fr' } }
        )
            .then(r => r.json())
            .then(d => setRegion(d.address || null))
            .catch(() => { })
        return () => ctrl.abort()
    }, [point?.lat, point?.lng])

    // Calcul du site le plus proche
    useEffect(() => {
        if (!point || sites.length === 0) { setNearestSite(null); return }
        let best = null, bestD = Infinity
        sites.forEach(s => {
            if (s.latitude == null || s.longitude == null) return
            const d = haversine(point.lat, point.lng, s.latitude, s.longitude)
            if (d < bestD) { bestD = d; best = { ...s, distance_km: d } }
        })
        setNearestSite(best)
    }, [point, sites])

    if (!point && !closed) {
        return (
            <div className="card-padded text-center text-ink-500 py-8">
                <MapPin className="w-8 h-8 mx-auto opacity-30 mb-2" />
                <p className="text-sm">{t('locinfo.empty')}</p>
            </div>
        )
    }

    // Périmètre du polygone (si fermé)
    const perim_m = closed && polygon.length >= 3 ? perimeter(polygon) : 0

    return (
        <div className="card-padded space-y-3">
            <h3 className="font-display text-base flex items-center gap-2 mb-1">
                <MapPin className="w-4 h-4 text-olive-700" /> {t('locinfo.title')}
            </h3>

            {/* Coordonnées */}
            {point && (
                <Row icon={<Compass />} label={t('locinfo.gps')}
                    value={<span className="font-mono">{point.lat.toFixed(5)}, {point.lng.toFixed(5)}</span>} />
            )}

            {/* Région via Nominatim */}
            {region && (
                <>
                    {region.country && (
                        <Row icon={<Building2 />} label={t('locinfo.country')} value={region.country} />
                    )}
                    {(region.state || region.region) && (
                        <Row icon={<Hash />} label={t('locinfo.region')}
                            value={region.state || region.region} />
                    )}
                    {(region.county || region.city || region.town || region.village) && (
                        <Row icon={<MapPin />} label={t('locinfo.locality')}
                            value={region.county || region.city || region.town || region.village} />
                    )}
                </>
            )}

            {/* Surface */}
            {closed && area_ha > 0 && (
                <Row icon={<Maximize2 />} label={t('locinfo.surface')}
                    value={
                        <span>
                            <strong className="font-display text-base">{area_ha.toFixed(3)}</strong>
                            <span className="text-xs text-ink-500 ml-1">ha</span>
                            <span className="text-xs text-ink-400 ml-2">({(area_ha * 10000).toFixed(0)} m²)</span>
                        </span>
                    } />
            )}

            {/* Périmètre */}
            {closed && perim_m > 0 && (
                <Row icon={<Move />} label={t('locinfo.perimeter')}
                    value={`${perim_m.toFixed(0)} m`} />
            )}

            {/* Site de référence le plus proche */}
            {nearestSite && (
                <div className="pt-3 mt-2 border-t border-cream-300">
                    <div className="text-xs uppercase tracking-wider text-ink-500 mb-1.5">
                        {t('locinfo.nearest')}
                    </div>
                    <div className="text-sm font-medium">{nearestSite.nom_site}</div>
                    <div className="text-xs text-ink-600 flex items-center gap-2 mt-1 flex-wrap">
                        <span>📍 {nearestSite.region}</span>
                        <span className="text-ink-400">·</span>
                        <span>⛰️ {nearestSite.altitude} m</span>
                        <span className="text-ink-400">·</span>
                        <span>📏 {nearestSite.distance_km.toFixed(1)} km</span>
                    </div>
                </div>
            )}
        </div>
    )
}

function Row({ icon, label, value }) {
    return (
        <div className="flex items-start gap-2.5">
            <div className="text-olive-700 mt-0.5 shrink-0">
                {icon && <span className="block w-4 h-4">{icon}</span>}
            </div>
            <div className="flex-1 min-w-0">
                <div className="text-xs uppercase tracking-wider text-ink-500">{label}</div>
                <div className="text-sm">{value}</div>
            </div>
        </div>
    )
}

// Haversine en km
function haversine(lat1, lon1, lat2, lon2) {
    const R = 6371
    const toRad = d => d * Math.PI / 180
    const dLat = toRad(lat2 - lat1)
    const dLon = toRad(lon2 - lon1)
    const a = Math.sin(dLat / 2) ** 2
        + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
    return 2 * R * Math.asin(Math.sqrt(a))
}

// Périmètre du polygone en mètres
function perimeter(points) {
    if (!points || points.length < 2) return 0
    let p = 0
    for (let i = 0; i < points.length; i++) {
        const j = (i + 1) % points.length
        p += haversine(points[i].lat, points[i].lng, points[j].lat, points[j].lng) * 1000
    }
    return p
}