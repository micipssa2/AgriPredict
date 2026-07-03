import { useEffect, useState } from 'react'
import { GitCompareArrows, Loader2 } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import PlotlyChart from '../../components/research/PlotlyChart'
import { researchApi } from '../../api/research'
import { useToast } from '../../store/toast'
import { useTranslation } from 'react-i18next'

export default function Comparison() {
  const { t } = useTranslation()
  const toast = useToast()
  const [analyses, setAnalyses] = useState([])
  const [analysisId, setAnalysisId] = useState('')
  const [analysis, setAnalysis] = useState(null)
  const [target, setTarget] = useState('genotypes')   // 'genotypes' | 'environments'
  const [selected, setSelected] = useState([])
  const [result, setResult] = useState(null)
  const [running, setRunning] = useState(false)

  useEffect(() => {
    researchApi.listAnalyses({}).then(({ data }) => setAnalyses(data))
  }, [])

  useEffect(() => {
    if (!analysisId) return
    researchApi.getAnalysis(analysisId).then(({ data }) => {
      setAnalysis(data)
      setSelected([]); setResult(null)
    })
  }, [analysisId])

  // Liste des codes disponibles pour la sélection
  const codes = (() => {
    if (!analysis) return []
    const rp = analysis.result_payload || {}
    if (target === 'genotypes') {
      const list = rp.scores?.genotypes || rp.scores || []
      return list.map(s => s.code)
    }
    return (rp.scores?.environments || []).map(s => s.code)
  })()

  function toggle(c) {
    setSelected(selected.includes(c)
      ? selected.filter(x => x !== c)
      : selected.length >= 10 ? selected : [...selected, c])
  }

  async function handleRun() {
    if (selected.length < 2) return toast.error(t('researcher.compare.need_2'))
    setRunning(true)
    try {
      const fn = target === 'genotypes' ? researchApi.compareGenotypes : researchApi.compareEnvironments
      const { data } = await fn({ analysis_id: parseInt(analysisId), ids: selected })
      setResult(data)
    } catch (e) {
      toast.error(e.response?.data?.detail || t('common.error'))
    } finally { setRunning(false) }
  }

  return (
    <div className="fade-in">
      <PageHeader
        title={t('researcher.compare.title')}
        subtitle={t('researcher.compare.subtitle')}
      />

      <div className="card-padded mt-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium mb-1">{t('researcher.compare.source')}</label>
            <select value={analysisId} onChange={(e) => setAnalysisId(e.target.value)} className="input w-full">
              <option value="">{t('researcher.compare.select_ph')}</option>
              {analyses.map(a => (
                <option key={a.id} value={a.id}>
                  #{a.id} · {a.method} · {a.trait}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">{t('researcher.compare.elem_type')}</label>
            <select value={target} onChange={(e) => { setTarget(e.target.value); setSelected([]) }} className="input w-full">
              <option value="genotypes">{t('researcher.compare.genotypes')}</option>
              <option value="environments">{t('researcher.compare.environments')}</option>
            </select>
          </div>
        </div>

        {analysisId && (
          <div>
            <label className="block text-sm font-medium mb-2">
              {t('researcher.compare.select_2_10', { n: selected.length })}
            </label>
            <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto">
              {codes.map(c => {
                const sel = selected.includes(c)
                return (
                  <button key={c} onClick={() => toggle(c)}
                          className={`px-3 py-1 rounded-full text-sm border transition ${
                            sel ? 'bg-green-600 text-white border-green-700' : 'bg-white border-ink-300 hover:border-ink-500'
                          }`}>
                    {c}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button onClick={handleRun} disabled={running || selected.length < 2}
                  className="btn-primary flex items-center gap-2 disabled:opacity-50">
            {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitCompareArrows className="w-4 h-4" />}
            {t('researcher.compare.compare')}
          </button>
        </div>
      </div>

      {result && (
        <>
          <div className="card-padded mt-6">
            <h2 className="font-display text-lg mb-3">{t('researcher.compare.radar')}</h2>
            <PlotlyChart figure={result.radar} height={500} />
          </div>

          <div className="card-padded mt-6 overflow-x-auto">
            <h2 className="font-display text-lg mb-3">{t('researcher.compare.summary')}</h2>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-ink-200 text-left">
                  {Object.keys(result.table[0]).map(k => (
                    <th key={k} className="py-2 pr-4 font-semibold">{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.table.map((r, i) => (
                  <tr key={i} className="border-b border-ink-100">
                    {Object.entries(r).map(([k, v]) => (
                      <td key={k} className="py-2 pr-4 tabular-nums">
                        {typeof v === 'number' ? v.toFixed(3) : v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
