import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../store/auth'
import { useToast } from '../store/toast'
import api from '../api/client'
import PageHeader from '../components/common/PageHeader'
import {
  User, Mail, Shield, Phone, Sparkles, Pencil, Check, X, Loader2,
  Lock, Eye, EyeOff, KeyRound,
} from 'lucide-react'

// ─── Politique mot de passe (alignée backend) ───
const PWD_RULES = [
  { key: 'len', test: (v) => v.length >= 8, labelKey: 'auth.pwd_len' },
  { key: 'lower', test: (v) => /[a-z]/.test(v), labelKey: 'auth.pwd_lower' },
  { key: 'upper', test: (v) => /[A-Z]/.test(v), labelKey: 'auth.pwd_upper' },
  { key: 'digit', test: (v) => /\d/.test(v), labelKey: 'auth.pwd_digit' },
]

export default function Profile() {
  const { t } = useTranslation()
  const user = useAuth((s) => s.user)
  const setSession = useAuth((s) => s.setSession)
  const token = useAuth((s) => s.token)
  const toast = useToast()

  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ phone: user?.phone || '', full_name: user?.full_name || '' })
  const [saving, setSaving] = useState(false)
  const [pwdModal, setPwdModal] = useState(false)

  if (!user) return null

  async function save() {
    setSaving(true)
    try {
      const { data } = await api.patch('/api/auth/me', {
        phone: form.phone.trim() || null,
        full_name: form.full_name.trim() || user.full_name,
      })
      setSession(data, token)
      toast.success(t('profile.updated'))
      setEditing(false)
    } catch (e) {
      toast.error(e.response?.data?.detail || t('profile.update_error'))
    } finally {
      setSaving(false)
    }
  }

  function cancel() {
    setForm({ phone: user.phone || '', full_name: user.full_name || '' })
    setEditing(false)
  }

  return (
    <div className="fade-in max-w-3xl">
      <PageHeader
        title={t('profile.title')}
        subtitle={t('profile.subtitle')}
        actions={
          !editing ? (
            <div className="flex gap-2">
              <button onClick={() => setPwdModal(true)} className="btn-ghost text-sm">
                <KeyRound className="w-4 h-4" /> {t('profile.change_pwd')}
              </button>
              <button onClick={() => setEditing(true)} className="btn-ghost text-sm">
                <Pencil className="w-4 h-4" /> {t('profile.edit')}
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <button onClick={cancel} className="btn-ghost text-sm" disabled={saving}>
                <X className="w-4 h-4" /> {t('common.cancel')}
              </button>
              <button onClick={save} className="btn-primary text-sm" disabled={saving}>
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                {t('profile.save')}
              </button>
            </div>
          )
        }
      />

      <div className="card-padded space-y-4">
        {/* Nom complet */}
        <div className="flex items-start gap-3 py-2 border-b border-cream-200">
          <div className="text-olive-700 mt-0.5"><User className="w-4 h-4" /></div>
          <div className="flex-1">
            <div className="text-xs uppercase tracking-wider text-ink-500">{t('profile.full_name')}</div>
            {editing ? (
              <input type="text" className="input mt-1" minLength={2} maxLength={120}
                value={form.full_name}
                onChange={e => setForm({ ...form, full_name: e.target.value })} />
            ) : (
              <div className="font-medium text-ink-900 mt-0.5">{user.full_name}</div>
            )}
          </div>
        </div>

        {/* Email */}
        <div className="flex items-start gap-3 py-2 border-b border-cream-200">
          <div className="text-olive-700 mt-0.5"><Mail className="w-4 h-4" /></div>
          <div className="flex-1">
            <div className="text-xs uppercase tracking-wider text-ink-500">{t('common.email')}</div>
            <div className="font-medium text-ink-900 mt-0.5">{user.email}</div>
            <div className="text-[11px] text-ink-500 mt-0.5">{t('profile.email_locked')}</div>
          </div>
        </div>

        {/* Téléphone */}
        <div className="flex items-start gap-3 py-2 border-b border-cream-200">
          <div className="text-olive-700 mt-0.5"><Phone className="w-4 h-4" /></div>
          <div className="flex-1">
            <div className="text-xs uppercase tracking-wider text-ink-500">{t('profile.phone')}</div>
            {editing ? (
              <input type="tel" className="input mt-1" maxLength={25}
                value={form.phone}
                onChange={e => setForm({ ...form, phone: e.target.value })}
                placeholder={t('auth.phone_placeholder')} />
            ) : (
              <div className="font-medium text-ink-900 mt-0.5">
                {user.phone || <span className="text-ink-400 font-normal italic">{t('profile.not_set')}</span>}
              </div>
            )}
          </div>
        </div>

        {/* Rôle */}
        <div className="flex items-start gap-3 py-2 border-b border-cream-200">
          <div className="text-olive-700 mt-0.5"><Shield className="w-4 h-4" /></div>
          <div className="flex-1">
            <div className="text-xs uppercase tracking-wider text-ink-500">{t('profile.roles')}</div>
            <div className="flex gap-1.5 mt-1 flex-wrap">
              {(user.roles || []).map((r) => (
                <span key={r} className="badge bg-olive-100 text-olive-800 text-xs">{r}</span>
              ))}
            </div>
          </div>
        </div>

        {/* Crédits — visible uniquement pour le rôle "agriculture" */}
        {(user.roles || []).includes('agriculture') && (
          <div className="flex items-start gap-3 py-2">
            <div className="text-olive-700 mt-0.5"><Sparkles className="w-4 h-4" /></div>
            <div className="flex-1">
              <div className="text-xs uppercase tracking-wider text-ink-500">{t('profile.credits')}</div>
              <div className="grid grid-cols-3 gap-2 mt-1.5">
                <CreditBox label={t('profile.c_standard')} value={user.standard_remaining} />
                <CreditBox label={t('profile.c_improved')} value={user.improved_remaining} />
                <CreditBox label={t('profile.c_pred')} value={user.prediction_credits} />
              </div>
            </div>
          </div>
        )}
      </div>

      {pwdModal && <PasswordModal onClose={() => setPwdModal(false)} toast={toast} />}
    </div>
  )
}


