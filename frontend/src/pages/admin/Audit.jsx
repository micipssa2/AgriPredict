import { useEffect, useState } from 'react'
import api from '../../api/client'
import PageHeader from '../../components/common/PageHeader'
import { Loader2, Activity } from 'lucide-react'

export default function AdminAudit() {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.get('/api/admin/audit', { params: { limit: 100 } })
      .then(({ data }) => setItems(Array.isArray(data) ? data : []))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  if (loading) return <div className="text-center py-20"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>

  return (
    <div className="fade-in max-w-5xl">
      <PageHeader title="Audit log" subtitle="Traçabilité des actions sensibles" />

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-cream-100 border-b border-cream-300">
            <tr>
              <th className="text-left p-3 font-medium">Date</th>
              <th className="text-left p-3 font-medium">Acteur</th>
              <th className="text-left p-3 font-medium">Action</th>
              <th className="text-left p-3 font-medium">Cible</th>
              <th className="text-left p-3 font-medium">Détails</th>
            </tr>
          </thead>
          <tbody>
            {items.map((a) => (
              <tr key={a.id} className="border-b border-cream-300">
                <td className="p-3 text-xs whitespace-nowrap">{new Date(a.created_at).toLocaleString('fr-FR')}</td>
                <td className="p-3 text-xs">{a.user_email || '—'}</td>
                <td className="p-3"><span className="badge bg-cream-200">{a.action}</span></td>
                <td className="p-3 text-xs">{a.entity}#{a.entity_id}</td>
                <td className="p-3 text-xs font-mono text-ink-600">
                  {a.details ? JSON.stringify(a.details).slice(0, 80) : '—'}
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr><td colSpan={5} className="p-6 text-center text-ink-500">Aucune entrée</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
