import { useEffect, useState, useRef } from 'react'
import api from '../../api/client'
import { useToast } from '../../store/toast'
import PageHeader from '../../components/common/PageHeader'
import {
  Loader2, Send, FileText, Trash2, Eye, X, User,
  Calendar, MessageSquare,
} from 'lucide-react'

export default function AdminRecommendations() {
  const toast = useToast()
  const fileRef = useRef(null)
  const [recos, setRecos] = useState([])
  const [farmers, setFarmers] = useState([])
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [form, setForm] = useState({
    user_id: '', title: '', description: '', file: null,
  })

  function load() {
    setLoading(true)
    Promise.all([
      api.get('/api/admin/recommendations'),
      api.get('/api/admin/recommendations/farmers'),
    ])
      .then(([rRes, fRes]) => {
        setRecos(rRes.data || [])
        setFarmers(fRes.data || [])
      })
      .catch(e => toast.error(e.response?.data?.detail || 'Erreur chargement'))
      .finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [])

  async function send(e) {
    e.preventDefault()
    if (!form.user_id) { toast.warning('Sélectionne un farmer'); return }
    if (!form.title.trim()) { toast.warning('Le titre est obligatoire'); return }
    if (!form.file) { toast.warning('Joins un PDF'); return }
    if (form.file.type !== 'application/pdf') {
      toast.error('Le fichier doit être un PDF'); return
    }

    setSending(true)
    const fd = new FormData()
    fd.append('user_id', form.user_id)
    fd.append('title', form.title)
    fd.append('description', form.description)
    fd.append('file', form.file)

    try {
      await api.post('/api/admin/recommendations', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      toast.success('Recommandation envoyée ✓')
      setForm({ user_id: '', title: '', description: '', file: null })
      if (fileRef.current) fileRef.current.value = ''
      load()
    } catch (err) {
      toast.error(err.response?.data?.detail || "Erreur d'envoi")
    } finally {
      setSending(false)
    }
  }

  async function deleteReco(id) {
    if (!confirm(`Supprimer définitivement cette recommandation ?`)) return
    try {
      await api.delete(`/api/admin/recommendations/${id}`)
      toast.success('Recommandation supprimée')
      load()
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Erreur')
    }
  }

  async function previewPdf(id) {
    try {
      const res = await api.get(`/api/admin/recommendations/${id}/pdf`,
                                { responseType: 'blob' })
      const url = URL.createObjectURL(res.data)
      window.open(url, '_blank')
      setTimeout(() => URL.revokeObjectURL(url), 30000)
    } catch {
      toast.error('Erreur ouverture PDF')
    }
  }

  return (
    <div className="fade-in max-w-6xl">
      <PageHeader
        title="Recommandations PDF"
        subtitle="Envoyer un bilan d'analyse sol + recommandations à un farmer"
      />

      {/* Formulaire d'envoi */}
      <div className="card-padded mb-6">
        <h3 className="font-display text-base mb-4 flex items-center gap-2">
          <Send className="w-4 h-4 text-olive-700" />
          Nouvelle recommandation
        </h3>

        <form onSubmit={send} className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="label">Farmer destinataire *</label>
              <select className="input" value={form.user_id} required
                onChange={(e) => setForm({ ...form, user_id: e.target.value })}>
                <option value="">— Sélectionner un farmer —</option>
                {farmers.map(f => (
                  <option key={f.id} value={f.id}>
                    {f.full_name} ({f.email})
                  </option>
                ))}
              </select>
              {farmers.length === 0 && (
                <p className="text-xs text-ink-500 mt-1">Aucun farmer actif</p>
              )}
            </div>

            <div>
              <label className="label">Titre *</label>
              <input type="text" className="input" required maxLength={200}
                placeholder="Ex: Bilan analyse sol — Parcelle nord"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
          </div>

          <div>
            <label className="label">Description (optionnel)</label>
            <textarea className="input" rows={3} maxLength={4000}
              placeholder="Résumé du bilan, points clés à signaler au farmer, etc."
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>

          <div>
            <label className="label">Fichier PDF * (max 10 MB)</label>
            <input ref={fileRef} type="file" accept="application/pdf"
              className="block w-full text-sm file:mr-3 file:py-1.5 file:px-3
                         file:rounded-md file:border-0 file:bg-olive-100
                         file:text-olive-900 file:cursor-pointer hover:file:bg-olive-200"
              onChange={(e) => setForm({ ...form, file: e.target.files?.[0] || null })} />
            {form.file && (
              <p className="text-xs text-ink-500 mt-1">
                <FileText className="w-3 h-3 inline mr-1" />
                {form.file.name} ({(form.file.size / 1024).toFixed(0)} KB)
              </p>
            )}
          </div>

          <button type="submit" disabled={sending} className="btn-primary">
            {sending
              ? <><Loader2 className="w-4 h-4 animate-spin" /> Envoi…</>
              : <><Send className="w-4 h-4" /> Envoyer la recommandation</>}
          </button>
        </form>
      </div>

      {/* Historique des envois */}
      <h3 className="font-display text-base mb-3 flex items-center gap-2">
        <FileText className="w-4 h-4 text-olive-700" />
        Recommandations envoyées ({recos.length})
      </h3>

      {loading ? (
        <div className="text-center py-12">
          <Loader2 className="w-6 h-6 animate-spin mx-auto" />
        </div>
      ) : recos.length === 0 ? (
        <div className="card-padded text-center py-12">
          <MessageSquare className="w-10 h-10 mx-auto text-ink-300 mb-3" />
          <p className="text-sm text-ink-600">Aucune recommandation envoyée pour le moment.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {recos.map(r => (
            <div key={r.id} className="card-padded flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-[200px]">
                <div className="font-medium text-sm">{r.title}</div>
                <div className="text-xs text-ink-500 flex items-center gap-2 mt-1 flex-wrap">
                  <span className="flex items-center gap-1">
                    <User className="w-3 h-3" />
                    {r.user?.full_name || '—'}
                  </span>
                  <span>·</span>
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    {new Date(r.created_at).toLocaleString('fr-FR')}
                  </span>
                  <span>·</span>
                  <span>{r.size_kb} KB</span>
                  <span>·</span>
                  <span className="font-mono">{r.filename}</span>
                </div>
                {r.description && (
                  <div className="text-xs text-ink-600 mt-1 italic">"{r.description}"</div>
                )}
              </div>
              <div className="flex gap-1">
                <button onClick={() => previewPdf(r.id)}
                  className="btn-ghost text-xs" title="Prévisualiser">
                  <Eye className="w-4 h-4" />
                </button>
                <button onClick={() => deleteReco(r.id)}
                  className="btn-ghost text-xs text-terra-700 hover:bg-terra-50"
                  title="Supprimer">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
