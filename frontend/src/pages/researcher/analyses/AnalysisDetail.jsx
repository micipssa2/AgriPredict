import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { ArrowLeft, BarChart3, Network, Cpu, FileText } from 'lucide-react'
import PageHeader from '../../../components/common/PageHeader'
import PlotlyChart from '../../../components/research/PlotlyChart'
import AnovaTable from '../../../components/research/AnovaTable'
import StabilityRanking from '../../../components/research/StabilityRanking'
import ExportButtons from '../../../components/research/ExportButtons'
import { researchApi } from '../../../api/research'
import { useToast } from '../../../store/toast'
import { useTranslation } from 'react-i18next'

export default function AnalysisDetail() {
  const { t } = useTranslation()
  const { id } = useParams()
  const toast = useToast()
  const [a, setA] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    researchApi.getAnalysis(id)
      .then(({ data }) => setA(data))
      .catch(() => toast.error(t('researcher.adetail.not_found')))
      .finally(() => setLoading(false))
  }, [id])

  if (loading) return <p className="text-sm text-ink-500 p-6">{t('researcher.datasets.loading')}</p>
  if (!a) return null

  const rp = a.result_payload || {}

  const icons = {
    AMMI: <BarChart3 className="w-6 h-6 text-green-700" />,
    GGE:  <Network   className="w-6 h-6 text-purple-700" />,
    PCA:  <Cpu       className="w-6 h-6 text-blue-700" />,
  }

  return (
    <div className="fade-in">
      <Link to="/researcher/analyses" className="text-sm text-ink-600 hover:underline flex items-center gap-1 mb-3">
        <ArrowLeft className="w-4 h-4" /> {t('researcher.adetail.back')}
      </Link>

      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-6">
        <div className="flex items-center gap-3">
          {icons[a.method]}
          <div>
            <h1 className="font-display text-2xl">{a.method} — {a.trait}</h1>
            <p className="text-sm text-ink-600">
              {t('researcher.adetail.meta', { id: a.id, date: new Date(a.created_at).toLocaleString() })}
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

      {/* ─── Bandeau résumé ─── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        {rp.n_genotypes !== undefined && (
          <SummaryCard label={t('researcher.adetail.genotypes')} value={rp.n_genotypes} />
        )}
        {rp.n_environments !== undefined && (
          <SummaryCard label={t('researcher.adetail.environments')} value={rp.n_environments} />
        )}
        {rp.n_individuals !== undefined && (
          <SummaryCard label={t('researcher.adetail.individuals')} value={rp.n_individuals} />
        )}
        {(rp.ipc?.variance_explained || rp.pc?.variance_explained || rp.variance_explained) && (
          <SummaryCard
            label={t('researcher.adetail.variance_2pc')}
            value={`${(
              ((rp.ipc?.cumulative?.[1] ?? rp.pc?.cumulative?.[1] ?? rp.cumulative?.[1]) || 0) * 100
            ).toFixed(1)}%`}
          />
        )}
      </div>

      {/* ─── Biplot ─── */}
      {rp.biplot && (
        <div className="card-padded mb-6">
          <h2 className="font-display text-lg mb-3">{t('researcher.adetail.biplot')}</h2>
          <PlotlyChart figure={rp.biplot} height={550} />
        </div>
      )}

      {/* ─── Heatmap (AMMI seulement) ─── */}
      {rp.heatmap && (
        <div className="card-padded mb-6">
          <h2 className="font-display text-lg mb-3">{t('researcher.adetail.heatmap')}</h2>
          <PlotlyChart figure={rp.heatmap} height={500} />
        </div>
      )}

      {/* ─── Scree (PCA) ─── */}
      {rp.scree && (
        <div className="card-padded mb-6">
          <h2 className="font-display text-lg mb-3">{t('researcher.adetail.scree')}</h2>
          <PlotlyChart figure={rp.scree} height={350} />
        </div>
      )}

      {/* ─── ANOVA (AMMI) ─── */}
      {rp.anova && (
        <div className="card-padded mb-6">
          <h2 className="font-display text-lg mb-3 flex items-center gap-2">
            <FileText className="w-5 h-5" /> {t('researcher.adetail.anova')}
          </h2>
          <AnovaTable anova={rp.anova} />
        </div>
      )}

      {/* ─── Variance IPC/PC ─── */}
      {(rp.ipc || rp.pc) && (
        <div className="card-padded mb-6">
          <h2 className="font-display text-lg mb-3">{t('researcher.adetail.variance_per_comp')}</h2>
          <VarianceTable block={rp.ipc || rp.pc} />
        </div>
      )}

      {/* ─── Classement stabilité (AMMI) ─── */}
      {rp.stability_ranking && rp.stability_ranking.length > 0 && (
        <div className="card-padded mb-6">
          <h2 className="font-display text-lg mb-3">{t('researcher.adetail.stability_ranking')}</h2>
          <StabilityRanking rows={rp.stability_ranking} />
        </div>
      )}

      {/* ─── Mean vs Stability (GGE) ─── */}
      {rp.mean_vs_stability && rp.mean_vs_stability.length > 0 && (
        <div className="card-padded mb-6">
          <h2 className="font-display text-lg mb-3">{t('researcher.adetail.mean_stab')}</h2>
          <MeanStabTable rows={rp.mean_vs_stability} />
        </div>
      )}

      {/* ─── Loadings PCA ─── */}
      {rp.loadings && rp.loadings.length > 0 && (
        <div className="card-padded mb-6">
          <h2 className="font-display text-lg mb-3">{t('researcher.adetail.loadings')}</h2>
          <LoadingsTable rows={rp.loadings} />
        </div>
      )}
    </div>
  )
}

