import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import api from '../../api/client'
import { useToast } from '../../store/toast'
import PageHeader from '../../components/common/PageHeader'
import {
  Loader2, Calendar, MapPin, Clock, Sprout, FileText,
  CheckCircle, Truck, FlaskConical, XCircle, Hourglass,
} from 'lucide-react'

const STATUS_MAP = {
  scheduled:   { Icon: Calendar,     color: 'bg-cream-200 text-ink-700',   labelKey: 'appointments.status_scheduled' },
  field_visit: { Icon: Truck,        color: 'bg-olive-100 text-olive-800', labelKey: 'appointments.status_field_visit' },
  analysis:    { Icon: FlaskConical, color: 'bg-terra-100 text-terra-700', labelKey: 'appointments.status_analysis' },
  completed:   { Icon: CheckCircle,  color: 'bg-olive-100 text-olive-800', labelKey: 'appointments.status_completed' },
  cancelled:   { Icon: XCircle,      color: 'bg-red-100 text-red-700',     labelKey: 'appointments.status_cancelled' },
}

export default function FarmerAppointments() {
  const nav = useNavigate()
  const toast = useToast()
  const { t, i18n } = useTranslation()
  const locale = 'fr-FR'
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.get('/api/payments/appointments')
      .then(({ data }) => setItems(data || []))
      .catch(e => toast.error(e.response?.data?.detail || t('common.loading_error')))
      .finally(() => setLoading(false))
  }, [])

  return (
    <div className="fade-in max-w-5xl">
      <PageHeader
        title={t('appointments.my_title')}
        subtitle={t('appointments.my_subtitle')}
      />

      {loading ? (
        <div className="text-center py-12">
          <Loader2 className="w-6 h-6 animate-spin mx-auto" />
        </div>
      ) : items.length === 0 ? (
        <div className="card-padded text-center py-12">
          <Calendar className="w-10 h-10 mx-auto text-ink-300 mb-3" />
          <div className="font-display text-lg mb-2">{t('appointments.no_appointments')}</div>
          <p className="text-sm text-ink-500 mb-4">
            {t('appointments.empty_hint')}
          </p>
          <button onClick={() => nav('/farmer/subscription')} className="btn-primary">
            {t('appointments.see_plans')}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map(a => {
            const cfg = STATUS_MAP[a.status] || STATUS_MAP.scheduled
            const Icon = cfg.Icon
            return (
              <div key={a.id} className="card-padded">
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <h3 className="font-display text-lg">
                      {a.invoice_ref || t('appointments.ref', { id: a.id })}
                    </h3>
                    <p className="text-xs text-ink-500">
                      {t('appointments.created_on', { date: new Date(a.created_at).toLocaleDateString(locale) })}
                    </p>
                  </div>
                  <span className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs ${cfg.color}`}>
                    <Icon className="w-3 h-3" />{t(cfg.labelKey)}
                  </span>
                </div>

                <div className="grid sm:grid-cols-2 gap-3 text-sm">
                  {a.appointment_date && (
                    <div className="flex items-start gap-2">
                      <Clock className="w-4 h-4 text-ink-400 mt-0.5 shrink-0" />
                      <div>
                        <div className="text-xs text-ink-500">{t('appointments.planned_date')}</div>
                        <div>{new Date(a.appointment_date).toLocaleString(locale)}</div>
                      </div>
                    </div>
                  )}
                  {!a.appointment_date && a.status === 'scheduled' && (
                    <div className="flex items-start gap-2">
                      <Hourglass className="w-4 h-4 text-ink-400 mt-0.5 shrink-0" />
                      <div>
                        <div className="text-xs text-ink-500">{t('appointments.planned_date')}</div>
                        <div className="italic text-ink-500">{t('appointments.awaiting_scheduling')}</div>
                      </div>
                    </div>
                  )}
                  {(a.wilaya || a.commune || a.address) && (
                    <div className="flex items-start gap-2">
                      <MapPin className="w-4 h-4 text-ink-400 mt-0.5 shrink-0" />
                      <div>
                        <div className="text-xs text-ink-500">{t('appointments.place')}</div>
                        <div>
                          {[a.address, a.commune, a.wilaya].filter(Boolean).join(', ')}
                        </div>
                      </div>
                    </div>
                  )}
                  {a.crop_type && (
                    <div className="flex items-start gap-2">
                      <Sprout className="w-4 h-4 text-ink-400 mt-0.5 shrink-0" />
                      <div>
                        <div className="text-xs text-ink-500">{t('appointments.culture')}</div>
                        <div>{a.crop_type} {a.surface && `— ${a.surface} ha`}</div>
                      </div>
                    </div>
                  )}
                </div>

                {a.issue_description && (
                  <div className="mt-3 pt-3 border-t border-cream-300">
                    <div className="text-xs text-ink-500 mb-1 flex items-center gap-1">
                      <FileText className="w-3 h-3" /> {t('appointments.problem_description')}
                    </div>
                    <p className="text-sm text-ink-700">{a.issue_description}</p>
                  </div>
                )}

                {a.admin_note && (
                  <div className="mt-3 p-3 bg-olive-50 border border-olive-200 rounded-md">
                    <div className="text-xs text-olive-700 mb-1 font-medium">{t('appointments.admin_note')}</div>
                    <p className="text-sm text-ink-700">{a.admin_note}</p>
                  </div>
                )}

                {a.invoice_id && (
                  <button onClick={() => nav(`/farmer/invoice/${a.invoice_id}`)}
                    className="btn-ghost text-xs mt-3">
                    {t('appointments.see_linked_invoice')}
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
