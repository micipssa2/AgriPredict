import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { ArrowLeft, Layers3, FileText, PieChart, Network } from 'lucide-react'
import PageHeader from '../../../components/common/PageHeader'
import PlotlyChart from '../../../components/research/PlotlyChart'
import AnovaTable from '../../../components/research/AnovaTable'
import StabilityRanking from '../../../components/research/StabilityRanking'
import ExportButtons from '../../../components/research/ExportButtons'
import { researchApi } from '../../../api/research'
import { useToast } from '../../../store/toast'
import { useTranslation } from 'react-i18next'

/**
 * Page de détail dédiée à l'AMMI 3-way.
 * Affiche TOUS les éléments du payload :
 *   - Bandeau résumé (G, E, M, combinaisons)
 *   - Camembert variance par source
 *   - Biplot G × (E×M)
 *   - Biplot G × M
 *   - Heatmap interaction
 *   - Tableau ANOVA 3-way
 *   - Variance IPC
 *   - Tableau G × M
 *   - Tableau E × M
 *   - Classement stabilité
 */
export default function AnalysisAmmi3WayDetail() {
  const { t } = useTranslation()
  const { id } = useParams()
  const toast = useToast()
  const [a, setA] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    researchApi.getAnalysis(id)
      .then(({ data }) => {
        if (data.method !== 'AMMI3W') {
          toast.error(t('researcher.ammi3wd.not_3way'))
        }
        setA(data)
      })
      .catch(() => toast.error(t('researcher.adetail.not_found')))
      .finally(() => setLoading(false))
  }, [id])

  if (loading) return <p className="text-sm text-ink-500 p-6">{t('researcher.datasets.loading')}</p>
  if (!a) return null
  const rp = a.result_payload || {}

  return (
    <div className="fade-in">
      <Link to="/researcher/analyses" className="text-sm text-ink-600 hover:underline flex items-center gap-1 mb-3">
        <ArrowLeft className="w-4 h-4" /> {t('researcher.adetail.back')}
      </Link>

      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-6">
        <div className="flex items-center gap-3">
          <Layers3 className="w-7 h-7 text-amber-700" />
          <div>
            <h1 className="font-display text-2xl">AMMI 3-way — {a.trait}</h1>
            <p className="text-sm text-ink-600">
              {t('researcher.ammi3wd.meta', { id: a.id, date: new Date(a.created_at).toLocaleString() })}
            </p>
          </div>
        </div>
        <ExportButtons analysisId={a.id} method={a.method} />
      </div>

      {a.notes && (
        <div className="card-padded mb-6 bg-amber-50 border border-amber-200">
          <h3 className="text-xs font-semibold text-amber-900 uppercase tracking-wider mb-1">{t('researcher.adetail.notes')}</h3>
          <p className="text-sm">{a.notes}</p>
        </div>
      )}

      {/* ─── Résumé ─── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <SummaryCard label={t('researcher.adetail.genotypes')} value={rp.n_genotypes} color="bg-green-50 text-green-800" />
        <SummaryCard label={t('researcher.adetail.environments')} value={rp.n_environments} color="bg-red-50 text-red-800" />
        <SummaryCard label={t('researcher.ammi3wd.managements')} value={rp.n_managements} color="bg-blue-50 text-blue-800" />
        <SummaryCard label={t('researcher.ammi3wd.em_combos')} value={rp.n_em_combinations} color="bg-amber-50 text-amber-800" />
      </div>

      {/* ─── Camembert des sources de variation ─── */}
      {rp.variance_pie && (
        <div className="card-padded mb-6">
          <h2 className="font-display text-lg mb-3 flex items-center gap-2">
            <PieChart className="w-5 h-5" /> {t('researcher.ammi3wd.var_title')}
          </h2>
          <PlotlyChart figure={rp.variance_pie} height={400} />
          {rp.variance_decomposition && (
            <p className="text-xs text-ink-500 mt-3 italic">
              {t('researcher.ammi3wd.var_note')}
            </p>
          )}
        </div>
      )}

      {/* ─── Biplot principal G × (E×M) ─── */}
      {rp.biplot && (
        <div className="card-padded mb-6">
          <h2 className="font-display text-lg mb-3">
            {t('researcher.ammi3wd.biplot_main')}
          </h2>
          <PlotlyChart figure={rp.biplot} height={550} />
          <p className="text-xs text-ink-500 mt-2 italic">
            {t('researcher.ammi3wd.biplot_main_note')}
          </p>
        </div>
      )}

      {/* ─── Biplot G × M ─── */}
      {rp.gm_biplot && (
        <div className="card-padded mb-6">
          <h2 className="font-display text-lg mb-3 flex items-center gap-2">
            <Network className="w-5 h-5" /> {t('researcher.ammi3wd.gm_biplot')}
          </h2>
          <PlotlyChart figure={rp.gm_biplot} height={500} />
          {rp.gm_variance_explained && (
            <p className="text-xs text-ink-500 mt-2">
              {t('researcher.ammi3wd.gm_var_pc1')}{(rp.gm_variance_explained[0] * 100).toFixed(1)}%
              {rp.gm_variance_explained[1] !== undefined &&
                `${t('researcher.ammi3wd.gm_var_pc2')}${(rp.gm_variance_explained[1] * 100).toFixed(1)}%`}
            </p>
          )}
        </div>
      )}

      {/* ─── Heatmap ─── */}
      {rp.heatmap && (
        <div className="card-padded mb-6">
          <h2 className="font-display text-lg mb-3">{t('researcher.ammi3wd.heatmap')}</h2>
          <PlotlyChart figure={rp.heatmap} height={500} />
        </div>
      )}

      {/* ─── ANOVA 3-way ─── */}
      {rp.anova && (
        <div className="card-padded mb-6">
          <h2 className="font-display text-lg mb-3 flex items-center gap-2">
            <FileText className="w-5 h-5" /> {t('researcher.ammi3wd.anova_3way')}
          </h2>
          <AnovaTable anova={rp.anova} />
          <p className="text-xs text-ink-500 mt-2 italic">
            {t('researcher.ammi3wd.anova_note')}
          </p>
        </div>
      )}

      {/* ─── Variance IPC ─── */}
      {rp.ipc && (
        <div className="card-padded mb-6">
          <h2 className="font-display text-lg mb-3">{t('researcher.ammi3wd.variance_svd')}</h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-ink-200 text-left">
                <th className="py-2 pr-4 font-semibold">{t('researcher.adetail.th_component')}</th>
                <th className="py-2 pr-4 font-semibold text-right">{t('researcher.adetail.th_variance')}</th>
                <th className="py-2 font-semibold text-right">{t('researcher.adetail.th_cumulative')}</th>
              </tr>
            </thead>
            <tbody>
              {rp.ipc.components.map((c, i) => (
                <tr key={c} className="border-b border-ink-100">
                  <td className="py-2 pr-4 font-medium">{c}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">
                    {(rp.ipc.variance_explained[i] * 100).toFixed(2)}
                  </td>
                  <td className="py-2 text-right tabular-nums">
                    {(rp.ipc.cumulative[i] * 100).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ─── Classement stabilité ─── */}
      {rp.stability_ranking && rp.stability_ranking.length > 0 && (
        <div className="card-padded mb-6">
          <h2 className="font-display text-lg mb-3">{t('researcher.ammi3wd.stability_3way')}</h2>
          <StabilityRanking rows={rp.stability_ranking} />
        </div>
      )}

      {/* ─── Tableau G × M ─── */}
      {rp.gm_table && rp.gm_table.length > 0 && (
        <div className="card-padded mb-6 overflow-x-auto">
          <h2 className="font-display text-lg mb-3">{t('researcher.ammi3wd.gm_means')}</h2>
          <Matrix2DTable rows={rp.gm_table} firstKey="genotype" />
        </div>
      )}

      {/* ─── Tableau E × M ─── */}
      {rp.em_table && rp.em_table.length > 0 && (
        <div className="card-padded mb-6 overflow-x-auto">
          <h2 className="font-display text-lg mb-3">{t('researcher.ammi3wd.em_means')}</h2>
          <Matrix2DTable rows={rp.em_table} firstKey="environment" />
        </div>
      )}
    </div>
  )
}


function SummaryCard({ label, value, color }) {
  return (
    <div className={`card-padded ${color || ''}`}>
      <p className="text-xs uppercase tracking-wider opacity-70">{label}</p>
      <p className="text-2xl font-bold mt-1">{value ?? '—'}</p>
    </div>
  )
}


function Matrix2DTable({ rows, firstKey }) {
  if (!rows || rows.length === 0) return null
  const otherKeys = Object.keys(rows[0]).filter(k => k !== firstKey)
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-ink-200 text-left">
          <th className="py-2 pr-4 font-semibold capitalize">{firstKey}</th>
          {otherKeys.map(k => (
            <th key={k} className="py-2 pr-4 font-semibold text-right">{k}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="border-b border-ink-100">
            <td className="py-2 pr-4 font-medium">{r[firstKey]}</td>
            {otherKeys.map(k => (
              <td key={k} className="py-2 pr-4 text-right tabular-nums">
                {r[k] === null || r[k] === undefined ? '—' : r[k].toFixed(3)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
