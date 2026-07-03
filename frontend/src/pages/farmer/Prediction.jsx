import { useState, useEffect, useMemo, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import api from '../../api/client'
import { useToast } from '../../store/toast'
import { useAuth } from '../../store/auth'
import PageHeader from '../../components/common/PageHeader'
import MapPicker from '../../components/farmer/MapPicker'
import LocationInfo from '../../components/farmer/LocationInfo'
import FormField from '../../components/common/FormField'
import {
  TYPES_IRRIGATION, SYSTEMES_CULTURE, NIVEAUX_INTRANT, TYPES_TRAITEMENT,
  TYPES_SOL, TEXTURES, CLASSIFICATIONS_WRB, FERTILITES, RANGES,
} from '../../utils/mlVocabulary'
import {
  Cpu, Loader2, TrendingUp, MapPin, Sprout, CloudSun, Sliders,
  Layers, Award, BarChart3, Coins, Lightbulb, Leaf, Map as MapIcon,
  AlertTriangle,
} from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'

// Map backend risk_level → libellé traduit
function riskLabel(t, level) {
  if (level === 'Faible') return t('prediction.risk_low')
  if (level === 'Moyen') return t('prediction.risk_medium')
  return t('prediction.risk_high')
}

export default function FarmerPrediction() {
  const toast = useToast()
  const location = useLocation()
  const { setSession } = useAuth()
  const { t, i18n } = useTranslation()
  const locale = 'fr-FR'

  const [locMode, setLocMode] = useState('parcelle')
  const [parcelles, setParcelles] = useState([])
  const [selectedParcelleId, setSelectedParcelleId] = useState(
    location.state?.parcelle_id || null
  )
  const [field, setField] = useState({
    polygon: [], area_ha: 0, centroid: null, point: null, closed: false,
  })
  const [allGenotypes, setAllGenotypes] = useState([])
  const [overrideSoil, setOverrideSoil] = useState(false)
  const [especesML, setEspecesML] = useState([])

  const [form, setForm] = useState({
    id_categorie: '', id_espece: '', id_genotype: '',
    type_irrigation: 'Pluvial', quantite_irrigation: 0, freq_irrigation: 0,
    fertilisation_azote: 50, fertilisation_phosphore: 25, fertilisation_potassium: 25,
    nb_apports_N: 1, type_traitement: 'Aucun', dose_traitement: 0,
    systeme_culture: 'Standard', niveau_intrant: 'Moyen',
    date_semis: new Date().getFullYear() + '-10-15',
    ph: '', salinite: '', matiere_organique: '',
    azote: '', phosphore: '', potassium: '',
    type_sol: 'Limoneux', texture: 'Moyenne',
    classification: 'Cambisol', fertilite: 'Moyen',
  })

  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [previewData, setPreviewData] = useState(null)
  const [previewLoading, setPreviewLoading] = useState(false)

  useEffect(() => {
    api.get('/api/farmer/diagnostic/genotypes')
      .then(({ data }) => setAllGenotypes(Array.isArray(data) ? data : []))
      .catch(() => toast.error(t('prediction.err_genotypes')))
    api.get('/api/farmer/parcelles')
      .then(({ data }) => {
        const arr = Array.isArray(data) ? data : []
        setParcelles(arr)
        if (arr.length === 0) setLocMode('manual')
      })
      .catch(() => setLocMode('manual'))
    api.get('/api/ml/especes')
      .then(({ data }) => setEspecesML(Array.isArray(data) ? data : []))
      .catch(() => { toast.warning(t('prediction.err_ml')); setEspecesML([]) })
  }, [])

  const especesMLNames = useMemo(() =>
    new Set(especesML.map(e => normalizeName(e.espece))), [especesML])

  const selectedParcelle = useMemo(
    () => parcelles.find(p => p.id === Number(selectedParcelleId)) || null,
    [parcelles, selectedParcelleId]
  )

  const effectivePoint = useMemo(() => {
    if (locMode === 'parcelle' && selectedParcelle)
      return { lat: selectedParcelle.latitude, lng: selectedParcelle.longitude }
    return field.point
  }, [locMode, selectedParcelle, field.point])

  const categories = useMemo(() => {
    const map = new Map()
    allGenotypes.forEach(g => {
      if (g.id_categorie && !map.has(g.id_categorie))
        map.set(g.id_categorie, g.nom_categorie || `Categorie ${g.id_categorie}`)
    })
    return [...map.entries()].map(([id, nom]) => ({ id, nom }))
  }, [allGenotypes])

  const especes = useMemo(() => {
    if (!form.id_categorie) return []
    const map = new Map()
    allGenotypes.filter(g => g.id_categorie === Number(form.id_categorie))
      .forEach(g => { if (!map.has(g.id_espece)) map.set(g.id_espece, g.nom_commun) })
    return [...map.entries()]
      .filter(([_, nom]) => especesMLNames.has(normalizeName(nom)))
      .map(([id, nom]) => ({ id, nom }))
  }, [allGenotypes, form.id_categorie, especesMLNames])

  const categoriesML = useMemo(() => {
    if (especesMLNames.size === 0) return categories
    return categories.filter(c =>
      allGenotypes.some(g =>
        g.id_categorie === c.id && especesMLNames.has(normalizeName(g.nom_commun))
      )
    )
  }, [categories, allGenotypes, especesMLNames])

  const genotypes = useMemo(() => {
    if (!form.id_espece) return []
    return allGenotypes.filter(g => g.id_espece === Number(form.id_espece))
  }, [allGenotypes, form.id_espece])

  const selectedGenotype = useMemo(() =>
    allGenotypes.find(g => g.id_genotype === Number(form.id_genotype)),
    [allGenotypes, form.id_genotype]
  )

  const readyToSubmit = effectivePoint && form.id_genotype

  useEffect(() => {
    if (!effectivePoint) { setPreviewData(null); return }
    setPreviewLoading(true)
    const params = { latitude: effectivePoint.lat, longitude: effectivePoint.lng }
    if (locMode === 'parcelle' && selectedParcelle) params.parcelle_id = selectedParcelle.id
    api.get('/api/farmer/predict/preview', { params })
      .then(({ data }) => setPreviewData(data))
      .catch(() => setPreviewData(null))
      .finally(() => setPreviewLoading(false))
  }, [effectivePoint?.lat, effectivePoint?.lng, locMode, selectedParcelle?.id])

  async function onSubmit(e) {
    e.preventDefault()
    if (!effectivePoint) {
      toast.warning(locMode === 'parcelle' ? t('prediction.warn_pick_parcelle') : t('prediction.warn_pick_point'))
      return
    }
    if (!form.id_genotype) { toast.warning(t('prediction.warn_pick_variete')); return }
    setLoading(true); setResult(null)
    try {
      const payload = {
        latitude: effectivePoint.lat, longitude: effectivePoint.lng,
        id_genotype: Number(form.id_genotype),
        type_irrigation: form.type_irrigation,
        quantite_irrigation: Number(form.quantite_irrigation || 0),
        freq_irrigation: Number(form.freq_irrigation || 0),
        fertilisation_azote: Number(form.fertilisation_azote || 0),
        fertilisation_phosphore: Number(form.fertilisation_phosphore || 0),
        fertilisation_potassium: Number(form.fertilisation_potassium || 0),
        nb_apports_N: Number(form.nb_apports_N || 1),
        type_traitement: form.type_traitement || 'Aucun',
        dose_traitement: Number(form.dose_traitement || 0),
        systeme_culture: form.systeme_culture,
        niveau_intrant: form.niveau_intrant,
        date_semis: form.date_semis,
      }
      if (locMode === 'parcelle' && selectedParcelle) payload.parcelle_id = selectedParcelle.id
      if (overrideSoil && form.ph) {
        Object.assign(payload, {
          ph: Number(form.ph), salinite: Number(form.salinite || 0.5),
          matiere_organique: Number(form.matiere_organique || 2),
          azote: Number(form.azote || 0.1),
          phosphore: parseInt(form.phosphore || 20, 10),
          potassium: parseInt(form.potassium || 140, 10),
          texture: form.texture || 'Moyenne',
          type_sol: form.type_sol || 'Limoneux',
          classification: form.classification || 'Cambisol',
          fertilite: form.fertilite || 'Moyen',
        })
      }
      const { data } = await api.post('/api/farmer/predict', payload)
      setResult(data)
      toast.success(t('prediction.toast_yield', { val: data.rendement_qha }))
      try {
        const { data: me } = await api.get('/api/auth/me')
        const token = localStorage.getItem('token')
        setSession(me, token)
      } catch (_) { }
    } catch (e) {
      const detail = e.response?.data?.detail
      if (typeof detail === 'object' && detail?.especes_disponibles)
        toast.error(`${detail.message} ${t('prediction.species_available', { list: detail.especes_disponibles.join(', ') })}`)
      else toast.error(detail || t('prediction.err_predict'))
    } finally { setLoading(false) }
  }

  const climateSubtitle = previewLoading ? t('prediction.loading')
    : !effectivePoint ? t('prediction.awaiting_pos')
      : previewData?.climat?.source === 'parcelle' ? t('prediction.stored_parcelle')
        : previewData?.climat?.source === 'api' ? 'Open-Meteo'
          : previewData?.climat?.source === 'bd' ? t('prediction.ref_itgc') : t('prediction.unavailable')

  const soilSubtitle = overrideSoil ? t('prediction.manual_input')
    : previewLoading ? t('prediction.loading')
      : !effectivePoint ? t('prediction.awaiting_pos')
        : previewData?.sol?.source === 'parcelle' ? t('prediction.stored_parcelle')
          : previewData?.sol?.source === 'api' ? 'SoilGrids'
            : previewData?.sol?.source === 'bd' ? t('prediction.ref_itgc') : t('prediction.unavailable')

  return (
    <div className="fade-in w-full">
      <PageHeader title={t('prediction.page_title')} />

      <form onSubmit={onSubmit}>
        <div className="grid grid-cols-3 gap-5 items-start">

          {/* ══ COL 1 ══ */}
          <div className="space-y-5">

            <Block icon={<MapPin />} title={t('prediction.loc_title')} color="olive">
              <div className="flex gap-2 mb-3 p-1 bg-cream-100 rounded-md">
                <button type="button" onClick={() => setLocMode('parcelle')}
                  disabled={parcelles.length === 0}
                  className={`flex-1 py-2 px-3 rounded text-sm font-medium transition-colors ${locMode === 'parcelle' ? 'bg-white text-olive-800 shadow-sm' : 'text-ink-600 hover:text-ink-800'} ${parcelles.length === 0 ? 'opacity-50 cursor-not-allowed' : ''}`}>
                  <Leaf className="w-4 h-4 inline mr-1" />
                  {t('prediction.my_parcelles')}{parcelles.length > 0 && ` (${parcelles.length})`}
                </button>
                <button type="button" onClick={() => setLocMode('manual')}
                  className={`flex-1 py-2 px-3 rounded text-sm font-medium transition-colors ${locMode === 'manual' ? 'bg-white text-olive-800 shadow-sm' : 'text-ink-600 hover:text-ink-800'}`}>
                  <MapIcon className="w-4 h-4 inline mr-1" />
                  {t('prediction.draw_on_map')}
                </button>
              </div>

              {locMode === 'parcelle' && (
                parcelles.length === 0 ? (
                  <p className="text-sm text-ink-600 bg-cream-100 p-3 rounded">
                    {t('prediction.no_parcelle_hint')}
                  </p>
                ) : (
                  <div className="space-y-2">
                    <select className="input" value={selectedParcelleId || ''}
                      onChange={(e) => setSelectedParcelleId(e.target.value)}>
                      <option value="">{t('prediction.choose_parcelle')}</option>
                      {parcelles.map(p => (
                        <option key={p.id} value={p.id}>
                          {p.nom} ({p.surface_ha} ha{p.nearest_site ? ` · ${p.nearest_site.region}` : ''})
                        </option>
                      ))}
                    </select>
                    {selectedParcelle && (
                      <div className="text-sm bg-olive-50 border border-olive-200 rounded p-3">
                        <div className="flex items-center gap-1.5 text-olive-800 font-medium">
                          <MapPin className="w-3.5 h-3.5" />{selectedParcelle.nom}
                        </div>
                        <div className="text-ink-500 text-xs mt-0.5">
                          {selectedParcelle.latitude.toFixed(4)}, {selectedParcelle.longitude.toFixed(4)}
                          {selectedParcelle.nearest_site && (
                            <> · {selectedParcelle.nearest_site.nom_site} ({selectedParcelle.distance_to_site_km} km)</>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )
              )}
              {locMode === 'manual' && (
                <div className="space-y-3">
                  <MapPicker onChange={setField} />
                  <LocationInfo point={field.point} area_ha={field.area_ha}
                    polygon={field.polygon} closed={field.closed} />
                </div>
              )}
            </Block>

            <Block icon={<Sprout />} title={t('prediction.geno_title')}
              subtitle={t('prediction.geno_subtitle', { count: especes.length })} color="olive">
              <div className="space-y-3">
                <FormField label={t('prediction.category')} type="select" required
                  options={[{ value: '', label: t('prediction.choose') },
                  ...categoriesML.map(c => ({ value: c.id, label: c.nom }))]}
                  value={form.id_categorie}
                  onChange={(v) => setForm({ ...form, id_categorie: v, id_espece: '', id_genotype: '' })} />
                <FormField label={t('prediction.species')} type="select" required disabled={!form.id_categorie}
                  options={[{ value: '', label: t('prediction.choose') },
                  ...especes.map(e => ({ value: e.id, label: e.nom }))]}
                  value={form.id_espece}
                  onChange={(v) => setForm({ ...form, id_espece: v, id_genotype: '' })} />
                <FormField label={t('prediction.variety')} type="select" required disabled={!form.id_espece}
                  options={[{ value: '', label: t('prediction.choose') },
                  ...genotypes.map(g => ({ value: g.id_genotype, label: g.nom_variete }))]}
                  value={form.id_genotype}
                  onChange={(v) => setForm({ ...form, id_genotype: v })} />
              </div>
              {selectedGenotype && (
                <div className="mt-3 p-3 rounded-md bg-olive-100/60 grid grid-cols-3 gap-2 text-sm">
                  <div><div className="text-ink-500">{t('prediction.potential')}</div>
                    <div className="font-medium">{selectedGenotype.potentiel_rendement} q/ha</div></div>
                  <div><div className="text-ink-500">{t('prediction.tol_drought')}</div>
                    <div className="font-medium">{selectedGenotype.tolerance_secheresse}/10</div></div>
                  <div><div className="text-ink-500">{t('prediction.tol_heat')}</div>
                    <div className="font-medium">{selectedGenotype.tolerance_chaleur}/10</div></div>
                </div>
              )}
            </Block>

            <Block icon={<CloudSun />} title={t('prediction.climate_title')} subtitle={climateSubtitle} color="terra-light">
              {previewLoading ? (
                <div className="text-sm text-ink-500 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> {t('prediction.loading')}
                </div>
              ) : !effectivePoint ? (
                <p className="text-sm text-ink-400 italic">{t('prediction.pick_pos_climate')}</p>
              ) : previewData?.climat ? (
                <ClimatValuesGrid climat={previewData.climat} t={t} />
              ) : (
                <p className="text-sm text-terra-700">{t('prediction.no_climate')}</p>
              )}
            </Block>
            <button type="submit" disabled={loading || !readyToSubmit}
              className="btn-primary w-full py-4 text-lg shadow-lg">
              {loading
                ? <><Loader2 className="w-5 h-5 animate-spin" /> {t('prediction.btn_predicting')}</>
                : <><Cpu className="w-5 h-5" /> {t('prediction.btn_launch')}</>}
            </button>
          </div>

          {/* ══ COL 2 ══ */}
          <div className="space-y-5">

            <Block icon={<Layers />} title={t('prediction.soil_title')} subtitle={soilSubtitle} color="terra">
              {!overrideSoil && (
                <>
                  {previewLoading ? (
                    <div className="text-sm text-ink-500 flex items-center gap-2 mb-2">
                      <Loader2 className="w-4 h-4 animate-spin" /> {t('prediction.loading')}
                    </div>
                  ) : !effectivePoint ? (
                    <p className="text-sm text-ink-400 italic mb-2">{t('prediction.pick_pos_soil')}</p>
                  ) : previewData?.sol ? (
                    <SolValuesGrid sol={previewData.sol} t={t} />
                  ) : (
                    <p className="text-sm text-terra-700 mb-2">{t('prediction.no_soil')}</p>
                  )}
                </>
              )}
              <label className="flex items-center gap-2 cursor-pointer text-sm mt-2 pt-2 border-t border-cream-300">
                <input type="checkbox" checked={overrideSoil}
                  onChange={(e) => setOverrideSoil(e.target.checked)} />
                <span>{t('prediction.enter_own')}</span>
              </label>
              {overrideSoil && (
                <div className="space-y-2 mt-2">
                  <div className="grid grid-cols-3 gap-2">
                    <FormField label="pH" type="number" min={RANGES.ph.min} max={RANGES.ph.max} step={RANGES.ph.step}
                      value={form.ph} onChange={(v) => setForm({ ...form, ph: v })} placeholder="7.2" />
                    <FormField label={t('prediction.f_salinity')} type="number" min={RANGES.salinite.min} max={RANGES.salinite.max}
                      step={RANGES.salinite.step} suffix="dS/m"
                      value={form.salinite} onChange={(v) => setForm({ ...form, salinite: v })} />
                    <FormField label={t('prediction.f_mo')} type="number" min={RANGES.matiere_organique.min}
                      max={RANGES.matiere_organique.max} step={RANGES.matiere_organique.step} suffix="%"
                      value={form.matiere_organique} onChange={(v) => setForm({ ...form, matiere_organique: v })} />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <FormField label="N" type="number" min={RANGES.azote.min} max={RANGES.azote.max}
                      step={RANGES.azote.step} suffix="%"
                      value={form.azote} onChange={(v) => setForm({ ...form, azote: v })} />
                    <FormField label="P" type="number" integer min={RANGES.phosphore.min}
                      max={RANGES.phosphore.max} suffix="mg/kg"
                      value={form.phosphore} onChange={(v) => setForm({ ...form, phosphore: v })} />
                    <FormField label="K" type="number" integer min={RANGES.potassium.min}
                      max={RANGES.potassium.max} suffix="mg/kg"
                      value={form.potassium} onChange={(v) => setForm({ ...form, potassium: v })} />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <FormField label={t('prediction.f_soil_type')} type="select" options={TYPES_SOL}
                      value={form.type_sol} onChange={(v) => setForm({ ...form, type_sol: v })} />
                    <FormField label={t('prediction.f_texture')} type="select" options={TEXTURES}
                      value={form.texture} onChange={(v) => setForm({ ...form, texture: v })} />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <FormField label={t('prediction.f_classification_wrb')} type="select" options={CLASSIFICATIONS_WRB}
                      value={form.classification} onChange={(v) => setForm({ ...form, classification: v })} />
                    <FormField label={t('prediction.f_fertility')} type="select" options={FERTILITES}
                      value={form.fertilite} onChange={(v) => setForm({ ...form, fertilite: v })} />
                  </div>
                </div>
              )}
            </Block>

            <Block icon={<Sliders />} title={t('prediction.practices_title')} subtitle="" color="ink">
              <div className="space-y-3">
                <div>
                  <label className="block text-sm font-medium text-ink-700 mb-1.5">{t('prediction.sowing_date')}</label>
                  <DatePickerCalendar value={form.date_semis} locale={locale} t={t}
                    onChange={(v) => setForm({ ...form, date_semis: v })} />
                </div>

                <div className="border border-cream-300 rounded-md p-3 bg-cream-100/50">
                  <div className="text-sm font-medium mb-2">{t('prediction.irrigation')}</div>
                  <div className="grid grid-cols-3 gap-2">
                    <FormField label={t('prediction.f_type')} type="select" options={TYPES_IRRIGATION}
                      value={form.type_irrigation}
                      onChange={(v) => setForm({ ...form, type_irrigation: v })} />
                    <FormField label={t('prediction.f_quantity')} type="number" integer
                      min={RANGES.quantite_irrigation.min} max={RANGES.quantite_irrigation.max} suffix="mm"
                      value={form.quantite_irrigation}
                      onChange={(v) => setForm({ ...form, quantite_irrigation: v })} />
                    <FormField label={t('prediction.f_frequency')} type="number" integer
                      min={RANGES.freq_irrigation.min} max={RANGES.freq_irrigation.max} suffix="/sem."
                      value={form.freq_irrigation}
                      onChange={(v) => setForm({ ...form, freq_irrigation: v })} />
                  </div>
                </div>

                <div className="border border-cream-300 rounded-md p-3 bg-cream-100/50">
                  <div className="text-sm font-medium mb-2">{t('prediction.fert_npk')}</div>
                  <div className="grid grid-cols-4 gap-2">
                    <FormField label={t('prediction.f_nitrogen')} type="number" integer
                      min={RANGES.fertilisation_azote.min} max={RANGES.fertilisation_azote.max} suffix="kg/ha"
                      value={form.fertilisation_azote}
                      onChange={(v) => setForm({ ...form, fertilisation_azote: v })} />
                    <FormField label={t('prediction.f_phosphorus')} type="number" integer
                      min={RANGES.fertilisation_phosphore.min} max={RANGES.fertilisation_phosphore.max} suffix="kg/ha"
                      value={form.fertilisation_phosphore}
                      onChange={(v) => setForm({ ...form, fertilisation_phosphore: v })} />
                    <FormField label={t('prediction.f_potassium')} type="number" integer
                      min={RANGES.fertilisation_potassium.min} max={RANGES.fertilisation_potassium.max} suffix="kg/ha"
                      value={form.fertilisation_potassium}
                      onChange={(v) => setForm({ ...form, fertilisation_potassium: v })} />
                    <FormField label={t('prediction.f_n_inputs')} type="number" integer
                      min={RANGES.nb_apports_N.min} max={RANGES.nb_apports_N.max} suffix="x"
                      value={form.nb_apports_N}
                      onChange={(v) => setForm({ ...form, nb_apports_N: v })} />
                  </div>
                </div>

                <div className="border border-cream-300 rounded-md p-3 bg-cream-100/50">
                  <div className="text-sm font-medium mb-2">{t('prediction.treatment')}</div>
                  <div className="grid grid-cols-2 gap-2">
                    <FormField label={t('prediction.f_type')} type="select" options={TYPES_TRAITEMENT}
                      value={form.type_traitement}
                      onChange={(v) => setForm({ ...form, type_traitement: v })} />
                    <FormField label={t('prediction.f_dose')} type="number"
                      min={RANGES.dose_traitement.min} max={RANGES.dose_traitement.max}
                      step={RANGES.dose_traitement.step} suffix="L/ha"
                      value={form.dose_traitement}
                      onChange={(v) => setForm({ ...form, dose_traitement: v })} />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <FormField label={t('prediction.crop_system')} type="select" options={SYSTEMES_CULTURE}
                    value={form.systeme_culture}
                    onChange={(v) => setForm({ ...form, systeme_culture: v })} />
                  <FormField label={t('prediction.input_level')} type="select" options={NIVEAUX_INTRANT}
                    value={form.niveau_intrant}
                    onChange={(v) => setForm({ ...form, niveau_intrant: v })} />
                </div>
              </div>
            </Block>
          </div>

          {/* ══ COL 3 : Resultats ══ */}
          <div className="space-y-5 lg:sticky lg:top-4 lg:self-start">

            {!result && !loading && especesML.length === 0 && (
              <div className="card-padded bg-terra-50 border-terra-200">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-5 h-5 text-terra-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-display text-lg text-terra-900">{t('prediction.no_ml_title')}</p>
                    <p className="text-sm text-terra-700 mt-1">{t('prediction.no_ml_hint')}</p>
                  </div>
                </div>
              </div>
            )}

            {!result && !loading && especesML.length > 0 && (
              <div className="card-padded text-center py-24 text-ink-400">
                <Cpu className="w-12 h-12 mx-auto mb-3 opacity-25" />
                <p className="font-display text-lg text-ink-600">{t('prediction.results')}</p>
                <p className="text-sm mt-1">{t('prediction.results_hint')}</p>
              </div>
            )}

            {loading && (
              <div className="card-padded text-center py-24">
                <Cpu className="w-12 h-12 mb-3 mx-auto text-olive-600 animate-pulse" />
                <p className="font-display text-lg text-ink-700">{t('prediction.computing')}</p>
              </div>
            )}

            {result && (
              <>
                <div className="card p-5 border-l-4 border-olive-600">
                  <div className="flex items-center gap-2 mb-4">
                    <TrendingUp className="w-5 h-5 text-olive-700" />
                    <h3 className="font-display text-lg">{t('prediction.yield_predicted')}</h3>
                  </div>
                  <div className="font-display text-5xl text-olive-900 mb-1">
                    {result.rendement_qha}
                    <span className="text-xl text-ink-500 ml-2">q/ha</span>
                  </div>
                  <p className="text-sm text-ink-500">{result.espece}</p>
                </div>

                <div className="card p-5 border-l-4 border-terra-400">
                  <div className="flex items-center gap-2 mb-4">
                    <Award className="w-5 h-5 text-terra-600" />
                    <h3 className="font-display text-lg">{t('prediction.harvest_quality')}</h3>
                  </div>
                  <div className="font-display text-5xl text-terra-800 mb-1">
                    {(result.qualite_globale * 100).toFixed(0)}
                    <span className="text-xl text-ink-500 ml-2">/ 100</span>
                  </div>
                  <div className="w-full bg-cream-200 rounded-full h-2.5 mt-2">
                    <div className="bg-terra-500 h-2.5 rounded-full transition-all"
                      style={{ width: `${(result.qualite_globale * 100).toFixed(0)}%` }} />
                  </div>
                </div>

                <div className={`card p-4 ${result.risk_level === 'Faible' ? 'bg-olive-50 border-olive-300'
                  : result.risk_level === 'Moyen' ? 'bg-cream-100 border-cream-400'
                    : 'bg-terra-50 border-terra-300'}`}>
                  <div className="flex items-center justify-between">
                    <span className="text-base font-medium">{t('prediction.risk_level')}</span>
                    <span className={`text-lg font-display font-bold ${result.risk_level === 'Faible' ? 'text-olive-800'
                      : result.risk_level === 'Moyen' ? 'text-ink-700' : 'text-terra-800'}`}>
                      {riskLabel(t, result.risk_level)}
                    </span>
                  </div>
                </div>

                {result.cost_estimate && (
                  <div className="card p-5">
                    <div className="flex items-center gap-2 mb-3">
                      <Coins className="w-5 h-5 text-terra-600" />
                      <h4 className="font-display text-lg">{t('prediction.cost_estimate')}</h4>
                    </div>
                    <div className="font-display text-3xl text-terra-700 mb-3">
                      {result.cost_estimate.total_da_ha?.toLocaleString(locale) || 0}
                      <span className="text-base ml-1">DA/ha</span>
                    </div>
                    <dl className="text-sm space-y-1.5">
                      {Object.entries(result.cost_estimate.details || {}).map(([k, v]) => (
                        <div key={k} className="flex justify-between border-b border-cream-200 pb-1">
                          <dt className="text-ink-500 capitalize">{k.replace(/_/g, ' ')}</dt>
                          <dd className="font-medium text-ink-800">{v?.toLocaleString(locale) || 0} DA</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}

                {Array.isArray(result.practice_importance) && result.practice_importance.length > 0 && (
                  <div className="card p-5">
                    <div className="flex items-center gap-2 mb-3">
                      <BarChart3 className="w-5 h-5 text-olive-700" />
                      <h4 className="font-display text-lg">{t('prediction.most_influential')}</h4>
                    </div>
                    <ResponsiveContainer width="100%" height={200}>
                      <BarChart data={result.practice_importance} layout="vertical"
                        margin={{ top: 5, right: 10, bottom: 5, left: 90 }}>
                        <CartesianGrid stroke="#e8e8e0" />
                        <XAxis type="number" stroke="#888879" fontSize={12} unit="%" />
                        <YAxis type="category" dataKey="practice" stroke="#888879" fontSize={12} width={85} />
                        <Tooltip contentStyle={{ background: '#fff', border: '1px solid #d4d4c8', borderRadius: 6 }} />
                        <Bar dataKey="impact_pct" fill="#62712e" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}

                <div className="card p-5 bg-olive-50 border-olive-200">
                  <div className="flex items-center gap-2 mb-2">
                    <Lightbulb className="w-5 h-5 text-olive-700" />
                    <h4 className="font-display text-base">{t('prediction.practical_advice')}</h4>
                  </div>
                  <p className="text-base text-ink-800 leading-relaxed">
                    {result.risk_level === 'Faible'
                      ? t('prediction.advice_low', { val: result.rendement_qha })
                      : result.risk_level === 'Moyen'
                        ? t('prediction.advice_medium')
                        : t('prediction.advice_high')}
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      </form>
    </div>
  )
}

// ════════════════ HELPERS ════════════════
function normalizeName(name) {
  if (!name) return ''
  return name.toString()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().trim().replace(/\s+/g, '_')
}

function Block({ icon, title, subtitle, color, children }) {
  const border = {
    olive: 'border-l-4 border-olive-600',
    'terra-light': 'border-l-4 border-terra-300',
    terra: 'border-l-4 border-terra-500',
    ink: 'border-l-4 border-ink-700',
  }
  const iconColor = {
    olive: 'text-olive-700', 'terra-light': 'text-terra-500',
    terra: 'text-terra-600', ink: 'text-ink-800',
  }
  return (
    <div className={`card p-4 ${border[color]}`}>
      <div className="flex items-start gap-2 mb-3">
        <div className={`${iconColor[color]} mt-0.5 w-5 h-5`}>{icon}</div>
        <div>
          <h3 className="font-display text-base">{title}</h3>
          {subtitle && <p className="text-xs text-ink-500">{subtitle}</p>}
        </div>
      </div>
      {children}
    </div>
  )
}

function ClimatValuesGrid({ climat, t }) {
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
      <ValueItem label={t('prediction.cl_tmoy')} value={climat.temperature_moy} suffix="C" />
      <ValueItem label={t('prediction.cl_tminmax')} value={climat.temperature_min != null ? `${climat.temperature_min} / ${climat.temperature_max}` : null} suffix="C" />
      <ValueItem label={t('prediction.cl_precip')} value={climat.precipitation_totale} suffix="mm/an" />
      <ValueItem label={t('prediction.cl_humidity')} value={climat.humidite_moyenne} suffix="%" />
      <ValueItem label={t('prediction.cl_radiation')} value={climat.rayonnement_solaire} suffix="MJ" />
      <ValueItem label={t('prediction.cl_wind')} value={climat.vent_moyen} suffix="m/s" />
      <ValueItem label={t('prediction.cl_class')} value={climat.classe_climatique} colSpan />
      <ValueItem label={t('prediction.cl_agro')} value={climat.zone_agro} colSpan />
    </div>
  )
}

function SolValuesGrid({ sol, t }) {
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm mb-2">
      <ValueItem label="pH" value={sol.ph} />
      <ValueItem label={t('prediction.f_salinity')} value={sol.salinite} suffix="dS/m" />
      <ValueItem label={t('prediction.so_mo')} value={sol.matiere_organique} suffix="%" />
      <ValueItem label={t('prediction.so_n')} value={sol.azote} suffix="%" />
      <ValueItem label={t('prediction.so_p')} value={sol.phosphore} suffix="mg/kg" />
      <ValueItem label={t('prediction.so_k')} value={sol.potassium} suffix="mg/kg" />
      <ValueItem label={t('prediction.so_type')} value={sol.type_sol} />
      <ValueItem label={t('prediction.f_texture')} value={sol.texture} />
      <ValueItem label={t('prediction.so_classification')} value={sol.classification} colSpan />
      <ValueItem label={t('prediction.f_fertility')} value={sol.fertilite} colSpan />
    </div>
  )
}

function ValueItem({ label, value, suffix, colSpan = false }) {
  if (value === undefined || value === null || value === '') return null
  return (
    <div className={`flex flex-col ${colSpan ? 'col-span-2' : ''}`}>
      <span className="text-[11px] uppercase tracking-wider text-ink-400">{label}</span>
      <span className="font-mono text-sm text-ink-800">
        {value}{suffix && <span className="text-ink-400 ml-0.5 text-xs">{suffix}</span>}
      </span>
    </div>
  )
}

function DatePickerCalendar({ value, onChange, locale, t }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const today = new Date()
  const parsed = value ? new Date(value + 'T00:00:00') : new Date(today.getFullYear(), 9, 15)
  const [viewYear, setViewYear] = useState(parsed.getFullYear())
  const [viewMonth, setViewMonth] = useState(parsed.getMonth())
  const selectedDate = value ? new Date(value + 'T00:00:00') : null

  const monthsRaw = t('prediction.months_short', { returnObjects: true })
  const daysRaw = t('prediction.days_short', { returnObjects: true })
  const MONTHS = Array.isArray(monthsRaw) ? monthsRaw : []
  const DAYS = Array.isArray(daysRaw) ? daysRaw : []

  const firstDay = new Date(viewYear, viewMonth, 1).getDay()
  const startOffset = (firstDay + 6) % 7
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  const cells = [...Array(startOffset).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)]

  useEffect(() => {
    if (!open) return
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  function prevMonth() {
    if (viewMonth === 0) { setViewMonth(11); setViewYear(y => y - 1) }
    else setViewMonth(m => m - 1)
  }
  function nextMonth() {
    if (viewMonth === 11) { setViewMonth(0); setViewYear(y => y + 1) }
    else setViewMonth(m => m + 1)
  }
  function select(day) {
    if (!day) return
    const mm = String(viewMonth + 1).padStart(2, '0')
    const dd = String(day).padStart(2, '0')
    onChange(`${viewYear}-${mm}-${dd}`)
    setOpen(false)
  }
  const isSelected = (day) =>
    selectedDate && day &&
    selectedDate.getFullYear() === viewYear &&
    selectedDate.getMonth() === viewMonth &&
    selectedDate.getDate() === day

  const displayLabel = selectedDate
    ? selectedDate.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
    : t('prediction.choose_date')

  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen(o => !o)}
        className="input flex items-center gap-2 text-left w-full text-sm">
        <span className="text-base">&#128197;</span>
        <span className={selectedDate ? 'text-ink-800' : 'text-ink-400'}>{displayLabel}</span>
      </button>
      {open && (
        <div className="absolute z-50 mt-1 bg-white border border-cream-300 rounded-lg shadow-lg p-3 w-64">
          <div className="flex items-center justify-between mb-2">
            <button type="button" onClick={prevMonth}
              className="w-6 h-6 flex items-center justify-center rounded hover:bg-cream-100 text-ink-500 text-lg leading-none">&#8249;</button>
            <div className="flex items-center gap-1 text-sm font-medium text-ink-800">
              <select className="bg-transparent border-none outline-none cursor-pointer text-sm"
                value={viewMonth} onChange={e => setViewMonth(Number(e.target.value))}>
                {MONTHS.map((m, i) => <option key={i} value={i}>{m}</option>)}
              </select>
              <select className="bg-transparent border-none outline-none cursor-pointer text-sm"
                value={viewYear} onChange={e => setViewYear(Number(e.target.value))}>
                {Array.from({ length: 10 }, (_, i) => today.getFullYear() - 2 + i)
                  .map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
            <button type="button" onClick={nextMonth}
              className="w-6 h-6 flex items-center justify-center rounded hover:bg-cream-100 text-ink-500 text-lg leading-none">&#8250;</button>
          </div>
          <div className="grid grid-cols-7 mb-1">
            {DAYS.map(d => (
              <div key={d} className="text-center text-[10px] uppercase tracking-wide text-ink-400 py-0.5">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-px">
            {cells.map((day, i) => (
              <button key={i} type="button" disabled={!day} onClick={() => select(day)}
                className={`h-7 w-full rounded text-xs font-medium transition-colors ${!day ? '' : isSelected(day)
                  ? 'bg-olive-700 text-white'
                  : 'text-ink-700 hover:bg-olive-100 hover:text-olive-900'}`}>
                {day || ''}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
