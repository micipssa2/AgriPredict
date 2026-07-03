import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import api from '../../api/client'
import { useToast } from '../../store/toast'
import PageHeader from '../../components/common/PageHeader'
import {
  Loader2, ArrowLeft, CheckCircle, XCircle, AlertCircle,
  Download, FileText, User, Phone, Mail, MapPin, Sprout,
  ImageOff, X,
} from 'lucide-react'

export default function AdminPaymentDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const [inv, setInv] = useState(null)
  const [loading, setLoading] = useState(true)
  const [receiptUrl, setReceiptUrl] = useState(null)
  const [receiptType, setReceiptType] = useState(null)
  const [actionModal, setActionModal] = useState(null)  // 'approve' | 'reject' | null
  const [working, setWorking] = useState(false)
  const [note, setNote] = useState('')

  function load() {
    setLoading(true)
    api.get(`/api/admin/payments/${id}`)
      .then(({ data }) => setInv(data))
      .catch(e => toast.error(e.response?.data?.detail || 'Facture introuvable'))
      .finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [id])

  // Charger le reçu (image ou PDF) sous forme de blob URL pour pouvoir l'afficher
  useEffect(() => {
    if (!inv?.receipt_uploaded) { setReceiptUrl(null); return }
    let revoke = null
    api.get(`/api/admin/payments/${id}/receipt`, { responseType: 'blob' })
      .then(res => {
        const url = URL.createObjectURL(res.data)
        setReceiptUrl(url)
        setReceiptType(res.data.type || 'application/octet-stream')
        revoke = url
      })
      .catch(() => setReceiptUrl(null))
    return () => { if (revoke) URL.revokeObjectURL(revoke) }
  }, [inv?.receipt_uploaded, id])

  async function downloadPdf() {
    try {
      const res = await api.get(`/api/admin/payments/${id}/pdf`, { responseType: 'blob' })
      const url = URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = url; a.download = `${inv.reference}.pdf`; a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch { toast.error('Erreur téléchargement PDF') }
  }

  async function confirmAction() {
    if (actionModal === 'reject' && !note.trim()) {
      toast.warning('Le motif est obligatoire pour rejeter')
      return
    }
    setWorking(true)
    try {
      const endpoint = `/api/admin/payments/${id}/${actionModal}`
      const { data } = await api.post(endpoint, { note: note || null })
      if (actionModal === 'approve') {
        const added = []
        if (data.standard_added)    added.push(`${data.standard_added} diagnostics Standard`)
        if (data.improved_added)    added.push(`${data.improved_added} diagnostics Amélioré`)
        if (data.predictions_added) added.push(`${data.predictions_added} prédictions`)
        if (data.appointment_id && added.length === 0) {
          added.push('rendez-vous créé')
        }
        toast.success(`Facture approuvée — ${added.join(' + ') || 'OK'}`)
      } else {
        toast.success('Facture rejetée')
      }
      setActionModal(null)
      setNote('')
      load()
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Erreur')
    } finally { setWorking(false) }
  }

  if (loading) {
    return <div className="text-center py-20"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>
  }
  if (!inv) return null

  const isPending = inv.status === 'pending'
  const isImg = receiptType && receiptType.startsWith('image/')
  const isPdf = receiptType === 'application/pdf'

  return (
    <div className="fade-in max-w-6xl">
      <button onClick={() => nav(-1)} className="btn-ghost mb-3 text-xs">
        <ArrowLeft className="w-4 h-4" /> Retour
      </button>

      <PageHeader title={`Facture ${inv.reference}`} subtitle={inv.plan_name} />

      <div className="grid lg:grid-cols-2 gap-5">

        {/* ════ COLONNE GAUCHE — INFOS FACTURE ════ */}
        <div className="space-y-4">
          {/* Statut */}
          <StatusBanner inv={inv} />

          {/* Client */}
          {inv.user && (
            <div className="card-padded">
              <h3 className="font-display text-base mb-3 flex items-center gap-2">
                <User className="w-4 h-4" /> Client
              </h3>
              <dl className="space-y-2 text-sm">
                <div>
                  <dt className="text-xs text-ink-500">Nom</dt>
                  <dd className="font-medium">{inv.user.full_name}</dd>
                </div>
                <div className="flex items-start gap-2">
                  <Mail className="w-4 h-4 text-ink-400 mt-0.5 shrink-0" />
                  <a href={`mailto:${inv.user.email}`} className="text-olive-700 hover:underline">
                    {inv.user.email}
                  </a>
                </div>
                {inv.user.phone && (
                  <div className="flex items-start gap-2">
                    <Phone className="w-4 h-4 text-ink-400 mt-0.5 shrink-0" />
                    <span className="font-mono">{inv.user.phone}</span>
                  </div>
                )}
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-cream-200">
                  <Mini label="Standard"   value={inv.user.standard_remaining} />
                  <Mini label="Amélioré"   value={inv.user.improved_remaining} />
                  <Mini label="Prédiction" value={inv.user.prediction_credits} />
                </div>
              </dl>
            </div>
          )}

          {/* Montant + détail */}
          <div className="card-padded">
            <div className="flex items-center justify-between mb-3">
              <div>
                <div className="text-xs text-ink-500 uppercase tracking-wider">Montant</div>
                <div className="font-display text-3xl text-terra-700">
                  {Number(inv.amount).toLocaleString('fr-FR')} DA
                </div>
              </div>
              <div className="text-right text-xs text-ink-500">
                <div>Émise le {new Date(inv.created_at).toLocaleDateString('fr-FR')}</div>
                {inv.approved_at && (
                  <div>Validée le {new Date(inv.approved_at).toLocaleDateString('fr-FR')}</div>
                )}
              </div>
            </div>

            {inv.breakdown?.length > 0 && (
              <table className="w-full text-sm border-t border-cream-300 pt-3 mt-3">
                <tbody>
                  {inv.breakdown.map((b, i) => (
                    <tr key={i} className="border-b border-cream-200 last:border-0">
                      <td className="py-2 text-xs">{b.label}</td>
                      <td className="py-2 text-right font-mono text-xs">
                        {Number(b.amount).toLocaleString('fr-FR')} DA
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <button onClick={downloadPdf} className="btn-outline w-full mt-3 text-xs">
              <Download className="w-4 h-4" /> Télécharger la facture PDF
            </button>
          </div>

          {/* Métadonnées (RDV, adresse, etc.) */}
          {inv.metadata && Object.keys(inv.metadata).length > 0 && (
            <div className="card-padded">
              <h3 className="font-display text-base mb-3 flex items-center gap-2">
                <MapPin className="w-4 h-4" /> Détails de la demande
              </h3>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                {inv.metadata.wilaya  && <Item label="Wilaya"  value={inv.metadata.wilaya} />}
                {inv.metadata.commune && <Item label="Commune" value={inv.metadata.commune} />}
                {inv.metadata.address && <Item label="Adresse" value={inv.metadata.address} full />}
                {inv.metadata.surface && <Item label="Surface" value={`${inv.metadata.surface} ha`} />}
                {inv.metadata.crop_type && <Item label="Culture" value={inv.metadata.crop_type} />}
                {inv.metadata.latitude != null && inv.metadata.longitude != null && (
                  <Item label="Coordonnées GPS"
                    value={`${inv.metadata.latitude}, ${inv.metadata.longitude}`} mono />
                )}
                {inv.metadata.maps_url && (
                  <div className="col-span-2">
                    <dt className="text-xs text-ink-500">Itinéraire</dt>
                    <dd>
                      <a href={inv.metadata.maps_url} target="_blank" rel="noreferrer"
                        className="inline-flex items-center gap-1 text-olive-700 hover:underline text-sm">
                        <MapPin className="w-3.5 h-3.5" /> Ouvrir Google Maps
                      </a>
                    </dd>
                  </div>
                )}
                {inv.metadata.distance_km != null && <Item label="Distance" value={`${inv.metadata.distance_km} km`} />}
                {inv.metadata.phone && <Item label="Téléphone" value={inv.metadata.phone} mono />}
                {inv.metadata.issue_description && (
                  <Item label="Problème" value={inv.metadata.issue_description} full />
                )}
              </dl>
            </div>
          )}

          {/* Note admin (si déjà traité) */}
          {inv.admin_note && (
            <div className="card-padded bg-cream-100">
              <div className="text-xs text-ink-500 uppercase tracking-wider mb-1">Note de l'admin</div>
              <p className="text-sm">{inv.admin_note}</p>
            </div>
          )}
        </div>

        {/* ════ COLONNE DROITE — REÇU + ACTIONS ════ */}
        <div className="space-y-4">
          <div className="card-padded">
            <h3 className="font-display text-base mb-3 flex items-center gap-2">
              <FileText className="w-4 h-4" /> Reçu de paiement
            </h3>

            {!inv.receipt_uploaded && (
              <div className="bg-cream-100 rounded-md p-6 text-center">
                <ImageOff className="w-8 h-8 mx-auto text-ink-300 mb-2" />
                <p className="text-sm text-ink-500">Aucun reçu uploadé pour l'instant.</p>
                <p className="text-xs text-ink-400 mt-1">
                  Le client peut l'envoyer par WhatsApp ou via la plateforme.
                </p>
              </div>
            )}

            {inv.receipt_uploaded && !receiptUrl && (
              <div className="p-6 text-center"><Loader2 className="w-5 h-5 animate-spin mx-auto" /></div>
            )}

            {receiptUrl && isImg && (
              <a href={receiptUrl} target="_blank" rel="noreferrer" className="block">
                <img src={receiptUrl} alt="Reçu de paiement"
                  className="max-w-full rounded-md border border-cream-300" />
                <div className="text-xs text-ink-500 mt-2 text-center">Cliquer pour agrandir</div>
              </a>
            )}

            {receiptUrl && isPdf && (
              <iframe src={receiptUrl} className="w-full h-96 border border-cream-300 rounded-md" />
            )}

            {receiptUrl && !isImg && !isPdf && (
              <a href={receiptUrl} target="_blank" rel="noreferrer" className="btn-outline w-full">
                <Download className="w-4 h-4" /> Ouvrir le reçu
              </a>
            )}
          </div>

          {/* Actions */}
          {isPending && (
            <div className="card-padded">
              <h3 className="font-display text-base mb-3">Validation</h3>
              <div className="grid grid-cols-2 gap-3">
                <button onClick={() => { setNote(''); setActionModal('approve') }}
                  className="btn-primary">
                  <CheckCircle className="w-4 h-4" /> Approuver
                </button>
                <button onClick={() => { setNote(''); setActionModal('reject') }}
                  className="btn-outline text-red-700 border-red-300 hover:bg-red-50">
                  <XCircle className="w-4 h-4" /> Rejeter
                </button>
              </div>
              <p className="text-xs text-ink-500 mt-3">
                Approuver activera les crédits sur le compte du client immédiatement.
                {inv.plan_code === 'improved' || inv.plan_code === 'complete'
                  ? ' Un rendez-vous sera également créé.' : ''}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* MODAL APPROBATION/REJET */}
      {actionModal && (
        <ConfirmModal
          type={actionModal}
          inv={inv}
          note={note}
          setNote={setNote}
          working={working}
          onCancel={() => { setActionModal(null); setNote('') }}
          onConfirm={confirmAction}
        />
      )}
    </div>
  )
}


// ════════════════════════════════════════════════════════════════════════════
function StatusBanner({ inv }) {
  if (inv.status === 'pending') {
    return (
      <div className="card-padded bg-terra-50 border-terra-300 flex items-start gap-3">
        <AlertCircle className="w-6 h-6 text-terra-700 mt-0.5 shrink-0" />
        <div>
          <div className="font-display text-lg">En attente de validation</div>
          <p className="text-sm text-ink-700 mt-1">Vérifier le reçu et approuver ou rejeter.</p>
        </div>
      </div>
    )
  }
  if (inv.status === 'approved') {
    return (
      <div className="card-padded bg-olive-50 border-olive-300 flex items-start gap-3">
        <CheckCircle className="w-6 h-6 text-olive-700 mt-0.5 shrink-0" />
        <div>
          <div className="font-display text-lg">Facture approuvée</div>
          {inv.approved_at && (
            <p className="text-sm text-ink-700 mt-1">
              Le {new Date(inv.approved_at).toLocaleDateString('fr-FR')}
            </p>
          )}
        </div>
      </div>
    )
  }
  return (
    <div className="card-padded bg-red-50 border-red-300 flex items-start gap-3">
      <XCircle className="w-6 h-6 text-red-600 mt-0.5 shrink-0" />
      <div>
        <div className="font-display text-lg">Facture rejetée</div>
      </div>
    </div>
  )
}

function ConfirmModal({ type, inv, note, setNote, working, onCancel, onConfirm }) {
  const isApprove = type === 'approve'
  return (
    <div className="fixed inset-0 bg-ink-950/40 flex items-center justify-center p-4 z-50">
      <div className="card-padded max-w-md w-full">
        <div className="flex justify-between items-center mb-4">
          <h2 className="font-display text-xl">
            {isApprove ? 'Approuver la facture ?' : 'Rejeter la facture ?'}
          </h2>
          <button onClick={onCancel}><X className="w-5 h-5" /></button>
        </div>

        <div className="bg-cream-100 rounded-md p-3 mb-4 text-sm">
          <div><span className="text-ink-500">Référence :</span> <span className="font-mono">{inv.reference}</span></div>
          <div><span className="text-ink-500">Client :</span> {inv.user?.full_name}</div>
          <div><span className="text-ink-500">Montant :</span> <strong>{Number(inv.amount).toLocaleString('fr-FR')} DA</strong></div>
        </div>

        {isApprove && (
          <p className="text-sm text-ink-700 mb-4">
            Cette action est <strong>immédiate et irréversible</strong>. Les crédits seront
            ajoutés au compte du client à l'instant.
          </p>
        )}
        {!isApprove && (
          <p className="text-sm text-ink-700 mb-3">
            Le motif sera visible par le client. Sois précis sur la raison du rejet.
          </p>
        )}

        <label className="text-xs text-ink-500 uppercase tracking-wider mb-1 block">
          {isApprove ? 'Note (optionnelle)' : 'Motif du rejet (obligatoire)'}
        </label>
        <textarea rows={3} className="input w-full mb-4"
          value={note} onChange={e => setNote(e.target.value)}
          placeholder={isApprove
            ? "Ex: Paiement reçu sur BaridiMob le 12/05"
            : "Ex: Le reçu ne correspond pas au montant facturé"} />

        <div className="flex gap-2">
          <button onClick={onConfirm} disabled={working}
            className={`flex-1 ${isApprove ? 'btn-primary' : 'btn-terra'}`}>
            {working
              ? <Loader2 className="w-4 h-4 animate-spin" />
              : isApprove ? 'Approuver' : 'Confirmer le rejet'}
          </button>
          <button onClick={onCancel} className="btn-ghost">Annuler</button>
        </div>
      </div>
    </div>
  )
}

function Item({ label, value, full, mono }) {
  return (
    <div className={full ? 'col-span-2' : ''}>
      <dt className="text-xs text-ink-500">{label}</dt>
      <dd className={mono ? 'font-mono text-sm' : 'text-sm'}>{value}</dd>
    </div>
  )
}

function Mini({ label, value }) {
  return (
    <div>
      <dt className="text-xs text-ink-500">{label}</dt>
      <dd className="font-display text-lg">{value}</dd>
    </div>
  )
}
