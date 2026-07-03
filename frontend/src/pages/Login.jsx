import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Sprout, Loader2, Eye, EyeOff } from 'lucide-react'
import api from '../api/client'
import { useAuth } from '../store/auth'
import { useToast } from '../store/toast'
import LanguageSwitcher from '../components/LanguageSwitcher'

export default function Login() {
  const navigate = useNavigate()
  const setSession = useAuth((s) => s.setSession)
  const toast = useToast()
  const { t } = useTranslation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPwd, setShowPwd] = useState(false)
  const [loading, setLoading] = useState(false)

  async function onSubmit(e) {
    e.preventDefault()
    setLoading(true)
    try {
      const { data } = await api.post('/api/auth/login', {
        email: email.trim().toLowerCase(),
        password,
      })
      setSession(data.user, data.access_token)
      toast.success(`${t('auth.welcome')}, ${data.user.full_name}`)

      const roles = data.user.roles || []
      if (roles.includes('admin')) navigate('/admin')
      else if (roles.includes('researcher')) navigate('/researcher')
      else navigate('/farmer')
    } catch (err) {
      const detail = err.response?.data?.detail
      let message = t('auth.invalid_credentials') || 'Email ou mot de passe incorrect'
      if (typeof detail === 'string') message = detail
      else if (Array.isArray(detail)) message = detail[0]?.msg || message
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

        <h2 className="font-display text-2xl text-center mb-1">{t('auth.login_title')}</h2>
        <p className="text-sm text-ink-600 text-center mb-6">{t('auth.login_subtitle')}</p>

        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div>
            <label className="label">{t('common.email')}</label>
            <input type="email" className="input" required autoComplete="email"
              value={email} onChange={(e) => setEmail(e.target.value)}
              placeholder={t('auth.email_placeholder')} />
          </div>
          <div>
            <label className="label">{t('auth.password')}</label>
            <div className="relative">
              <input
                type={showPwd ? 'text' : 'password'}
                className="input pr-10"
                required minLength={8}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)} />
              <button type="button"
                onClick={() => setShowPwd((v) => !v)}
                className="absolute end-2 top-1/2 -translate-y-1/2 text-ink-500 hover:text-ink-700"
                aria-label={showPwd ? t('auth.hide') : t('auth.show')}>
                {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button type="submit" disabled={loading || !email || password.length < 8}
            className="btn-primary w-full py-2.5 disabled:opacity-60">
            {loading
              ? <><Loader2 className="w-4 h-4 animate-spin" /> {t('auth.logging_in')}</>
              : t('auth.submit_login')}
          </button>
        </form>

        <p className="text-sm text-center text-ink-600 mt-6">
          {t('auth.no_account')}{' '}
          <Link to="/register" className="text-olive-700 font-medium hover:underline">
            {t('auth.register')}
          </Link>
        </p>
      </div>
    </div>
  )
}
