import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import api from '../../api/client'
import { useToast } from '../../store/toast'
import PageHeader from '../../components/common/PageHeader'
import {
  Loader2, ArrowRight, CheckCircle, AlertCircle, XCircle,
  Filter, ShoppingCart,
} from 'lucide-react'

export default function FarmerInvoices() {
  const nav = useNavigate()
  const toast = useToast()
  const { t, i18n } = useTranslation()
  const locale = 'fr-FR'
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')

  function load(status) {
    setLoading(true)
    const url = status && status !== 'all'
      ? `/api/payments/invoices?status=${status}`
      : '/api/payments/invoices'
    api.get(url)
      .then(({ data }) => setItems(data || []))
      .catch(e => toast.error(e.response?.data?.detail || t('common.loading_error')))
      .finally(() => setLoading(false))
  }
  useEffect(() => { load(filter) }, [filter])

  const FILTERS = [
    { v: 'all',      label: t('invoices.filter_all') },
    { v: 'pending',  label: t('invoices.filter_pending') },
    { v: 'approved', label: t('invoices.filter_approved') },
    { v: 'rejected', label: t('invoices.filter_rejected') },
  ]

  return (
    <div className="fade-in max-w-5xl">
      <PageHeader title={t('invoices.title')} subtitle={t('invoices.subtitle')} />

      {/* FILTRES */}
      <div className="flex flex-wrap items-center gap-2 mb-5">
        <Filter className="w-4 h-4 text-ink-500" />
        {FILTERS.map(f => (
          <button key={f.v} onClick={() => setFilter(f.v)}
            className={`px-3 py-1 rounded-md text-xs transition-colors ${
              filter === f.v
                ? 'bg-olive-700 text-white'
                : 'bg-white border border-cream-300 hover:bg-cream-100'
            }`}>
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-center py-12">
          <Loader2 className="w-6 h-6 animate-spin mx-auto" />
        </div>
      ) : items.length === 0 ? (
        <div className="card-padded text-center py-12">
          <ShoppingCart className="w-10 h-10 mx-auto text-ink-300 mb-3" />
          <div className="font-display text-lg mb-2">{t('invoices.empty')}</div>
          <p className="text-sm text-ink-500 mb-4">
            {filter === 'all'
              ? t('invoices.empty_hint_all')
              : t('invoices.empty_hint_status', { status: filter })}
          </p>
          <button onClick={() => nav('/farmer/subscription')} className="btn-primary">
            {t('appointments.see_plans')}
          </button>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-cream-200 text-xs uppercase tracking-wider text-ink-500">
              <tr>
                <th className="text-left px-4 py-2">{t('invoices.col_reference')}</th>
                <th className="text-left px-4 py-2">{t('invoices.col_plan')}</th>
                <th className="text-right px-4 py-2">{t('invoices.col_amount')}</th>
                <th className="text-left px-4 py-2">{t('invoices.col_date')}</th>
                <th className="text-left px-4 py-2">{t('invoices.col_status')}</th>
                <th className="px-4 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {items.map(inv => (
                <tr key={inv.id}
                  className="border-t border-cream-200 hover:bg-cream-50 cursor-pointer"
                  onClick={() => nav(`/farmer/invoice/${inv.id}`)}>
                  <td className="px-4 py-3 font-mono text-xs">{inv.reference}</td>
                  <td className="px-4 py-3">{inv.plan_name}</td>
                  <td className="px-4 py-3 text-right font-mono">
                    {Number(inv.amount).toLocaleString(locale)} DA
                  </td>
                  <td className="px-4 py-3 text-ink-600">
                    {new Date(inv.created_at).toLocaleDateString(locale)}
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={inv.status} t={t} /></td>
                  <td className="px-4 py-3 text-right">
                    <ArrowRight className="w-4 h-4 text-ink-400 inline" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function StatusBadge({ status, t }) {
  const map = {
    pending:  { Icon: AlertCircle, color: 'bg-terra-100 text-terra-700', labelKey: 'invoices.status_pending' },
    approved: { Icon: CheckCircle, color: 'bg-olive-100 text-olive-700', labelKey: 'invoices.status_approved' },
    rejected: { Icon: XCircle,     color: 'bg-red-100 text-red-700',     labelKey: 'invoices.status_rejected' },
  }
  const cfg = map[status] || map.pending
  const Icon = cfg.Icon
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs ${cfg.color}`}>
      <Icon className="w-3 h-3" />{t(cfg.labelKey)}
    </span>
  )
}
