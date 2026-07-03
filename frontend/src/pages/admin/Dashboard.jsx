import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../../api/client'
import PageHeader from '../../components/common/PageHeader'
import {
  Loader2, Users, Activity, Cpu, Wallet, ArrowRight,
  FileText, TrendingUp,
} from 'lucide-react'

export default function AdminDashboard() {
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.get('/api/admin/dashboard')
      .then(({ data }) => setStats(data))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  if (loading) return <div className="text-center py-20"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>

  return (
    <div className="fade-in max-w-6xl">
      <PageHeader title="Administration" subtitle="Vue d'ensemble de la plateforme" />

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-6">
        <Stat icon={<Users />} label="Utilisateurs" value={stats?.users?.total ?? 0}
              hint={`${stats?.users?.active ?? 0} actifs`} />
        <Stat icon={<Wallet />} label="Avec crédits" value={stats?.users?.with_credits ?? 0} />
        <Stat icon={<FileText />} label="Diagnostics" value={stats?.activity?.diagnostics ?? 0} />
        <Stat icon={<TrendingUp />} label="Prédictions" value={stats?.activity?.predictions ?? 0} />
        <Stat icon={<Cpu />} label="Modèles ML actifs" value={stats?.models ?? 0} />
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        <Link to="/admin/users" className="card-padded hover:shadow-card group">
          <Users className="w-6 h-6 text-olive-700 mb-2" />
          <h3 className="font-display text-lg">Gestion utilisateurs</h3>
          <p className="text-sm text-ink-600 mt-1">CRUD complet, rôles, activation</p>
          <ArrowRight className="w-4 h-4 mt-2 text-ink-400 group-hover:text-olive-700" />
        </Link>
        <Link to="/admin/audit" className="card-padded hover:shadow-card group">
          <Activity className="w-6 h-6 text-olive-700 mb-2" />
          <h3 className="font-display text-lg">Audit log</h3>
          <p className="text-sm text-ink-600 mt-1">Traçabilité des actions</p>
          <ArrowRight className="w-4 h-4 mt-2 text-ink-400 group-hover:text-olive-700" />
        </Link>
        <Link to="/admin/models" className="card-padded hover:shadow-card group">
          <Cpu className="w-6 h-6 text-olive-700 mb-2" />
          <h3 className="font-display text-lg">Modèles ML</h3>
          <p className="text-sm text-ink-600 mt-1">Versions, métriques, recharger</p>
          <ArrowRight className="w-4 h-4 mt-2 text-ink-400 group-hover:text-olive-700" />
        </Link>
      </div>
    </div>
  )
}

function Stat({ icon, label, value, hint }) {
  return (
    <div className="card-padded">
      <div className="text-olive-700 mb-2">{icon}</div>
      <div className="text-xs uppercase tracking-wider text-ink-500 mb-1">{label}</div>
      <div className="font-display text-3xl">{value}</div>
      {hint && <div className="text-xs text-ink-500 mt-1">{hint}</div>}
    </div>
  )
}
