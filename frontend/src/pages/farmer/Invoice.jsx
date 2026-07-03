import { useEffect, useState, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import api from '../../api/client'
import { useToast } from '../../store/toast'
import PageHeader from '../../components/common/PageHeader'
import {
  Loader2, Download, Printer, Send, Upload, ArrowLeft,
  CheckCircle, AlertCircle, XCircle, FileText, Phone, MapPin,
} from 'lucide-react'

export default function FarmerInvoice() {
  const { id } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const { t } = useTranslation()
  const [inv, setInv] = useState(null)
  const [me, setMe] = useState(null)
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef(null)

  function load() {
    setLoading(true)
    Promise.all([
      api.get(`/api/payments/invoices/${id}`),
      api.get('/api/payments/me'),
    ])
      .then(([i, m]) => { setInv(i.data); setMe(m.data) })
      .catch(e => toast.error(e.response?.data?.detail || t('detail.not_found_invoice')))
      .finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [id])

  async function downloadPdf() {
    try {
      const res = await api.get(`/api/payments/invoices/${id}/pdf`, { responseType: 'blob' })
      const url = URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = url
      a.download = `${inv.reference}.pdf`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) {
      toast.error(t('detail.dl_error'))
    }
  }

  async function printPdf() {
    try {
      const res = await api.get(`/api/payments/invoices/${id}/pdf`, { responseType: 'blob' })
      const url = URL.createObjectURL(res.data)
      const w = window.open(url, '_blank')
      if (w) { w.onload = () => w.print() }
    } catch (e) { toast.error(t('detail.print_error')) }
  }

  function whatsappLink() {
    if (!me?.company?.whatsapp_link) return '#'
    const msg = encodeURIComponent(
      t('detail.whatsapp_msg', {
        ref: inv.reference,
        amount: Number(inv.amount).toLocaleString('fr-FR'),
        plan: inv.plan_name,
      })
    )
    return `${me.company.whatsapp_link}?text=${msg}`
  }

  async function handleUpload(e) {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      toast.error(t('detail.file_too_big'))
      return
    }
    setUploading(true)
    const fd = new FormData()
    fd.append('file', file)
    try {
      await api.post(`/api/payments/invoices/${id}/receipt`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      toast.success(t('detail.receipt_sent'))
      load()
    } catch (e) {
      toast.error(e.response?.data?.detail || t('detail.upload_error'))
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  if (loading) {
    return <div className="text-center py-20"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>
  }
  if (!inv) return null

  const isPending = inv.status === 'pending'
  const isApproved = inv.status === 'approved'
  const isRejected = inv.status === 'rejected'
  const company = me?.company

  return (
    <div className="fade-in max-w-4xl">
      <button onClick={() => nav(-1)} className="btn-ghost mb-3 text-xs">
        <ArrowLeft className="w-4 h-4" /> {t('common.back')}
      </button>

      <PageHeader
        title={t('detail.invoice_title', { ref: inv.reference })}
        subtitle={inv.plan_name}
      />

      <div className="mb-5">
        {isPending && (
          <div className="card-padded bg-terra-50 border-terra-300 flex items-start gap-3">
            <AlertCircle className="w-6 h-6 text-terra-700 mt-0.5 shrink-0" />
            <div>
              <div className="font-display text-lg">{t('detail.st_pending_title')}</div>
              <p className="text-sm text-ink-700 mt-1">
                {t('detail.st_pending_hint')}
              </p>
            </div>
          </div>
        )}
        {isApproved && (
          <div className="card-padded bg-olive-50 border-olive-300 flex items-start gap-3">
            <CheckCircle className="w-6 h-6 text-olive-700 mt-0.5 shrink-0" />
            <div>
              <div className="font-display text-lg">{t('detail.st_approved_title')}</div>
              <p className="text-sm text-ink-700 mt-1">
                {t('detail.st_approved_hint')}
                {inv.approved_at && t('detail.st_approved_on', { date: new Date(inv.approved_at).toLocaleDateString('fr-FR') })}.
              </p>
            </div>
          </div>
        )}
        {isRejected && (
          <div className="card-padded bg-red-50 border-red-300 flex items-start gap-3">
            <XCircle className="w-6 h-6 text-red-600 mt-0.5 shrink-0" />
            <div>
              <div className="font-display text-lg">{t('detail.st_rejected_title')}</div>
              {inv.admin_note && (
                <p className="text-sm text-ink-700 mt-1">
                  {t('detail.reason', { note: inv.admin_note })}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="card-padded mb-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="text-xs text-ink-500 uppercase tracking-wider">{t('detail.total_to_pay')}</div>
            <div className="font-display text-4xl text-terra-700">
              {Number(inv.amount).toLocaleString('fr-FR')} DA
            </div>
          </div>
          <div className="text-right text-xs text-ink-500">
            <div>{t('detail.issued_on', { date: new Date(inv.created_at).toLocaleDateString('fr-FR') })}</div>
            <div className="font-mono mt-1">{inv.reference}</div>
          </div>
        </div>

        {inv.breakdown?.length > 0 && (
          <div className="border-t border-cream-300 pt-4">
            <div className="text-xs text-ink-500 uppercase tracking-wider mb-2">{t('detail.detail')}</div>
            <table className="w-full text-sm">
              <tbody>
                {inv.breakdown.map((b, i) => (
                  <tr key={i} className="border-b border-cream-200 last:border-0">
                    <td className="py-2">{b.label}</td>
                    <td className="py-2 text-right font-mono">
                      {Number(b.amount).toLocaleString('fr-FR')} DA
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {inv.metadata && Object.keys(inv.metadata).length > 0 && (
          <div className="border-t border-cream-300 pt-4 mt-4">
            <div className="text-xs text-ink-500 uppercase tracking-wider mb-2">{t('detail.request_details')}</div>
            <dl className="grid grid-cols-2 gap-2 text-sm">
              {inv.metadata.wilaya && <Item label={t('detail.wilaya')} value={inv.metadata.wilaya} />}
              {inv.metadata.commune && <Item label={t('detail.commune')} value={inv.metadata.commune} />}
              {inv.metadata.address && <Item label={t('detail.address')} value={inv.metadata.address} full />}
              {inv.metadata.surface && <Item label={t('detail.surface')} value={`${inv.metadata.surface} ha`} />}
              {inv.metadata.crop_type && <Item label={t('detail.culture')} value={inv.metadata.crop_type} />}
              {inv.metadata.latitude != null && inv.metadata.longitude != null && (
                <Item label={t('detail.gps')}
                  value={`${inv.metadata.latitude}, ${inv.metadata.longitude}`} mono />
              )}
              {inv.metadata.maps_url && (
                <div className="col-span-2">
                  <dt className="text-xs text-ink-500">{t('detail.route')}</dt>
                  <dd>
                    <a href={inv.metadata.maps_url} target="_blank" rel="noreferrer"
                      className="inline-flex items-center gap-1 text-olive-700 hover:underline text-sm">
                      <MapPin className="w-3.5 h-3.5" /> {t('detail.view_gmaps')}
                    </a>
                  </dd>
                </div>
              )}
              {inv.metadata.distance_km != null && <Item label={t('detail.distance')} value={`${inv.metadata.distance_km} km`} />}
              {inv.metadata.phone && <Item label={t('detail.phone')} value={inv.metadata.phone} mono />}
              {inv.metadata.issue_description && (
                <Item label={t('detail.problem')} value={inv.metadata.issue_description} full />
              )}
            </dl>
          </div>
        )}
      </div>

      <div className="grid sm:grid-cols-3 gap-3 mb-5">
        <button onClick={downloadPdf} className="btn-outline">
          <Download className="w-4 h-4" /> {t('detail.download_pdf')}
        </button>
        <button onClick={printPdf} className="btn-outline">
          <Printer className="w-4 h-4" /> {t('detail.print')}
        </button>
        {isPending && (
          <a href={whatsappLink()} target="_blank" rel="noreferrer"
            className="btn-primary text-center">
            <Send className="w-4 h-4" /> {t('detail.whatsapp_send')}
          </a>
        )}
      </div>

      {isPending && (
        <div className="card-padded mb-5">
          <h3 className="font-display text-lg mb-2 flex items-center gap-2">
            <Upload className="w-5 h-5 text-olive-700" /> {t('detail.upload_title')}
          </h3>
          <p className="text-sm text-ink-600 mb-3">
            {t('detail.upload_hint')}
            {inv.receipt_uploaded ? t('detail.upload_already') : ''}
          </p>
          <input ref={fileRef} type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={handleUpload}
            className="block w-full text-sm file:mr-3 file:py-2 file:px-4 file:rounded-md
                       file:border-0 file:bg-olive-700 file:text-white
                       file:hover:bg-olive-800 cursor-pointer" />
          {uploading && (
            <div className="mt-2 text-sm text-ink-600 flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> {t('detail.sending')}
            </div>
          )}
        </div>
      )}

      {isPending && company && (
        <div className="card-padded bg-cream-100">
          <h4 className="font-display text-base mb-3 flex items-center gap-2">
            <Phone className="w-4 h-4" /> {t('detail.how_to_pay')}
          </h4>
          <ol className="space-y-2 text-sm text-ink-700">
            <li>
              <strong>1.</strong> {t('detail.pay1')}
              {' '}<span className="font-mono font-semibold">{Number(inv.amount).toLocaleString('fr-FR')} DA</span>
              {' '}{t('detail.pay1b')}
              <div className="ml-5 mt-1 space-y-1 text-xs font-mono">
                <div>CCP : {company.ccp}</div>
                <div>BaridiMob : {company.baridimob}</div>
              </div>
            </li>
            <li><strong>2.</strong> {t('detail.pay2')}</li>
            <li><strong>3.</strong> {t('detail.pay3')}</li>
            <li><strong>4.</strong> {t('detail.pay4')}</li>
          </ol>
        </div>
      )}
    </div>
  )
}

function Item({ label, value, full, mono }) {
  return (
    <div className={full ? 'col-span-2' : ''}>
      <dt className="text-xs text-ink-500">{label}</dt>
      <dd className={mono ? 'font-mono' : ''}>{value}</dd>
    </div>
  )
}