function CreditBox({ label, value }) {
  return (
    <div className="bg-cream-100 border border-cream-300 rounded p-2 text-center">
      <div className="text-lg font-display text-olive-800">{value ?? 0}</div>
      <div className="text-[10px] uppercase text-ink-500 tracking-wider">{label}</div>
    </div>
  )
}


// ════════════════ MODAL CHANGER MOT DE PASSE ════════════════
function PasswordModal({ onClose, toast }) {
  const { t } = useTranslation()
  const [cur, setCur] = useState('')
  const [nw, setNw] = useState('')
  const [cf, setCf] = useState('')
  const [showCur, setShowCur] = useState(false)
  const [showNw, setShowNw] = useState(false)
  const [showCf, setShowCf] = useState(false)
  const [loading, setLoading] = useState(false)

  const pwdOk = useMemo(() => PWD_RULES.every((r) => r.test(nw)), [nw])
  const confirmOk = cf.length > 0 && nw === cf
  const canSubmit = cur.length > 0 && pwdOk && confirmOk && cur !== nw

  async function submit(e) {
    e.preventDefault()
    if (!canSubmit) {
      toast.error(t('profile.check_rules'))
      return
    }
    setLoading(true)
    try {
      await api.post('/api/auth/change-password', {
        current_password: cur,
        new_password: nw,
        new_password_confirm: cf,
      })
      toast.success(t('profile.pwd_changed'))
      onClose()
    } catch (e) {
      const d = e.response?.data?.detail
      const msg = typeof d === 'string' ? d : Array.isArray(d) ? d[0]?.msg : t('profile.change_error')
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-6 fade-in">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Lock className="w-5 h-5 text-olive-700" />
            <h3 className="font-display text-lg">{t('profile.modal_title')}</h3>
          </div>
          <button onClick={onClose} className="text-ink-500 hover:text-ink-800" disabled={loading}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4" noValidate>
          <PasswordField label={t('profile.cur_pwd')} value={cur} onChange={setCur}
            show={showCur} toggle={() => setShowCur(v => !v)} autoComplete="current-password" />

          <div>
            <PasswordField label={t('profile.new_pwd')} value={nw} onChange={setNw}
              show={showNw} toggle={() => setShowNw(v => !v)} autoComplete="new-password" />
            {nw.length > 0 && (
              <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
                {PWD_RULES.map((r) => (
                  <div key={r.key}
                    className={`flex items-center gap-1.5 text-[11px] ${r.test(nw) ? 'text-emerald-700' : 'text-ink-500'
                      }`}>
                    {r.test(nw) ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                    {t(r.labelKey)}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <PasswordField label={t('profile.confirm_new')} value={cf} onChange={setCf}
              show={showCf} toggle={() => setShowCf(v => !v)} autoComplete="new-password"
              error={cf.length > 0 && !confirmOk ? t('profile.not_match') : ''} />
          </div>

          {cur && nw && cur === nw && (
            <div className="text-[11px] text-red-600">
              {t('profile.must_differ')}
            </div>
          )}

          <div className="flex gap-2 justify-end pt-2">
            <button type="button" onClick={onClose} className="btn-ghost text-sm" disabled={loading}>
              {t('common.cancel')}
            </button>
            <button type="submit" className="btn-primary text-sm disabled:opacity-60"
              disabled={loading || !canSubmit}>
              {loading
                ? <><Loader2 className="w-4 h-4 animate-spin" /> {t('profile.modifying')}</>
                : <><Check className="w-4 h-4" /> {t('profile.confirm')}</>}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}


function PasswordField({ label, value, onChange, show, toggle, autoComplete, error }) {
  const { t } = useTranslation()
  return (
    <div>
      <label className="label">{label}</label>
      <div className="relative">
        <input
          type={show ? 'text' : 'password'}
          className={`input pr-10 ${error ? 'border-red-400' : ''}`}
          required minLength={8} maxLength={72}
          autoComplete={autoComplete}
          value={value} onChange={(e) => onChange(e.target.value)} />
        <button type="button" onClick={toggle}
          className="absolute end-2 top-1/2 -translate-y-1/2 text-ink-500 hover:text-ink-700"
          aria-label={show ? t('auth.hide') : t('auth.show')}>
          {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
      {error && <div className="text-[11px] text-red-600 mt-1">{error}</div>}
    </div>
  )
}
