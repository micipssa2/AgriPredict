import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Loader2, ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import PageHeader from '../../components/common/PageHeader'
import DatasetDropzone from '../../components/research/DatasetDropzone'
import { researchApi } from '../../api/research'
import { useToast } from '../../store/toast'
import { useTranslation } from 'react-i18next'

export default function DatasetUpload() {
  const { t } = useTranslation()
  const nav = useNavigate()
  const toast = useToast()

  const [file, setFile] = useState(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [uploading, setUploading] = useState(false)

  async function handleSubmit() {
    if (!file)        return toast.error(t('researcher.upload.pick_file'))
    if (!name.trim()) return toast.error(t('researcher.upload.name_req'))

    const fd = new FormData()
    fd.append('file', file)
    fd.append('name', name.trim())
    fd.append('description', description.trim())

    setUploading(true)
    try {
      const { data } = await researchApi.uploadDataset(fd)
      toast.success(t('researcher.upload.ok'))
      nav(`/researcher/datasets/${data.id}`)
    } catch (e) {
      toast.error(e.response?.data?.detail || t('researcher.upload.error'))
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="fade-in max-w-3xl">
      <Link to="/researcher/datasets" className="text-sm text-ink-600 hover:underline flex items-center gap-1 mb-3">
        <ArrowLeft className="w-4 h-4" /> {t('researcher.upload.back')}
      </Link>

      <PageHeader
        title={t('researcher.upload.title')}
        subtitle={t('researcher.upload.subtitle')}
      />

      <div className="card-padded mt-6 space-y-5">
        <div>
          <label className="block text-sm font-medium mb-1">{t('researcher.upload.name_label')}</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('researcher.upload.name_ph')}
            className="input w-full"
            maxLength={160}
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">{t('researcher.upload.desc_label')}</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t('researcher.upload.desc_ph')}
            className="input w-full min-h-[80px]"
            maxLength={500}
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">{t('researcher.upload.file_label')}</label>
          <DatasetDropzone onFile={setFile} />
        </div>

        <div className="text-xs text-ink-600 bg-ink-50 rounded p-3">
          <p className="font-medium mb-1">{t('researcher.upload.cols_title')}</p>
          <ul className="list-disc list-inside space-y-0.5">
            <li><strong>{t('researcher.upload.b_genotype')}</strong> : {t('researcher.upload.b_genotype_t')} <code>genotype_code</code>, <code>variete</code>)</li>
            <li><strong>{t('researcher.upload.b_env')}</strong> : {t('researcher.upload.b_env_t')} <code>site_code</code>, <code>location</code>)</li>
            <li><strong>{t('researcher.upload.b_year')}</strong> {t('researcher.upload.b_year_t')} <code>annee</code>, <code>year</code></li>
            <li><strong>{t('researcher.upload.b_rep')}</strong> {t('researcher.upload.b_rep_t')} <code>rep</code>, <code>block</code></li>
            <li><strong>{t('researcher.upload.b_traits')}</strong> : <code>rendement_t_ha</code>, <code>proteine_pct</code>{t('researcher.upload.b_traits_t')}</li>
          </ul>
          <p className="mt-2 italic">
            {t('researcher.upload.cols_note')}
          </p>
        </div>

        <div className="flex justify-end gap-2">
          <Link to="/researcher/datasets" className="btn-ghost">{t('common.cancel')}</Link>
          <button
            onClick={handleSubmit}
            disabled={!file || !name.trim() || uploading}
            className="btn-primary disabled:opacity-50 flex items-center gap-2"
          >
            {uploading && <Loader2 className="w-4 h-4 animate-spin" />}
            {t('researcher.upload.upload_btn')}
          </button>
        </div>
      </div>
    </div>
  )
}
