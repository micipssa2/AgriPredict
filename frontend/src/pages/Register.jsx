import { useMemo, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  Sprout, Loader2, Tractor, FlaskConical, Eye, EyeOff,
  Check, X,
} from 'lucide-react'
import api from '../api/client'
import { useAuth } from '../store/auth'
import { useToast } from '../store/toast'
import LanguageSwitcher from '../components/LanguageSwitcher'

// ════════════ Politique mot de passe (alignée backend) ════════════
const PWD_RULES = [
  { key: 'len', test: (v) => v.length >= 8, labelKey: 'auth.pwd_len' },
  { key: 'lower', test: (v) => /[a-z]/.test(v), labelKey: 'auth.pwd_lower' },
  { key: 'upper', test: (v) => /[A-Z]/.test(v), labelKey: 'auth.pwd_upper' },
  { key: 'digit', test: (v) => /\d/.test(v), labelKey: 'auth.pwd_digit' },
]

function passwordScore(v) {
  if (!v) return 0
  let n = PWD_RULES.filter((r) => r.test(v)).length
  if (v.length >= 12) n += 1
  if (/[^A-Za-z0-9]/.test(v)) n += 1   // bonus caractère spécial
  return Math.min(n, 6)
}

function StrengthBar({ value }) {
  const { t } = useTranslation()
  const score = passwordScore(value)
  const pct = (score / 6) * 100
  const color =
    score <= 2 ? 'bg-red-500'
      : score <= 4 ? 'bg-amber-500'
        : 'bg-emerald-600'
  const label =
    score === 0 ? '—'
      : score <= 2 ? t('auth.weak')
        : score <= 4 ? t('auth.medium')
          : t('auth.strong')
  return (
    <div className="mt-1">
      <div className="h-1.5 w-full bg-ink-100 rounded-full overflow-hidden">
        <div className={`h-full transition-all ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <div className="text-[11px] text-ink-500 mt-1">{t('auth.strength')} {label}</div>
    </div>
  )
}

function Rule({ ok, children }) {
  return (
    <div className={`flex items-center gap-1.5 text-[11px] ${ok ? 'text-emerald-700' : 'text-ink-500'}`}>
      {ok ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
      {children}
    </div>
  )
}


export default function Register() {
  const navigate = useNavigate()
  const setSession = useAuth((s) => s.setSession)
  const toast = useToast()
  const { t } = useTranslation()

  const [form, setForm] = useState({
    email: '', full_name: '', password: '', password_confirm: '',
    role: 'farmer', phone: '', institut: '',
  })
  const [showPwd, setShowPwd] = useState(false)
  const [showPwd2, setShowPwd2] = useState(false)
  const [loading, setLoading] = useState(false)

  const isResearcher = form.role === 'researcher'
  const pwdOk = useMemo(() => PWD_RULES.every((r) => r.test(form.password)), [form.password])
  const confirmOk = form.password_confirm.length > 0 && form.password === form.password_confirm
  const canSubmit =
    form.email.includes('@') &&
    form.full_name.trim().length >= 2 &&
    pwdOk &&
    confirmOk &&
    (!isResearcher || form.institut.trim().length > 0)

  async function onSubmit(e) {
    e.preventDefault()
    if (!pwdOk) {
      toast.error(t('auth.err_pwd_rules'))
      return
    }
    if (!confirmOk) {
      toast.error(t('auth.pwd_mismatch'))
      return
    }
    if (isResearcher && !form.institut.trim()) {
      toast.error(t('auth.err_institut'))
      return
    }
    setLoading(true)
    try {
      const payload = {
        email: form.email.trim().toLowerCase(),
        full_name: form.full_name.trim(),
        password: form.password,
        password_confirm: form.password_confirm,
        role: form.role,
        phone: form.phone.trim() || null,
        institut: isResearcher ? form.institut.trim() : null,
      }
      const { data } = await api.post('/api/auth/register', payload)
      setSession(data.user, data.access_token)
      toast.success(`${t('auth.welcome')}, ${data.user.full_name}`)
      const roles = data.user.roles || []
      if (roles.includes('admin')) navigate('/admin')
      else if (roles.includes('researcher')) navigate('/researcher')
      else navigate('/farmer')
    } catch (err) {
      const detail = err.response?.data?.detail
      let message = t('auth.register_error')
      if (Array.isArray(detail)) message = detail[0]?.msg || message
      else if (typeof detail === 'string') message = detail
      toast.error(message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-cream-100 p-6">
      <div className="card-padded w-full max-w-md relative">
        <div className="absolute top-3 end-3">
          <LanguageSwitcher compact />
        </div>

        <Link to="/" className="flex items-center gap-2 mb-8 justify-center">
          <Sprout className="w-7 h-7 text-olive-700" />
          <span className="font-display text-2xl font-semibold">AgriPredict</span>
        </Link>

        <h2 className="font-display text-2xl text-center mb-1">
          {t('auth.register_title')}
        </h2>
        <p className="text-sm text-ink-600 text-center mb-6">
          {isResearcher
            ? t('auth.sub_researcher')
            : t('auth.sub_farmer')}
        </p>

        {/* Type de compte */}
        <div className="grid grid-cols-2 gap-2 mb-5">
          <button
            type="button"
            onClick={() => setForm({ ...form, role: 'farmer' })}
            className={`p-3 rounded-lg border-2 flex flex-col items-center gap-1 transition ${form.role === 'farmer'
              ? 'border-olive-700 bg-olive-50 text-olive-900'
              : 'border-ink-200 bg-white text-ink-600 hover:border-ink-300'
              }`}
          >
            <Tractor className="w-5 h-5" />
            <span className="text-sm font-medium">{t('auth.role_farmer')}</span>
          </button>

          <button
            type="button"
            onClick={() => setForm({ ...form, role: 'researcher' })}
            className={`p-3 rounded-lg border-2 flex flex-col items-center gap-1 transition ${form.role === 'researcher'
              ? 'border-olive-700 bg-olive-50 text-olive-900'
              : 'border-ink-200 bg-white text-ink-600 hover:border-ink-300'
              }`}
          >
            <FlaskConical className="w-5 h-5" />
            <span className="text-sm font-medium">{t('auth.role_researcher')}</span>
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div>
            <label className="label">{t('auth.full_name')}</label>
            <input type="text" className="input" required minLength={2} maxLength={120}
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
          </div>

          <div>
            <label className="label">{t('common.email')}</label>
            <input type="email" className="input" required autoComplete="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>

          {isResearcher && (
            <div>
              <label className="label">{t('auth.institut_label')}</label>
              <input
                type="text" className="input" required maxLength={160}
                placeholder={t('auth.institut_ph')}
                value={form.institut}
                onChange={(e) => setForm({ ...form, institut: e.target.value })} />
            </div>
          )}

          <div>
            <label className="label">{t('auth.phone_optional')}</label>
            <input type="tel" className="input"
              placeholder={t('auth.phone_placeholder')}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>

          {/* Mot de passe avec œil */}
          <div>
            <label className="label">{t('auth.password')}</label>
            <div className="relative">
              <input
                type={showPwd ? 'text' : 'password'}
                className="input pr-10"
                required minLength={8} maxLength={72}
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })} />
              <button type="button"
                onClick={() => setShowPwd((v) => !v)}
                className="absolute end-2 top-1/2 -translate-y-1/2 text-ink-500 hover:text-ink-700"
                aria-label={showPwd ? t('auth.hide') : t('auth.show')}>
                {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <StrengthBar value={form.password} />
            {form.password.length > 0 && (
              <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
                {PWD_RULES.map((r) => (
                  <Rule key={r.key} ok={r.test(form.password)}>{t(r.labelKey)}</Rule>
                ))}
              </div>
            )}
          </div>

          {/* Confirmation */}
          <div>
            <label className="label">{t('auth.confirm_password')}</label>
            <div className="relative">
              <input
                type={showPwd2 ? 'text' : 'password'}
                className={`input pr-10 ${form.password_confirm.length > 0 && !confirmOk ? 'border-red-400' : ''
                  }`}
                required minLength={8} maxLength={72}
                autoComplete="new-password"
                value={form.password_confirm}
                onChange={(e) => setForm({ ...form, password_confirm: e.target.value })} />
              <button type="button"
                onClick={() => setShowPwd2((v) => !v)}
                className="absolute end-2 top-1/2 -translate-y-1/2 text-ink-500 hover:text-ink-700"
                aria-label={showPwd2 ? t('auth.hide') : t('auth.show')}>
                {showPwd2 ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {form.password_confirm.length > 0 && !confirmOk && (
              <div className="text-[11px] text-red-600 mt-1">
                {t('auth.pwd_mismatch')}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={loading || !canSubmit}
            className="btn-primary w-full py-2.5 mt-2 flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {loading
              ? <><Loader2 className="w-4 h-4 animate-spin" /> {t('auth.creating')}</>
              : t('auth.submit_register')}
          </button>
        </form>

        <p className="text-sm text-center text-ink-600 mt-6">
          {t('auth.already_account')}{' '}
          <Link to="/login" className="text-olive-700 font-medium hover:underline">
            {t('auth.login')}
          </Link>
        </p>
      </div>
    </div>
  )
}
