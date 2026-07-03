import { useState } from 'react'
import { Download, FileText, Loader2 } from 'lucide-react'
import { researchApi, downloadBlob } from '../../api/research'
import { useTranslation } from 'react-i18next'

export default function ExportButtons({ analysisId, method }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(null)  // 'csv' | 'pdf' | null

  async function handle(kind) {
    setBusy(kind)
    try {
      const { data } = kind === 'csv'
        ? await researchApi.exportCsv(analysisId)
        : await researchApi.exportPdf(analysisId)
      const filename = `analysis_${analysisId}_${method}.${kind}`
      downloadBlob(data, filename)
    } catch (e) {
      console.error(e)
      alert(t('researcher.export.error'))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex gap-2">
      <button
        onClick={() => handle('csv')}
        disabled={busy !== null}
        className="btn-ghost text-sm flex items-center gap-2 disabled:opacity-50"
      >
        {busy === 'csv'
          ? <Loader2 className="w-4 h-4 animate-spin" />
          : <Download className="w-4 h-4" />}
        CSV
      </button>
      <button
        onClick={() => handle('pdf')}
        disabled={busy !== null}
        className="btn-ghost text-sm flex items-center gap-2 disabled:opacity-50"
      >
        {busy === 'pdf'
          ? <Loader2 className="w-4 h-4 animate-spin" />
          : <FileText className="w-4 h-4" />}
        PDF
      </button>
    </div>
  )
}
