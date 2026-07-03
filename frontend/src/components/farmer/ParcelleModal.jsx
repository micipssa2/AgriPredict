import { useState, useEffect } from 'react'
import api from '../../api/client'
import { useToast } from '../../store/toast'
import MapPicker from './MapPicker'           // ← le vrai MapPicker (polygone)
import LocationInfo from './LocationInfo'       // ← affiche surface, centroid, etc.
import {
  X, Save, Loader2, MapPin, AlertCircle, Database, Edit3, Satellite,
  Info, ChevronRight, ChevronLeft, CheckCircle, Maximize2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

/**
 * ParcelleModal — wizard 3 étapes avec MapPicker complet :
 *   1. Tracer le terrain (polygone) → surface + position auto
 *   2. Infos (nom, surface auto-remplie, notes)
 *   3. Données agronomiques : choix du mode (BD / Manuel / API)
 */
export default function ParcelleModal({ open, onClose, onSaved, parcelle = null }) {
  const { t } = useTranslation()
  const toast = useToast()
  const isEdit = !!parcelle

  const [step, setStep] = useState(1)
  const [form, setForm] = useState({ nom: '', surface_ha: 1.0, notes: '' })
  const [field, setField] = useState({
    polygon: [], area_ha: 0, centroid: null, point: null, closed: false,
  })
  const [dataMode, setDataMode] = useState('bd')
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState({})

  useEffect(() => {
    if (!open) return
    if (parcelle) {
      // Mode édition — pré-remplir les infos, mais pas le polygone (le user retrace si besoin)
      setForm({
        nom: parcelle.nom || '',
        surface_ha: parcelle.surface_ha || 1.0,
        notes: parcelle.notes || '',
      })
      setField({
        polygon: [], area_ha: 0,
        centroid: { lat: parcelle.latitude, lng: parcelle.longitude },
        point: { lat: parcelle.latitude, lng: parcelle.longitude },
        closed: false,
      })
    } else {
      setForm({ nom: '', surface_ha: 1.0, notes: '' })
      setField({ polygon: [], area_ha: 0, centroid: null, point: null, closed: false })
    }
    setStep(1)
    setDataMode('bd')
    setErrors({})
  }, [open, parcelle?.id])

  // Position GPS effective : centroïde du polygone, ou point cliqué, ou rien
  const effectivePosition = field.centroid || field.point

  function handleFieldChange(state) {
    setField(state)
    // Auto-remplir la surface dès que le polygone est fermé et a une aire
    if (state.area_ha && state.area_ha > 0 && state.closed) {
      setForm(f => ({ ...f, surface_ha: Number(state.area_ha.toFixed(2)) }))
    }
  }

  function validate() {
    const e = {}
    if (!effectivePosition) e.position = t('pmodal.need_polygon')
    if (!form.nom || form.nom.trim().length < 2) e.nom = t('pmodal.nom_req')
    if (form.nom && form.nom.length > 120) e.nom = t('pmodal.nom_long')
    const s = Number(form.surface_ha)
    if (!s || s <= 0) e.surface_ha = t('pmodal.surface_req')
    if (s > 10000) e.surface_ha = t('pmodal.surface_big')
    setErrors(e)
    return Object.keys(e).length === 0
  }

  async function handleSubmit() {
    if (!validate()) {
      toast.warning(t('pmodal.check_fields'))
      return
    }
    setSubmitting(true)
    try {
      const payload = {
        nom: form.nom.trim(),
        latitude: effectivePosition.lat,
        longitude: effectivePosition.lng,
        surface_ha: Number(form.surface_ha),
        notes: form.notes?.trim() || null,
        data_mode: dataMode,
      }
      const { data } = isEdit
        ? await api.put(`/api/farmer/parcelles/${parcelle.id}`, payload)
        : await api.post('/api/farmer/parcelles', payload)

      if (!isEdit) {
        if (dataMode === 'api')
          toast.success(t('pmodal.created_api'))
        else if (dataMode === 'bd')
          toast.success(t('pmodal.created_bd'))
        else
          toast.success(t('pmodal.created_manual'))
      } else {
        toast.success(t('pmodal.modified'))
      }
      onSaved && onSaved(data)
      onClose && onClose()
    } catch (e) {
      toast.error(e.response?.data?.detail || t('common.error'))
    } finally {
      setSubmitting(false)
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 bg-ink-950/40 flex items-center justify-center p-4 z-50">
      <div className="card max-w-4xl w-full max-h-[92vh] overflow-y-auto">

        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-cream-300 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2">
            <MapPin className="w-5 h-5 text-olive-700" />
            <h2 className="font-display text-xl">
              {isEdit ? t('pmodal.edit_title') : t('pmodal.new_title')}
            </h2>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-cream-200">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Stepper */}
        <div className="px-4 pt-4">
          <div className="flex items-center justify-center gap-2 text-xs">
            <Step n={1} label={t('pmodal.step_draw')} active={step === 1} done={step > 1} />
            <Sep />
            <Step n={2} label={t('pmodal.step_info')} active={step === 2} done={step > 2} />
            {!isEdit && <>
              <Sep />
              <Step n={3} label={t('pmodal.step_data')} active={step === 3} done={false} />
            </>}
          </div>
        </div>

        <div className="p-4 space-y-4">

          {/* ═════════ Étape 1 — Tracer le terrain ═════════ */}
          {step === 1 && (
            <div className="space-y-3">
              <div className="bg-blue-50 p-3 rounded text-xs text-ink-700 flex gap-2 items-start">
                <Info className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                <div>
                  {t('pmodal.info1')}
                </div>
              </div>

              <MapPicker onChange={handleFieldChange} height={420} />

              <LocationInfo
                point={field.point}
                area_ha={field.area_ha}
                polygon={field.polygon}
                closed={field.closed}
              />

              {errors.position && (
                <div className="text-xs text-terra-700 mt-1 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" /> {errors.position}
                </div>
              )}
            </div>
          )}

          {/* ═════════ Étape 2 — Infos ═════════ */}
          {step === 2 && (
            <div className="space-y-3">
              {/* Récap du polygone si tracé */}
              {field.area_ha > 0 && (
                <div className="bg-olive-50 border border-olive-200 rounded p-3 text-xs">
                  <div className="font-semibold text-olive-800 mb-1 flex items-center gap-1">
                    <CheckCircle className="w-3.5 h-3.5" /> {t('pmodal.field_drawn')}
                  </div>
                  <div className="text-ink-700">
                    {t('pmodal.surface_lbl')} <strong>{field.area_ha.toFixed(2)} ha</strong>
                    {effectivePosition && <> · {t('pmodal.center_lbl')}
                      <span className="font-mono ml-1">
                        {effectivePosition.lat.toFixed(4)}, {effectivePosition.lng.toFixed(4)}
                      </span>
                    </>}
                  </div>
                </div>
              )}

              <div>
                <label className="label">
                  {t('pmodal.name_label')} <span className="text-terra-600">*</span>
                </label>
                <input value={form.nom}
                  onChange={e => setForm({ ...form, nom: e.target.value })}
                  placeholder={t('pmodal.name_ph')}
                  className="input" />
                {errors.nom && <div className="text-xs text-terra-700 mt-0.5">{errors.nom}</div>}
              </div>

              <div>
                <label className="label flex items-center gap-1">
                  <Maximize2 className="w-3 h-3" />
                  {t('pmodal.surface_ha')} <span className="text-terra-600">*</span>
                  {field.area_ha > 0 && (
                    <span className="text-xs text-olive-700 font-normal ml-1">
                      {t('pmodal.auto_modifiable', { ha: field.area_ha.toFixed(2) })}
                    </span>
                  )}
                </label>
                <input value={form.surface_ha}
                  onChange={e => setForm({ ...form, surface_ha: e.target.value })}
                  type="number" min="0.01" max="10000" step="0.01"
                  className="input" />
                {errors.surface_ha && <div className="text-xs text-terra-700 mt-0.5">{errors.surface_ha}</div>}
              </div>

              <div>
                <label className="label">{t('pmodal.notes')}</label>
                <textarea value={form.notes}
                  onChange={e => setForm({ ...form, notes: e.target.value })}
                  placeholder={t('pmodal.notes_ph')}
                  rows={2}
                  className="input min-h-[70px] resize-y" />
              </div>
            </div>
          )}

          {/* ═════════ Étape 3 — Données agronomiques ═════════ */}
          {step === 3 && !isEdit && (
            <div className="space-y-3">
              <div className="flex items-start gap-2 text-sm text-ink-600 bg-blue-50 p-3 rounded">
                <Info className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                <div>
                  {t('pmodal.data_intro')}
                </div>
              </div>

              <ModeOption
                mode="bd"
                current={dataMode}
                onClick={setDataMode}
                icon={<Database />}
                title={t('pmodal.mode_bd_title')}
                subtitle={t('pmodal.mode_bd_sub')}
                badgeColor="olive"
              />

              <ModeOption
                mode="api"
                current={dataMode}
                onClick={setDataMode}
                icon={<Satellite />}
                title={t('pmodal.mode_api_title')}
                subtitle={t('pmodal.mode_api_sub')}
                description={t('pmodal.mode_api_desc')}
              />

              <ModeOption
                mode="manual"
                current={dataMode}
                onClick={setDataMode}
                icon={<Edit3 />}
                title={t('pmodal.mode_manual_title')}
                subtitle={t('pmodal.mode_manual_sub')}
                description={t('pmodal.mode_manual_desc')}
              />
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="flex gap-2 p-4 border-t border-cream-300 sticky bottom-0 bg-white">
          {step > 1 && (
            <button type="button"
              onClick={() => setStep(step - 1)}
              disabled={submitting}
              className="btn-ghost">
              <ChevronLeft className="w-4 h-4" /> {t('common.back')}
            </button>
          )}

          {(!isEdit && step < 3) || (isEdit && step < 2) ? (
            <button type="button"
              onClick={() => {
                if (step === 1 && !effectivePosition) {
                  toast.warning(t('pmodal.need_polygon2'))
                  return
                }
                setStep(step + 1)
              }}
              className="btn-primary flex-1">
              {t('pmodal.next')} <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button type="button"
              onClick={handleSubmit}
              disabled={submitting}
              className="btn-primary flex-1">
              {submitting
                ? <><Loader2 className="w-4 h-4 animate-spin" /> {dataMode === 'api' ? t('pmodal.fetching') : t('pmodal.creating')}</>
                : <><Save className="w-4 h-4" /> {isEdit ? t('pmodal.save') : t('pmodal.create')}</>}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// ═════════════ Sous-composants ═════════════

function Step({ n, label, active, done }) {
  return (
    <div className="flex items-center gap-1.5">
      <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${done ? 'bg-olive-600 text-white' :
        active ? 'bg-olive-100 text-olive-700 ring-2 ring-olive-600' :
          'bg-cream-200 text-ink-400'
        }`}>
        {done ? <CheckCircle className="w-3.5 h-3.5" /> : n}
      </div>
      <span className={`text-xs ${active ? 'font-semibold' : 'text-ink-500'}`}>
        {label}
      </span>
    </div>
  )
}

function Sep() {
  return <div className="h-px w-6 bg-cream-300" />
}

function ModeOption({ mode, current, onClick, icon, title, subtitle, description, badge, badgeColor, warning }) {
  const selected = mode === current
  return (
    <button type="button"
      onClick={() => onClick(mode)}
      className={`w-full text-left p-3 rounded-md border-2 transition-colors ${selected
        ? 'border-olive-600 bg-olive-50'
        : 'border-cream-300 bg-white hover:border-olive-300 hover:bg-cream-100/40'
        }`}>
      <div className="flex items-start gap-3">
        <div className={`mt-0.5 ${selected ? 'text-olive-700' : 'text-ink-400'}`}>
          {icon}
        </div>
        <div className="flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`font-display text-sm ${selected ? 'text-olive-900' : 'text-ink-800'}`}>
              {title}
            </span>
            {badge && (
              <span className={`badge ${badgeColor === 'olive' ? 'bg-olive-100 text-olive-800' : 'bg-cream-200 text-ink-700'
                }`}>{badge}</span>
            )}
          </div>
          <div className="text-xs text-ink-600 mt-1">{subtitle}</div>
          <div className="text-xs text-ink-500 mt-1">{description}</div>
          {warning && (
            <div className="text-xs text-terra-700 mt-1.5 flex items-start gap-1">
              <AlertCircle className="w-3 h-3 mt-0.5 shrink-0" />
              {warning}
            </div>
          )}
        </div>
        <div className={`w-4 h-4 rounded-full border-2 mt-1 flex items-center justify-center shrink-0 ${selected ? 'border-olive-700 bg-olive-700' : 'border-cream-300'
          }`}>
          {selected && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
        </div>
      </div>
    </button>
  )
}