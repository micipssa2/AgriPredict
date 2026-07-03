import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../api/client'
import { useToast } from '../../store/toast'
import PageHeader from '../../components/common/PageHeader'
import {
  Loader2, Calendar, MapPin, Phone, Mail, User, Sprout,
  Filter, Edit3, X, CheckCircle, XCircle, Truck, FlaskConical,
  FileText, ExternalLink, Trash2, AlertTriangle,
} from 'lucide-react'

const STATUS_OPTIONS = [
  { v: 'scheduled',   label: 'Planifié',       Icon: Calendar,     color: 'bg-cream-200 text-ink-700' },
  { v: 'field_visit', label: 'Visite terrain', Icon: Truck,        color: 'bg-olive-100 text-olive-800' },
  { v: 'analysis',    label: 'Analyse',        Icon: FlaskConical, color: 'bg-terra-100 text-terra-700' },
  { v: 'completed',   label: 'Terminé',        Icon: CheckCircle,  color: 'bg-olive-100 text-olive-800' },
  { v: 'cancelled',   label: 'Annulé',         Icon: XCircle,      color: 'bg-red-100 text-red-700' },
]

export default function AdminAppointments() {
  const nav = useNavigate()
  const toast = useToast()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')
  const [editing, setEditing] = useState(null)
  const [confirmPurge, setConfirmPurge] = useState(false)

  function load() {
    setLoading(true)
    const url = filter === 'all'
      ? '/api/admin/appointments'
      : `/api/admin/appointments?status=${filter}`
    api.get(url)
      .then(({ data }) => setItems(data || []))
      .catch(e => toast.error(e.response?.data?.detail || 'Erreur'))
      .finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [filter])

  async function deleteOne(id) {
    if (!confirm(`Supprimer définitivement le rendez-vous #${id} ?`)) return
    try {
      await api.delete(`/api/admin/appointments/${id}`)
      toast.success('Rendez-vous supprimé')
      load()
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Erreur')
    }
  }

  async function purgeCompleted() {
    setConfirmPurge(false)
    try {
      const { data } = await api.delete('/api/admin/appointments')
      toast.success(`${data.deleted_count} rendez-vous terminé(s)/annulé(s) supprimé(s)`)
      load()
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Erreur')
    }
  }

  const completedCount = items.filter(
    a => a.status === 'completed' || a.status === 'cancelled'
  ).length

  return (
    <div className="fade-in max-w-6xl">
      <PageHeader title="Rendez-vous" subtitle="Suivi des visites terrain et accompagnement"
        actions={completedCount > 0 && (
          <button onClick={() => setConfirmPurge(true)}
            className="btn-ghost text-xs text-terra-700 hover:bg-terra-50">
            <Trash2 className="w-4 h-4" /> Supprimer terminés ({completedCount})
          </button>
        )} />

      {/* FILTRES */}
      <div className="flex flex-wrap items-center gap-2 mb-5">
        <Filter className="w-4 h-4 text-ink-500" />
        <button onClick={() => setFilter('all')}
          className={`px-3 py-1 rounded-md text-xs transition-colors ${
            filter === 'all' ? 'bg-olive-700 text-white'
                             : 'bg-white border border-cream-300 hover:bg-cream-100'
          }`}>Tous</button>
        {STATUS_OPTIONS.map(s => (
          <button key={s.v} onClick={() => setFilter(s.v)}
            className={`px-3 py-1 rounded-md text-xs transition-colors ${
              filter === s.v ? 'bg-olive-700 text-white'
                             : 'bg-white border border-cream-300 hover:bg-cream-100'
            }`}>{s.label}</button>
        ))}
      </div>

      {loading ? (
        <div className="text-center py-12"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>
      ) : items.length === 0 ? (
        <div className="card-padded text-center py-12">
          <Calendar className="w-10 h-10 mx-auto text-ink-300 mb-3" />
          <div className="font-display text-lg mb-2">Aucun rendez-vous</div>
          <p className="text-sm text-ink-500">Aucun résultat pour ce filtre.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map(a => {
            const cfg = STATUS_OPTIONS.find(s => s.v === a.status) || STATUS_OPTIONS[0]
            const Icon = cfg.Icon
            return (
              <div key={a.id} className="card-padded">
                <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                  <div className="flex items-start gap-3">
                    <span className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs ${cfg.color}`}>
                      <Icon className="w-3 h-3" />{cfg.label}
                    </span>
                    {a.plan_code && (
                      <span className="text-xs px-2 py-1 rounded bg-cream-200 text-ink-700 capitalize">
                        Plan {a.plan_code === 'complete' ? 'Complet' : 'Amélioré'}
                      </span>
                    )}
                  </div>
                  <div className="flex gap-1">
                    <button onClick={() => setEditing(a)} className="btn-ghost text-xs">
                      <Edit3 className="w-4 h-4" /> Modifier
                    </button>
                    <button onClick={() => deleteOne(a.id)}
                      className="btn-ghost text-xs text-terra-700 hover:bg-terra-50"
                      title="Supprimer ce rendez-vous">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Client */}
                {a.user && (
                  <div className="grid sm:grid-cols-3 gap-2 mb-3 pb-3 border-b border-cream-200 text-sm">
                    <div className="flex items-center gap-2">
                      <User className="w-4 h-4 text-ink-400" />
                      <span className="font-medium">{a.user.full_name}</span>
                    </div>
                    <a href={`mailto:${a.user.email}`}
                      className="flex items-center gap-2 text-olive-700 hover:underline">
                      <Mail className="w-4 h-4 text-ink-400" />
                      <span className="text-xs">{a.user.email}</span>
                    </a>
                    {a.user.phone && (
                      <div className="flex items-center gap-2">
                        <Phone className="w-4 h-4 text-ink-400" />
                        <span className="font-mono text-xs">{a.user.phone}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Détails */}
                <div className="grid sm:grid-cols-2 gap-3 text-sm">
                  {a.appointment_date && (
                    <div className="flex items-start gap-2">
                      <Calendar className="w-4 h-4 text-ink-400 mt-0.5 shrink-0" />
                      <div>
                        <div className="text-xs text-ink-500">Date prévue</div>
                        <div>{new Date(a.appointment_date).toLocaleString('fr-FR')}</div>
                      </div>
                    </div>
                  )}
                  {(a.wilaya || a.commune || a.address) && (
                    <div className="flex items-start gap-2">
                      <MapPin className="w-4 h-4 text-ink-400 mt-0.5 shrink-0" />
                      <div>
                        <div className="text-xs text-ink-500">Lieu</div>
                        <div className="text-xs">
                          {[a.address, a.commune, a.wilaya].filter(Boolean).join(', ')}
                        </div>
                      </div>
                    </div>
                  )}
                  {a.crop_type && (
                    <div className="flex items-start gap-2">
                      <Sprout className="w-4 h-4 text-ink-400 mt-0.5 shrink-0" />
                      <div>
                        <div className="text-xs text-ink-500">Culture</div>
                        <div className="text-xs">{a.crop_type} {a.surface && `— ${a.surface} ha`}</div>
                      </div>
                    </div>
                  )}
                </div>

                {a.issue_description && (
                  <div className="mt-3 pt-3 border-t border-cream-200">
                    <div className="text-xs text-ink-500 mb-1 flex items-center gap-1">
                      <FileText className="w-3 h-3" /> Problème signalé
                    </div>
                    <p className="text-sm">{a.issue_description}</p>
                  </div>
                )}

                {a.admin_note && (
                  <div className="mt-3 p-3 bg-olive-50 border border-olive-200 rounded-md text-sm">
                    <div className="text-xs text-olive-700 font-medium mb-1">Note interne</div>
                    {a.admin_note}
                  </div>
                )}

                <div className="mt-3 pt-3 border-t border-cream-200 text-xs text-ink-500 flex items-center justify-between">
                  <span>Créé le {new Date(a.created_at).toLocaleDateString('fr-FR')}</span>
                  {a.invoice_id && (
                    <button onClick={() => nav(`/admin/payments/${a.invoice_id}`)}
                      className="text-olive-700 hover:underline flex items-center gap-1">
                      Voir la facture <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* MODAL EDIT */}
      {editing && (
        <EditModal
          appointment={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load() }}
        />
      )}

      {/* MODAL PURGE */}
      {confirmPurge && (
        <div className="fixed inset-0 bg-ink-950/40 flex items-center justify-center p-4 z-50">
          <div className="card-padded max-w-md w-full">
            <div className="flex justify-between items-center mb-4">
              <h2 className="font-display text-xl flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-terra-600" />
                Vider les rendez-vous terminés
              </h2>
              <button onClick={() => setConfirmPurge(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-ink-700 mb-4">
              Cette action va supprimer définitivement <strong>{completedCount}</strong>
              {' '}rendez-vous au statut <strong>Terminé</strong> ou <strong>Annulé</strong>.
              <br /><br />
              L'historique de l'audit reste conservé.
            </p>
            <div className="flex gap-2">
              <button onClick={purgeCompleted} className="btn-terra flex-1">
                <Trash2 className="w-4 h-4" /> Supprimer {completedCount}
              </button>
              <button onClick={() => setConfirmPurge(false)} className="btn-ghost">
                Annuler
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}


function EditModal({ appointment, onClose, onSaved }) {
  const toast = useToast()
  const [status, setStatus] = useState(appointment.status)
  const [date, setDate]     = useState(
    appointment.appointment_date
      ? new Date(appointment.appointment_date).toISOString().slice(0, 16)
      : ''
  )
  const [note, setNote]     = useState(appointment.admin_note || '')
  const [saving, setSaving] = useState(false)

  async function save() {
    setSaving(true)
    try {
      const payload = { status, admin_note: note || null }
      if (date) payload.appointment_date = new Date(date).toISOString()
      await api.patch(`/api/admin/appointments/${appointment.id}`, payload)
      toast.success('Rendez-vous mis à jour')
      onSaved()
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Erreur')
    } finally { setSaving(false) }
  }

  return (
    <div className="fixed inset-0 bg-ink-950/40 flex items-center justify-center p-4 z-50">
      <div className="card-padded max-w-md w-full">
        <div className="flex justify-between items-center mb-4">
          <h2 className="font-display text-xl">Modifier le rendez-vous</h2>
          <button onClick={onClose}><X className="w-5 h-5" /></button>
        </div>

        <div className="text-xs text-ink-500 mb-3">
          Client : <strong className="text-ink-700">{appointment.user?.full_name}</strong>
          {' · '} {appointment.invoice_ref}
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-xs text-ink-500 uppercase tracking-wider mb-1 block">Statut</label>
            <select className="input w-full" value={status} onChange={e => setStatus(e.target.value)}>
              {STATUS_OPTIONS.map(s => (
                <option key={s.v} value={s.v}>{s.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs text-ink-500 uppercase tracking-wider mb-1 block">
              Date prévue
            </label>
            <input type="datetime-local" className="input w-full"
              value={date} onChange={e => setDate(e.target.value)} />
          </div>

          <div>
            <label className="text-xs text-ink-500 uppercase tracking-wider mb-1 block">
              Note interne
            </label>
            <textarea rows={3} className="input w-full"
              value={note} onChange={e => setNote(e.target.value)}
              placeholder="Note visible par le client" />
          </div>
        </div>

        <div className="flex gap-2 mt-5">
          <button onClick={save} disabled={saving} className="btn-primary flex-1">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Enregistrer'}
          </button>
          <button onClick={onClose} className="btn-ghost">Annuler</button>
        </div>
      </div>
    </div>
  )
}
