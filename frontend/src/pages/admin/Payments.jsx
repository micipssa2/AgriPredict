import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../api/client'
import { useToast } from '../../store/toast'
import PageHeader from '../../components/common/PageHeader'
import {
  Loader2, AlertCircle, CheckCircle, XCircle, Filter,
  ArrowRight, FileText, DollarSign, Inbox,
} from 'lucide-react'

export default function AdminPayments() {
  const nav = useNavigate()
  const toast = useToast()
  const [stats, setStats] = useState(null)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('pending')   // pending par défaut — c'est ce qui demande action
  const [planFilter, setPlanFilter] = useState('')

  function load() {
    setLoading(true)
    const params = new URLSearchParams()
    if (filter !== 'all') params.set('status', filter)
    if (planFilter)       params.set('plan', planFilter)
    const qs = params.toString() ? `?${params}` : ''
    Promise.all([
      api.get('/api/admin/payments/stats'),
      api.get('/api/admin/payments' + qs),
    ])
      .then(([s, i]) => { setStats(s.data); setItems(i.data || []) })
      .catch(e => toast.error(e.response?.data?.detail || 'Erreur'))
      .finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [filter, planFilter])

  return (
    <div className="fade-in max-w-6xl">
      <PageHeader title="Paiements" subtitle="Validation des factures et suivi du chiffre d'affaires" />

      {/* STATS */}
      {stats && (
        <div className="grid sm:grid-cols-4 gap-3 mb-6">
          <StatBox icon={<Inbox />} label="En attente" value={stats.pending}
            color="terra" highlight onClick={() => setFilter('pending')} />
          <StatBox icon={<CheckCircle />} label="Approuvées" value={stats.approved}
            color="olive" onClick={() => setFilter('approved')} />
          <StatBox icon={<XCircle />} label="Rejetées" value={stats.rejected}
            color="red" onClick={() => setFilter('rejected')} />
          <StatBox icon={<DollarSign />} label="Chiffre d'affaires"
            value={`${Number(stats.revenue_da).toLocaleString('fr-FR')} DA`} color="ink" />
        </div>
      )}

      {/* FILTRES */}
      <div className="flex flex-wrap items-center gap-2 mb-5">
        <Filter className="w-4 h-4 text-ink-500" />
        {[
          { v: 'pending',  label: 'En attente' },
          { v: 'approved', label: 'Approuvées' },
          { v: 'rejected', label: 'Rejetées' },
          { v: 'all',      label: 'Toutes' },
        ].map(f => (
          <button key={f.v} onClick={() => setFilter(f.v)}
            className={`px-3 py-1 rounded-md text-xs transition-colors ${
              filter === f.v ? 'bg-olive-700 text-white'
                             : 'bg-white border border-cream-300 hover:bg-cream-100'
            }`}>{f.label}</button>
        ))}
        <span className="mx-2 text-ink-300">|</span>
        <select value={planFilter} onChange={e => setPlanFilter(e.target.value)}
          className="input text-xs py-1">
          <option value="">Tous les plans</option>
          <option value="predictions_pack">Pack prédictions</option>
          <option value="standard">Standard</option>
          <option value="improved">Amélioré</option>
          <option value="complete">Complet</option>
        </select>
      </div>

      {loading ? (
        <div className="text-center py-12"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>
      ) : items.length === 0 ? (
        <div className="card-padded text-center py-12">
          <FileText className="w-10 h-10 mx-auto text-ink-300 mb-3" />
          <div className="font-display text-lg mb-2">Aucune facture</div>
          <p className="text-sm text-ink-500">Aucun résultat pour ces filtres.</p>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-cream-200 text-xs uppercase tracking-wider text-ink-500">
              <tr>
                <th className="text-left px-4 py-2">Référence</th>
                <th className="text-left px-4 py-2">Client</th>
                <th className="text-left px-4 py-2">Plan</th>
                <th className="text-right px-4 py-2">Montant</th>
                <th className="text-center px-4 py-2">Reçu</th>
                <th className="text-left px-4 py-2">Date</th>
                <th className="text-left px-4 py-2">Statut</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {items.map(inv => (
                <tr key={inv.id}
                  onClick={() => nav(`/admin/payments/${inv.id}`)}
                  className="border-t border-cream-200 hover:bg-cream-50 cursor-pointer">
                  <td className="px-4 py-3 font-mono text-xs">{inv.reference}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{inv.user?.full_name || '—'}</div>
                    <div className="text-xs text-ink-500">{inv.user?.email}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">{inv.plan_name}</td>
                  <td className="px-4 py-3 text-right font-mono">
                    {Number(inv.amount).toLocaleString('fr-FR')} DA
                  </td>
                  <td className="px-4 py-3 text-center">
                    {inv.receipt_uploaded
                      ? <CheckCircle className="w-4 h-4 text-olive-600 inline" />
                      : <span className="text-ink-300 text-xs">—</span>}
                  </td>
                  <td className="px-4 py-3 text-xs text-ink-600">
                    {new Date(inv.created_at).toLocaleDateString('fr-FR')}
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={inv.status} /></td>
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

function StatBox({ icon, label, value, color, onClick, highlight }) {
  const styles = {
    olive: 'border-olive-300 bg-olive-50 text-olive-700',
    terra: 'border-terra-300 bg-terra-50 text-terra-700',
    red:   'border-red-300 bg-red-50 text-red-700',
    ink:   'border-cream-300 bg-cream-100 text-ink-700',
  }
  return (
    <button onClick={onClick} disabled={!onClick}
      className={`card-padded text-left transition-shadow ${styles[color]}
        ${highlight ? 'ring-2 ring-terra-400 ring-offset-1' : ''}
        ${onClick ? 'hover:shadow-card cursor-pointer' : 'cursor-default'}`}>
      <div className="flex items-center gap-2 text-xs uppercase tracking-wider opacity-70 mb-2">
        <span className="w-4 h-4">{icon}</span>{label}
      </div>
      <div className="font-display text-2xl">{value}</div>
    </button>
  )
}

function StatusBadge({ status }) {
  const map = {
    pending:  { Icon: AlertCircle, color: 'bg-terra-100 text-terra-700', label: 'En attente' },
    approved: { Icon: CheckCircle, color: 'bg-olive-100 text-olive-700', label: 'Approuvée' },
    rejected: { Icon: XCircle,     color: 'bg-red-100 text-red-700',     label: 'Rejetée'    },
  }
  const cfg = map[status] || map.pending
  const Icon = cfg.Icon
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs ${cfg.color}`}>
      <Icon className="w-3 h-3" />{cfg.label}
    </span>
  )
}
