import { useEffect, useState } from 'react'
import api from '../../api/client'
import { useToast } from '../../store/toast'
import PageHeader from '../../components/common/PageHeader'
import FormField from '../../components/common/FormField'
import {
  Loader2, Search, Plus, Edit, Trash2, KeyRound, X,
  CheckCircle2, XCircle, Crown,
} from 'lucide-react'

export default function AdminUsers() {
  const toast = useToast()
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [filterRole, setFilterRole] = useState('')
  const [page, setPage] = useState(0)
  const [editing, setEditing] = useState(null)
  const [creating, setCreating] = useState(false)
  const [resetting, setResetting] = useState(null)
  const limit = 20

  async function load() {
    setLoading(true)
    try {
      const params = { skip: page * limit, limit }
      if (search) params.q = search
      if (filterRole) params.role = filterRole
      const { data } = await api.get('/api/admin/users', { params })
      setItems(Array.isArray(data?.items) ? data.items : [])
      setTotal(data?.total || 0)
    } catch (e) {
      toast.error('Erreur chargement')
    } finally { setLoading(false) }
  }

  useEffect(() => { load() }, [page, filterRole])
  useEffect(() => {
    const t = setTimeout(() => { setPage(0); load() }, 300)
    return () => clearTimeout(t)
  }, [search])

  async function deleteUser(id) {
    if (!confirm('Supprimer définitivement cet utilisateur ?')) return
    try {
      await api.delete(`/api/admin/users/${id}`)
      toast.success('Utilisateur supprimé')
      load()
    } catch (e) { toast.error(e.response?.data?.detail || 'Erreur') }
  }

  return (
    <div className="fade-in max-w-6xl">
      <PageHeader
        title="Utilisateurs"
        subtitle={`${total} compte(s) au total`}
        actions={
          <button onClick={() => setCreating(true)} className="btn-primary">
            <Plus className="w-4 h-4" /> Nouvel utilisateur
          </button>
        }
      />

      <div className="grid sm:grid-cols-2 gap-3 mb-4">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
          <input className="input pl-9" placeholder="Rechercher email ou nom…"
            value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className="input" value={filterRole} onChange={(e) => setFilterRole(e.target.value)}>
          <option value="">Tous les rôles</option>
          <option value="admin">Admin</option>
          <option value="farmer">Farmer</option>
        </select>
      </div>

      {loading ? (
        <div className="text-center py-12"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>
      ) : (
        <>
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-cream-100 border-b border-cream-300">
                <tr>
                  <th className="text-left p-3 font-medium">Email / Nom</th>
                  <th className="text-left p-3 font-medium">Rôles</th>
                  <th className="text-left p-3 font-medium">Statut</th>
                  <th className="text-right p-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((u) => (
                  <tr key={u.id} className="border-b border-cream-300">
                    <td className="p-3">
                      <div className="font-medium">{u.full_name}</div>
                      <div className="text-xs text-ink-600">{u.email}</div>
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1">
                        {u.roles?.map((r) => (
                          <span key={r} className={`badge ${r === 'admin' ? 'bg-terra-100 text-terra-800'
                            : 'bg-cream-200 text-ink-700'
                            }`}>{r}</span>
                        ))}
                      </div>
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-2">
                        {u.is_active
                          ? <span className="flex items-center gap-1 text-xs text-olive-700">
                            <CheckCircle2 className="w-3 h-3" /> Actif
                          </span>
                          : <span className="flex items-center gap-1 text-xs text-terra-700">
                            <XCircle className="w-3 h-3" /> Inactif
                          </span>}
                      </div>
                    </td>
                    <td className="p-3 text-right">
                      <div className="flex justify-end gap-1">
                        <button onClick={() => setEditing(u)}
                          className="p-1.5 hover:bg-cream-200 rounded" title="Modifier">
                          <Edit className="w-4 h-4 text-olive-700" />
                        </button>
                        <button onClick={() => setResetting(u)}
                          className="p-1.5 hover:bg-cream-200 rounded" title="Reset password">
                          <KeyRound className="w-4 h-4 text-terra-600" />
                        </button>
                        <button onClick={() => deleteUser(u.id)}
                          className="p-1.5 hover:bg-terra-50 rounded" title="Supprimer">
                          <Trash2 className="w-4 h-4 text-terra-700" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {items.length === 0 && (
                  <tr><td colSpan={4} className="p-6 text-center text-ink-500">Aucun utilisateur</td></tr>
                )}
              </tbody>
            </table>
          </div>

          {total > limit && (
            <div className="flex items-center justify-between mt-4 text-sm">
              <span className="text-ink-600">Page {page + 1} / {Math.ceil(total / limit)}</span>
              <div className="flex gap-2">
                <button onClick={() => setPage(p => Math.max(0, p - 1))}
                  disabled={page === 0} className="btn-ghost">Précédent</button>
                <button onClick={() => setPage(p => p + 1)}
                  disabled={(page + 1) * limit >= total} className="btn-ghost">Suivant</button>
              </div>
            </div>
          )}
        </>
      )}

      {(editing || creating) && (
        <UserModal user={editing} creating={creating}
          onClose={() => { setEditing(null); setCreating(false) }}
          onSaved={() => { setEditing(null); setCreating(false); load() }} />
      )}
      {resetting && (
        <ResetPasswordModal user={resetting}
          onClose={() => setResetting(null)}
          onDone={() => setResetting(null)} />
      )}
    </div>
  )
}

