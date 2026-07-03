import { useState, useRef } from 'react'
import { Upload, FileSpreadsheet, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

/**
 * Drag&drop d'un fichier CSV.
 * Props :
 *   onFile(file) — appelé quand un CSV valide est sélectionné
 */
export default function DatasetDropzone({ onFile }) {
  const { t } = useTranslation()
  const [drag, setDrag] = useState(false)
  const [file, setFile] = useState(null)
  const inputRef = useRef(null)

  function handleFiles(files) {
    if (!files || files.length === 0) return
    const f = files[0]
    if (!f.name.toLowerCase().endsWith('.csv')) {
      alert(t('researcher.dropzone.only_csv'))
      return
    }
    if (f.size > 50 * 1024 * 1024) {
      alert(t('researcher.dropzone.too_big'))
      return
    }
    setFile(f)
    onFile?.(f)
  }

  function reset() {
    setFile(null)
    onFile?.(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  if (file) {
    return (
      <div className="flex items-center justify-between gap-3 p-4 rounded-lg border border-ink-200 bg-ink-50">
        <div className="flex items-center gap-3 min-w-0">
          <FileSpreadsheet className="w-6 h-6 text-green-700 flex-shrink-0" />
          <div className="min-w-0">
            <p className="font-medium truncate">{file.name}</p>
            <p className="text-xs text-ink-500">
              {(file.size / 1024).toFixed(1)} Ko
            </p>
          </div>
        </div>
        <button onClick={reset} className="p-2 hover:bg-ink-200 rounded">
          <X className="w-4 h-4" />
        </button>
      </div>
    )
  }

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        handleFiles(e.dataTransfer.files)
      }}
      onClick={() => inputRef.current?.click()}
      className={`p-8 rounded-lg border-2 border-dashed text-center cursor-pointer transition
                  ${drag
                    ? 'border-green-600 bg-green-50'
                    : 'border-ink-300 hover:border-ink-400 hover:bg-ink-50'}`}
    >
      <Upload className="w-10 h-10 mx-auto mb-3 text-ink-400" />
      <p className="font-medium">{t('researcher.dropzone.drop_here')}</p>
      <p className="text-xs text-ink-500 mt-1">
        {t('researcher.dropzone.format_hint')}
      </p>
      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
    </div>
  )
}
