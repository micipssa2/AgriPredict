import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import api from '../../api/client'
import { useToast } from '../../store/toast'
import { useAuth } from '../../store/auth'
import PageHeader from '../../components/common/PageHeader'
import {
  Loader2, Check, AlertCircle, X,
  Cpu, Stethoscope, Phone, FileText,
  ArrowRight, Calendar, ShoppingCart,
} from 'lucide-react'

export default function FarmerSubscription() {
  const toast = useToast()
  const nav = useNavigate()
  const { t } = useTranslation()
  const [me, setMe] = useState(null)
  const [plans, setPlans] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(null)
  const [openModal, setOpenModal] = useState(null)

  function load() {
    setLoading(true)
    Promise.all([
      api.get('/api/payments/me'),
      api.get('/api/payments/plans'),
    ])
      .then(([m, p]) => {
        setMe(m.data)
        setPlans(p.data?.plans || [])
      })
      .catch((err) => toast.error(err.response?.data?.detail || t('subscription.err_load')))
      .finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [])

  async function buySimple(planCode) {
    setBusy(planCode)
    try {
      const endpoint = planCode === 'predictions_pack'
        ? '/api/payments/predictions'
        : '/api/payments/standard'
      const { data } = await api.post(endpoint)
      toast.success(t('subscription.invoice_created', { ref: data.reference }))
      nav(`/farmer/invoice/${data.id}`)
    } catch (e) {
      toast.error(e.response?.data?.detail || t('common.error'))
    } finally { setBusy(null) }
  }

  if (loading) {
    return <div className="text-center py-20"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>
  }

  const credits = me?.credits || {
    standard_remaining: 0, improved_remaining: 0, prediction_credits: 0
  }
  const pending = me?.pending_invoices || []
  const isAdmin = me?.is_admin
  const company = me?.company

  return (
    <div className="fade-in max-w-6xl">
      <PageHeader title={t('farmer.subscription')} subtitle={t('farmer.subscription_subtitle')} />

      {/* CRÉDITS */}
      <div className="grid sm:grid-cols-3 gap-4 mb-6">
        <CreditBox icon={<Stethoscope className="w-7 h-7" />}
          label={t('farmer.diagnostics_standard')}
          value={isAdmin ? '∞' : credits.standard_remaining}
          accent="olive"
          hint={isAdmin ? t('subscription.hint_admin') : t('subscription.hint_standard')} />
        <CreditBox icon={<Stethoscope className="w-7 h-7" />}
          label={t('farmer.diagnostics_improved')}
          value={isAdmin ? '∞' : credits.improved_remaining}
          accent="olive"
          hint={isAdmin ? t('subscription.hint_admin') : t('subscription.hint_improved')} />
        <CreditBox icon={<Cpu className="w-7 h-7" />}
          label={t('farmer.prediction_credits')}
          value={isAdmin ? '∞' : credits.prediction_credits}
          accent="terra"
          hint={isAdmin ? t('subscription.hint_admin') : t('subscription.hint_pred')} />
      </div>

      {/* FACTURES EN ATTENTE */}
      {pending.length > 0 && (
        <div className="card-padded mb-6 border-2 border-terra-300 bg-terra-50">
          <div className="flex items-start gap-3 mb-3">
            <AlertCircle className="w-5 h-5 text-terra-700 mt-0.5 shrink-0" />
            <div>
              <h3 className="font-display text-lg">
                {t('subscription.pending_title', { count: pending.length })}
              </h3>
              <p className="text-sm text-ink-700">
                {t('subscription.pending_hint')}
              </p>
            </div>
          </div>
          <div className="space-y-2">
            {pending.map(inv => (
              <button key={inv.id} onClick={() => nav(`/farmer/invoice/${inv.id}`)}
                className="w-full text-left p-3 rounded-md bg-white border border-cream-300 hover:border-terra-400 flex items-center justify-between transition-colors">
                <div>
                  <div className="font-medium">{inv.plan_name}</div>
                  <div className="text-xs text-ink-500 font-mono">{inv.reference}</div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="font-display text-lg text-terra-700">
                      {Number(inv.amount).toLocaleString('fr-FR')} DA
                    </div>
                    <div className="text-xs text-ink-500">
                      {new Date(inv.created_at).toLocaleDateString('fr-FR')}
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-ink-400" />
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* PLANS */}
      <h3 className="font-display text-xl mb-4">{t('subscription.buy_credits')}</h3>
      <div className="grid md:grid-cols-2 gap-4 mb-8">
        {plans.map(plan => (
          <PlanCard key={plan.code} plan={plan} busy={busy === plan.code} t={t}
            onBuy={() => {
              if (plan.code === 'predictions_pack' || plan.code === 'standard') buySimple(plan.code)
              else if (plan.code === 'improved') setOpenModal('improved')
              else if (plan.code === 'complete') setOpenModal('complete')
            }} />
        ))}
      </div>

      {/* NAV RAPIDE */}
      <div className="grid sm:grid-cols-2 gap-3 mb-6">
        <button onClick={() => nav('/farmer/invoices')}
          className="card-padded text-left hover:shadow-card flex items-center justify-between group">
          <div className="flex items-center gap-3">
            <FileText className="w-5 h-5 text-olive-700" />
            <div>
              <div className="font-display text-lg">{t('subscription.nav_invoices')}</div>
              <div className="text-xs text-ink-500">{t('subscription.nav_invoices_hint')}</div>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-ink-400 group-hover:text-olive-700 transition-colors" />
        </button>
        <button onClick={() => nav('/farmer/appointments')}
          className="card-padded text-left hover:shadow-card flex items-center justify-between group">
          <div className="flex items-center gap-3">
            <Calendar className="w-5 h-5 text-olive-700" />
            <div>
              <div className="font-display text-lg">{t('subscription.nav_appointments')}</div>
              <div className="text-xs text-ink-500">{t('subscription.nav_appointments_hint')}</div>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-ink-400 group-hover:text-olive-700 transition-colors" />
        </button>
      </div>

      {/* INFOS PAIEMENT */}
      {company && (
        <div className="card-padded bg-cream-100">
          <h4 className="font-display text-base mb-3 flex items-center gap-2">
            <Phone className="w-4 h-4" /> {t('subscription.payment_coords')}
          </h4>
          <dl className="grid sm:grid-cols-2 gap-3 text-sm">
            <Field label="CCP" value={company.ccp} mono />
            <Field label="BaridiMob" value={company.baridimob} mono />
            <div>
              <dt className="text-xs text-ink-500 uppercase tracking-wider mb-1">{t('subscription.whatsapp')}</dt>
              <dd><a href={company.whatsapp_link} target="_blank" rel="noreferrer"
                className="text-olive-700 hover:underline">{company.whatsapp}</a></dd>
            </div>
            <Field label={t('subscription.phone')} value={company.phone} mono />
          </dl>
        </div>
      )}

      {/* MODAUX */}
      {openModal === 'improved' && (
        <ImprovedModal onClose={() => setOpenModal(null)}
          onCreated={(inv) => { setOpenModal(null); nav(`/farmer/invoice/${inv.id}`) }} />
      )}
      {openModal === 'complete' && (
        <CompleteModal onClose={() => setOpenModal(null)}
          onCreated={(inv) => { setOpenModal(null); nav(`/farmer/invoice/${inv.id}`) }} />
      )}
    </div>
  )
}

function CreditBox({ icon, label, value, accent, hint }) {
  const styles = {
    olive: 'border-olive-300 bg-olive-50 text-olive-700',
    terra: 'border-terra-300 bg-terra-50 text-terra-700',
  }
  return (
    <div className={`card-padded border-2 ${styles[accent]}`}>
      <div className="opacity-80 mb-2">{icon}</div>
      <div className="text-xs uppercase tracking-wider opacity-70 mb-1">{label}</div>
      <div className="font-display text-5xl mb-1">{value}</div>
      <div className="text-xs opacity-70">{hint}</div>
    </div>
  )
}

function PlanCard({ plan, onBuy, busy, t }) {
  const isPredictions = plan.code === 'predictions_pack'
  const isImproved = plan.code === 'improved'
  const accent = isPredictions ? 'terra' : 'olive'
  const Icon = isPredictions ? Cpu : (plan.code === 'complete' ? Calendar : Stethoscope)

  return (
    <div className={`card-padded ${accent === 'terra' ? 'border-terra-300' : ''}`}>
      <div className="flex items-start gap-3 mb-3">
        <div className={`p-2 rounded-md ${accent === 'terra' ? 'bg-terra-100 text-terra-700' : 'bg-olive-100 text-olive-700'}`}>
          <Icon className="w-5 h-5" />
        </div>
        <div className="flex-1">
          <h4 className="font-display text-xl">{plan.name}</h4>
          <p className="text-xs text-ink-600 mt-0.5">{plan.description}</p>
        </div>
      </div>
      <div className={`font-display text-3xl mb-4 ${accent === 'terra' ? 'text-terra-700' : 'text-olive-700'}`}>
        {plan.price_label}
      </div>
      <ul className="space-y-1.5 mb-5">
        {plan.features.map((f, i) => (
          <li key={i} className="flex items-start gap-2 text-sm text-ink-700">
            <Check className={`w-4 h-4 shrink-0 mt-0.5 ${accent === 'terra' ? 'text-terra-600' : 'text-olive-600'}`} />
            <span>{f}</span>
          </li>
        ))}
      </ul>
      <button onClick={onBuy} disabled={busy}
        className={`w-full ${accent === 'terra' ? 'btn-terra' : 'btn-primary'}`}>
        {busy
          ? <Loader2 className="w-4 h-4 animate-spin" />
          : <><ShoppingCart className="w-4 h-4" /> {isImproved ? t('subscription.btn_quote') : t('subscription.btn_buy')}</>}
      </button>
    </div>
  )
}

// ════════════════ MODAL PLAN AMÉLIORÉ ════════════════
function ImprovedModal({ onClose, onCreated }) {
  const toast = useToast()
  const { t } = useTranslation()
  const { user } = useAuth()
  const [parcelles, setParcelles] = useState([])
  const [geoLoading, setGeoLoading] = useState(false)
  const [lockedFields, setLockedFields] = useState(user?.phone ? ['phone'] : [])
  const [form, setForm] = useState({
    parcelle_id: '',
    phone: user?.phone || '',
    wilaya: '', commune: '', address: '',
    latitude: '', longitude: '', surface: '',
  })
  const [quote, setQuote] = useState(null)
  const [quoteLoading, setQuoteLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    api.get('/api/farmer/parcelles')
      .then(({ data }) => setParcelles(Array.isArray(data) ? data : []))
      .catch(() => { })
  }, [])

  async function pickParcelle(id) {
    if (!id) {
      setForm(f => ({
        ...f, parcelle_id: '',
        wilaya: '', commune: '', address: '',
        latitude: '', longitude: '', surface: '',
      }))
      setLockedFields(user?.phone ? ['phone'] : [])
      setQuote(null)
      return
    }
    const p = parcelles.find(x => x.id === Number(id))
    if (!p) return
    setForm(f => ({
      ...f,
      parcelle_id: id,
      latitude: String(p.latitude),
      longitude: String(p.longitude),
      surface: p.surface_ha ? String(p.surface_ha) : f.surface,
      address: `${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)}`,
      wilaya: '', commune: '',
    }))
    setLockedFields(prev => [...new Set([...prev, 'latitude', 'longitude', 'surface'])])
    setGeoLoading(true)
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?` +
        `lat=${p.latitude}&lon=${p.longitude}&format=json&accept-language=fr&zoom=10`
      const r = await fetch(url)
      const d = await r.json()
      const a = d.address || {}
      const wilaya = a.state || a.province || a.region || ''
      const commune = a.city || a.town || a.village || a.suburb || ''
      const address = d.display_name || `${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)}`
      setForm(f => ({ ...f, wilaya, commune, address }))
      setLockedFields(prev => [...new Set([...prev, 'wilaya', 'commune', 'address'])])
    } catch {
      toast.warning(t('subscription.geocode_fail'))
    } finally {
      setGeoLoading(false)
    }
  }

  useEffect(() => {
    const lat = parseFloat(form.latitude)
    const lng = parseFloat(form.longitude)
    if (isNaN(lat) || isNaN(lng)) { setQuote(null); return }
    setQuoteLoading(true)
    api.post('/api/payments/improved/quote', { latitude: lat, longitude: lng })
      .then(({ data }) => setQuote(data))
      .catch(() => setQuote(null))
      .finally(() => setQuoteLoading(false))
  }, [form.latitude, form.longitude])

  async function submit() {
    const required = ['wilaya', 'commune', 'address', 'latitude', 'longitude', 'surface', 'phone']
    for (const k of required) {
      if (!form[k]) { toast.warning(t('subscription.field_required', { field: k })); return }
    }
    setSubmitting(true)
    try {
      const { data } = await api.post('/api/payments/improved', {
        latitude: parseFloat(form.latitude),
        longitude: parseFloat(form.longitude),
        wilaya: form.wilaya,
        commune: form.commune,
        address: form.address,
        surface: parseFloat(form.surface),
        phone: form.phone,
      })
      toast.success(t('subscription.invoice_created', { ref: data.reference }))
      onCreated(data)
    } catch (e) {
      toast.error(e.response?.data?.detail || t('common.error'))
    } finally { setSubmitting(false) }
  }

  const locked = (field) => lockedFields.includes(field)
  const inputCls = (field) =>
    `input w-full ${locked(field) ? 'bg-cream-100 text-ink-500 cursor-not-allowed border-cream-300' : ''}`
  const autoTag = (field) => locked(field) && <span className="text-olive-600 normal-case"> · {t('subscription.auto')}</span>

  return (
    <Modal title={t('subscription.modal_improved_title')} onClose={onClose}>

      {parcelles.length > 0 && (
        <div className="mb-4">
          <label className="text-xs text-ink-500 uppercase tracking-wider mb-1 block">
            {t('subscription.prefill_parcelle')}
          </label>
          <select className="input w-full" value={form.parcelle_id}
            onChange={e => pickParcelle(e.target.value)}>
            <option value="">{t('subscription.manual_entry')}</option>
            {parcelles.map(p => (
              <option key={p.id} value={p.id}>
                {p.nom} — {p.nearest_site?.region || ''} ({p.surface_ha} ha)
              </option>
            ))}
          </select>
          {geoLoading && (
            <div className="flex items-center gap-1.5 text-xs text-ink-500 mt-1.5">
              <Loader2 className="w-3 h-3 animate-spin" />
              {t('subscription.fetching_address')}
            </div>
          )}
        </div>
      )}

      <div className="mb-3">
        <label className="text-xs text-ink-500 uppercase tracking-wider mb-1 block">
          {t('subscription.phone')} *{autoTag('phone')}
        </label>
        <input className={inputCls('phone')} type="tel"
          value={form.phone} readOnly={locked('phone')}
          onChange={e => !locked('phone') && setForm({ ...form, phone: e.target.value })}
          placeholder={t('subscription.ph_phone')} />
      </div>

      <div className="grid grid-cols-2 gap-3 mb-3">
        <div>
          <label className="text-xs text-ink-500 uppercase tracking-wider mb-1 block">
            {t('subscription.wilaya')} *{autoTag('wilaya')}
          </label>
          <input className={inputCls('wilaya')} value={form.wilaya}
            readOnly={locked('wilaya')}
            onChange={e => !locked('wilaya') && setForm({ ...form, wilaya: e.target.value })} />
        </div>
        <div>
          <label className="text-xs text-ink-500 uppercase tracking-wider mb-1 block">
            {t('subscription.commune')} *{autoTag('commune')}
          </label>
          <input className={inputCls('commune')} value={form.commune}
            readOnly={locked('commune')}
            onChange={e => !locked('commune') && setForm({ ...form, commune: e.target.value })} />
        </div>
      </div>

      <div className="mb-3">
        <label className="text-xs text-ink-500 uppercase tracking-wider mb-1 block">
          {t('subscription.address')} *{autoTag('address')}
        </label>
        <input className={inputCls('address')} value={form.address}
          readOnly={locked('address')}
          onChange={e => !locked('address') && setForm({ ...form, address: e.target.value })} />
      </div>

      <div className="grid grid-cols-2 gap-3 mb-1">
        <div>
          <label className="text-xs text-ink-500 uppercase tracking-wider mb-1 block">
            {t('subscription.latitude')}{autoTag('latitude')}
          </label>
          <input className={inputCls('latitude')} type="number" step="0.0001"
            value={form.latitude} readOnly={locked('latitude')}
            onChange={e => !locked('latitude') && setForm({ ...form, latitude: e.target.value })} />
        </div>
        <div>
          <label className="text-xs text-ink-500 uppercase tracking-wider mb-1 block">
            {t('subscription.longitude')}{autoTag('longitude')}
          </label>
          <input className={inputCls('longitude')} type="number" step="0.0001"
            value={form.longitude} readOnly={locked('longitude')}
            onChange={e => !locked('longitude') && setForm({ ...form, longitude: e.target.value })} />
        </div>
      </div>

      {form.latitude && form.longitude &&
        !isNaN(parseFloat(form.latitude)) && !isNaN(parseFloat(form.longitude)) && (
          <div className="mb-3">
            <a href={`https://www.google.com/maps?q=${form.latitude},${form.longitude}`}
              target="_blank" rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-olive-700 hover:underline">
              📍 {t('subscription.view_gmaps')}
            </a>
          </div>
        )}

      <div className="mb-3">
        <label className="text-xs text-ink-500 uppercase tracking-wider mb-1 block">
          {t('subscription.surface_ha')} *{autoTag('surface')}
        </label>
        <input className={inputCls('surface')} type="number" step="0.01"
          value={form.surface} readOnly={locked('surface')}
          onChange={e => !locked('surface') && setForm({ ...form, surface: e.target.value })} />
      </div>

      {quoteLoading && (
        <div className="p-3 bg-cream-100 rounded-md text-sm flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> {t('subscription.computing_quote')}
        </div>
      )}
      {quote && !quoteLoading && (
        <div className="p-3 bg-olive-50 border border-olive-300 rounded-md">
          <div className="text-xs text-ink-500 uppercase tracking-wider mb-2">{t('subscription.quote_estimated')}</div>
          <dl className="space-y-1 text-sm">
            {quote.breakdown.map((b, i) => (
              <div key={i} className="flex justify-between">
                <dt>{b.label}</dt>
                <dd className="font-mono">{Number(b.amount).toLocaleString('fr-FR')} DA</dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 pt-3 border-t border-olive-300 flex justify-between items-center">
            <span className="font-medium">{t('subscription.total')}</span>
            <span className="font-display text-2xl text-terra-700">
              {Number(quote.total).toLocaleString('fr-FR')} DA
            </span>
          </div>
        </div>
      )}

      <div className="flex gap-2 mt-5">
        <button onClick={submit} disabled={submitting || !quote} className="btn-primary flex-1">
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : t('subscription.create_invoice')}
        </button>
        <button onClick={onClose} className="btn-ghost">{t('common.cancel')}</button>
      </div>
    </Modal>
  )
}

// ════════════════ MODAL PLAN COMPLET ════════════════
function CompleteModal({ onClose, onCreated }) {
  const toast = useToast()
  const { t } = useTranslation()
  const { user } = useAuth()
  const [parcelles, setParcelles] = useState([])
  const [geoLoading, setGeoLoading] = useState(false)
  const initLocked = () => {
    const l = []
    if (user?.phone) l.push('phone')
    if (user?.full_name) l.push('full_name')
    return l
  }
  const [lockedFields, setLockedFields] = useState(initLocked)
  const [form, setForm] = useState({
    parcelle_id: '',
    full_name: user?.full_name || '',
    phone: user?.phone || '',
    wilaya: '', commune: '', address: '',
    latitude: '', longitude: '',
    crop_type: '', surface: '', issue_description: '',
  })
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    api.get('/api/farmer/parcelles')
      .then(({ data }) => setParcelles(Array.isArray(data) ? data : []))
      .catch(() => { })
  }, [])

  async function pickParcelle(id) {
    if (!id) {
      setForm(f => ({
        ...f, parcelle_id: '',
        wilaya: '', commune: '', address: '',
        latitude: '', longitude: '', surface: '',
      }))
      setLockedFields(initLocked())
      return
    }
    const p = parcelles.find(x => x.id === Number(id))
    if (!p) return
    setForm(f => ({
      ...f,
      parcelle_id: id,
      latitude: String(p.latitude),
      longitude: String(p.longitude),
      surface: p.surface_ha ? String(p.surface_ha) : f.surface,
      address: `${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)}`,
      wilaya: '', commune: '',
    }))
    setLockedFields(prev => [...new Set([...prev, 'latitude', 'longitude', 'surface'])])
    setGeoLoading(true)
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?` +
        `lat=${p.latitude}&lon=${p.longitude}&format=json&accept-language=fr&zoom=10`
      const r = await fetch(url)
      const d = await r.json()
      const a = d.address || {}
      const wilaya = a.state || a.province || a.region || ''
      const commune = a.city || a.town || a.village || a.suburb || ''
      const address = d.display_name || `${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)}`
      setForm(f => ({ ...f, wilaya, commune, address }))
      setLockedFields(prev => [...new Set([...prev, 'wilaya', 'commune', 'address'])])
    } catch {
      toast.warning(t('subscription.geocode_fail'))
    } finally {
      setGeoLoading(false)
    }
  }

  async function submit() {
    const required = ['full_name', 'phone', 'wilaya', 'commune', 'address',
      'crop_type', 'surface', 'issue_description']
    for (const k of required) {
      if (!form[k]) { toast.warning(t('subscription.field_required', { field: k })); return }
    }
    setSubmitting(true)
    try {
      const payload = {
        full_name: form.full_name,
        phone: form.phone,
        wilaya: form.wilaya,
        commune: form.commune,
        address: form.address,
        crop_type: form.crop_type,
        surface: parseFloat(form.surface),
        issue_description: form.issue_description,
      }
      if (form.latitude && form.longitude) {
        payload.latitude = parseFloat(form.latitude)
        payload.longitude = parseFloat(form.longitude)
      }
      const { data } = await api.post('/api/payments/complete', payload)
      toast.success(t('subscription.invoice_created', { ref: data.reference }))
      onCreated(data)
    } catch (e) {
      toast.error(e.response?.data?.detail || t('common.error'))
    } finally { setSubmitting(false) }
  }

  const locked = (field) => lockedFields.includes(field)
  const inputCls = (field) =>
    `input w-full ${locked(field) ? 'bg-cream-100 text-ink-500 cursor-not-allowed border-cream-300' : ''}`
  const autoTag = (field) => locked(field) && <span className="text-olive-600 normal-case"> · {t('subscription.auto')}</span>

  return (
    <Modal title={t('subscription.modal_complete_title')} onClose={onClose}>

      {parcelles.length > 0 && (
        <div className="mb-4">
          <label className="text-xs text-ink-500 uppercase tracking-wider mb-1 block">
            {t('subscription.prefill_parcelle')}
          </label>
          <select className="input w-full" value={form.parcelle_id}
            onChange={e => pickParcelle(e.target.value)}>
            <option value="">{t('subscription.manual_entry')}</option>
            {parcelles.map(p => (
              <option key={p.id} value={p.id}>
                {p.nom} — {p.nearest_site?.region || ''} ({p.surface_ha} ha)
              </option>
            ))}
          </select>
          {geoLoading && (
            <div className="flex items-center gap-1.5 text-xs text-ink-500 mt-1.5">
              <Loader2 className="w-3 h-3 animate-spin" />
              {t('subscription.fetching_address')}
            </div>
          )}
        </div>
      )}

      <div className="mb-3">
        <label className="text-xs text-ink-500 uppercase tracking-wider mb-1 block">
          {t('subscription.full_name')} *{autoTag('full_name')}
        </label>
        <input className={inputCls('full_name')} value={form.full_name}
          readOnly={locked('full_name')}
          onChange={e => !locked('full_name') && setForm({ ...form, full_name: e.target.value })}
          placeholder={t('subscription.ph_fullname')} />
      </div>

      <div className="mb-3">
        <label className="text-xs text-ink-500 uppercase tracking-wider mb-1 block">
          {t('subscription.phone')} *{autoTag('phone')}
        </label>
        <input className={inputCls('phone')} type="tel"
          value={form.phone} readOnly={locked('phone')}
          onChange={e => !locked('phone') && setForm({ ...form, phone: e.target.value })}
          placeholder={t('subscription.ph_phone')} />
      </div>

      <div className="grid grid-cols-2 gap-3 mb-3">
        <div>
          <label className="text-xs text-ink-500 uppercase tracking-wider mb-1 block">
            {t('subscription.wilaya')} *{autoTag('wilaya')}
          </label>
          <input className={inputCls('wilaya')} value={form.wilaya}
            readOnly={locked('wilaya')}
            onChange={e => !locked('wilaya') && setForm({ ...form, wilaya: e.target.value })} />
        </div>
        <div>
          <label className="text-xs text-ink-500 uppercase tracking-wider mb-1 block">
            {t('subscription.commune')} *{autoTag('commune')}
          </label>
          <input className={inputCls('commune')} value={form.commune}
            readOnly={locked('commune')}
            onChange={e => !locked('commune') && setForm({ ...form, commune: e.target.value })} />
        </div>
      </div>

      <div className="mb-3">
        <label className="text-xs text-ink-500 uppercase tracking-wider mb-1 block">
          {t('subscription.address')} *{autoTag('address')}
        </label>
        <input className={inputCls('address')} value={form.address}
          readOnly={locked('address')}
          onChange={e => !locked('address') && setForm({ ...form, address: e.target.value })} />
      </div>

      <div className="grid grid-cols-2 gap-3 mb-1">
        <div>
          <label className="text-xs text-ink-500 uppercase tracking-wider mb-1 block">
            {t('subscription.latitude')}{autoTag('latitude')}
          </label>
          <input className={inputCls('latitude')} type="number" step="0.0001"
            value={form.latitude} readOnly={locked('latitude')}
            onChange={e => !locked('latitude') && setForm({ ...form, latitude: e.target.value })} />
        </div>
        <div>
          <label className="text-xs text-ink-500 uppercase tracking-wider mb-1 block">
            {t('subscription.longitude')}{autoTag('longitude')}
          </label>
          <input className={inputCls('longitude')} type="number" step="0.0001"
            value={form.longitude} readOnly={locked('longitude')}
            onChange={e => !locked('longitude') && setForm({ ...form, longitude: e.target.value })} />
        </div>
      </div>

      {form.latitude && form.longitude &&
        !isNaN(parseFloat(form.latitude)) && !isNaN(parseFloat(form.longitude)) && (
          <div className="mb-3">
            <a href={`https://www.google.com/maps?q=${form.latitude},${form.longitude}`}
              target="_blank" rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-olive-700 hover:underline">
              📍 {t('subscription.view_gmaps')}
            </a>
          </div>
        )}

      <div className="grid grid-cols-2 gap-3 mt-3">
        <div>
          <label className="text-xs text-ink-500 uppercase tracking-wider mb-1 block">
            {t('subscription.crop_type')} *
          </label>
          <input className="input w-full" value={form.crop_type}
            onChange={e => setForm({ ...form, crop_type: e.target.value })}
            placeholder={t('subscription.ph_crop')} />
        </div>
        <div>
          <label className="text-xs text-ink-500 uppercase tracking-wider mb-1 block">
            {t('subscription.surface_ha')} *{autoTag('surface')}
          </label>
          <input className={inputCls('surface')} type="number" step="0.01"
            value={form.surface} readOnly={locked('surface')}
            onChange={e => !locked('surface') && setForm({ ...form, surface: e.target.value })} />
        </div>
      </div>

      <div className="mt-3">
        <label className="text-xs text-ink-500 uppercase tracking-wider mb-1 block">
          {t('subscription.issue_description')} *
        </label>
        <textarea className="input w-full" rows={4}
          value={form.issue_description}
          onChange={e => setForm({ ...form, issue_description: e.target.value })}
          placeholder={t('subscription.ph_issue')} />
      </div>

      <div className="flex gap-2 mt-5">
        <button onClick={submit} disabled={submitting} className="btn-primary flex-1">
          {submitting
            ? <Loader2 className="w-4 h-4 animate-spin" />
            : t('subscription.create_invoice_1000')}
        </button>
        <button onClick={onClose} className="btn-ghost">{t('common.cancel')}</button>
      </div>
    </Modal>
  )
}

function Modal({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 bg-ink-950/40 flex items-center justify-center p-4 z-50 overflow-y-auto">
      <div className="card-padded max-w-xl w-full my-8 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-4">
          <h2 className="font-display text-xl">{title}</h2>
          <button onClick={onClose}><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

function Field({ label, value, mono }) {
  return (
    <div>
      <dt className="text-xs text-ink-500 uppercase tracking-wider mb-1">{label}</dt>
      <dd className={mono ? 'font-mono' : ''}>{value}</dd>
    </div>
  )
}