function UserModal({ user, creating, onClose, onSaved }) {
  const toast = useToast()
  const [form, setForm] = useState(creating
    ? { email: '', full_name: '', password: '', roles: ['farmer'], phone: '' }
    : { ...user, password: '' }
  )
  const [submitting, setSubmitting] = useState(false)
  const ALL_ROLES = ['admin', 'farmer']

  function toggleRole(r) {
    const has = form.roles.includes(r)
    setForm({ ...form, roles: has ? form.roles.filter(x => x !== r) : [...form.roles, r] })
  }

  async function submit(e) {
    e.preventDefault()
    setSubmitting(true)
    try {
      if (creating) {
        await api.post('/api/admin/users', form)
        toast.success('Utilisateur créé')
      } else {
        const payload = { ...form }
        delete payload.password; delete payload.id; delete payload.created_at
        delete payload.updated_at
        await api.put(`/api/admin/users/${user.id}`, payload)
        toast.success('Utilisateur modifié')
      }
      onSaved()
    } catch (e) { toast.error(e.response?.data?.detail || 'Erreur') }
    finally { setSubmitting(false) }
  }

  return (
    <div className="fixed inset-0 bg-ink-950/40 flex items-center justify-center p-4 z-50">
      <div className="card-padded max-w-lg w-full max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-4">
          <h2 className="font-display text-xl">{creating ? 'Nouvel utilisateur' : 'Modifier utilisateur'}</h2>
          <button onClick={onClose}><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={submit} className="space-y-3">
          <FormField label="Nom complet" required value={form.full_name}
            onChange={(v) => setForm({ ...form, full_name: v })} />
          <FormField label="Email" required value={form.email}
            onChange={(v) => setForm({ ...form, email: v })} />
          {creating && (
            <FormField label="Mot de passe (min 8)" required value={form.password}
              onChange={(v) => setForm({ ...form, password: v })} />
          )}
          <div>
            <label className="label">Rôles</label>
            <div className="flex flex-wrap gap-2">
              {ALL_ROLES.map(r => (
                <button type="button" key={r} onClick={() => toggleRole(r)}
                  className={`px-3 py-1 rounded text-xs font-medium ${form.roles.includes(r)
                    ? 'bg-olive-700 text-white'
                    : 'bg-cream-200 text-ink-700'
                    }`}>{r}</button>
              ))}
            </div>
          </div>
          <FormField label="Téléphone" value={form.phone || ''}
            onChange={(v) => setForm({ ...form, phone: v })} />
          <div className="flex gap-4">
            {!creating && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
                Compte actif
              </label>
            )}
          </div>

          <div className="flex gap-2 pt-2">
            <button type="submit" disabled={submitting} className="btn-primary flex-1">
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Enregistrer'}
            </button>
            <button type="button" onClick={onClose} className="btn-ghost">Annuler</button>
          </div>
        </form>
      </div>
    </div>
  )
}

function ResetPasswordModal({ user, onClose, onDone }) {
  const toast = useToast()
  const [pwd, setPwd] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit(e) {
    e.preventDefault()
    if (pwd.length < 8) { toast.warning('Min 8 caractères'); return }
    setSubmitting(true)
    try {
      await api.post(`/api/admin/users/${user.id}/reset-password`, { new_password: pwd })
      toast.success('Mot de passe réinitialisé')
      onDone()
    } catch (e) { toast.error(e.response?.data?.detail || 'Erreur') }
    finally { setSubmitting(false) }
  }

  return (
    <div className="fixed inset-0 bg-ink-950/40 flex items-center justify-center p-4 z-50">
      <div className="card-padded max-w-md w-full">
        <div className="flex justify-between items-center mb-4">
          <h2 className="font-display text-xl">Réinitialiser le mot de passe</h2>
          <button onClick={onClose}><X className="w-5 h-5" /></button>
        </div>
        <p className="text-sm text-ink-600 mb-4">
          Pour <strong>{user.full_name}</strong> ({user.email})
        </p>
        <form onSubmit={submit} className="space-y-3">
          <FormField label="Nouveau mot de passe (min 8)" type="text" required
            value={pwd} onChange={setPwd} />
          <div className="flex gap-2">
            <button type="submit" disabled={submitting} className="btn-terra flex-1">
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Réinitialiser'}
            </button>
            <button type="button" onClick={onClose} className="btn-ghost">Annuler</button>
          </div>
        </form>
      </div>
    </div>
  )
}