function SummaryCard({ label, value }) {
  return (
    <div className="card-padded">
      <p className="text-xs uppercase tracking-wider text-ink-500">{label}</p>
      <p className="text-2xl font-bold mt-1">{value}</p>
    </div>
  )
}

function VarianceTable({ block }) {
  const { t } = useTranslation()
  if (!block) return null
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-ink-200 text-left">
          <th className="py-2 pr-4 font-semibold">{t('researcher.adetail.th_component')}</th>
          <th className="py-2 pr-4 font-semibold text-right">{t('researcher.adetail.th_variance')}</th>
          <th className="py-2 font-semibold text-right">{t('researcher.adetail.th_cumulative')}</th>
        </tr>
      </thead>
      <tbody>
        {block.components.map((c, i) => (
          <tr key={c} className="border-b border-ink-100">
            <td className="py-2 pr-4 font-medium">{c}</td>
            <td className="py-2 pr-4 text-right tabular-nums">{(block.variance_explained[i]*100).toFixed(2)}</td>
            <td className="py-2 text-right tabular-nums">{(block.cumulative[i]*100).toFixed(2)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function MeanStabTable({ rows }) {
  const { t } = useTranslation()
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-ink-200 text-left">
          <th className="py-2 pr-4 font-semibold">{t('researcher.adetail.th_genotype')}</th>
          <th className="py-2 pr-4 font-semibold text-right">{t('researcher.adetail.th_mean_yield')}</th>
          <th className="py-2 pr-4 font-semibold text-right">PC1</th>
          <th className="py-2 font-semibold text-right">PC2</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.genotype} className="border-b border-ink-100">
            <td className="py-2 pr-4 font-medium">{r.genotype}</td>
            <td className="py-2 pr-4 text-right tabular-nums">{r.rendement_moyen.toFixed(3)}</td>
            <td className="py-2 pr-4 text-right tabular-nums">{r.pc1.toFixed(3)}</td>
            <td className="py-2 text-right tabular-nums">
              {r.pc2 !== null && r.pc2 !== undefined ? r.pc2.toFixed(3) : '—'}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function LoadingsTable({ rows }) {
  const { t } = useTranslation()
  const keys = Object.keys(rows[0]).filter(k => k.startsWith('pc'))
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-ink-200 text-left">
          <th className="py-2 pr-4 font-semibold">{t('researcher.adetail.th_trait')}</th>
          {keys.map(k => (
            <th key={k} className="py-2 pr-4 font-semibold text-right">{k.toUpperCase()}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.trait} className="border-b border-ink-100">
            <td className="py-2 pr-4 font-medium">{r.trait}</td>
            {keys.map(k => (
              <td key={k} className="py-2 pr-4 text-right tabular-nums">{r[k]?.toFixed(3)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
