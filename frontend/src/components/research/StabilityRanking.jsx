/**
import { useTranslation } from 'react-i18next'
 * Classement de stabilité (AMMI).
 * rows = result_payload.stability_ranking
 */
export default function StabilityRanking({ rows }) {
  const { t } = useTranslation()
  if (!rows || rows.length === 0) return null

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-ink-200 text-left">
            <th className="py-2 pr-4 font-semibold">{t('researcher.stability.rank')}</th>
            <th className="py-2 pr-4 font-semibold">{t('researcher.stability.genotype')}</th>
            <th className="py-2 pr-4 font-semibold text-right">{t('researcher.stability.mean_yield')}</th>
            <th className="py-2 pr-4 font-semibold text-right">IPC1</th>
            <th className="py-2 pr-4 font-semibold text-right">IPC2</th>
            <th className="py-2 font-semibold text-right">ASV</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            // Mise en valeur des génotypes les plus stables (3 premiers)
            const isStable = r.rang_stabilite <= 3
            return (
              <tr
                key={r.genotype}
                className={`border-b border-ink-100 ${
                  isStable ? 'bg-green-50' : ''
                }`}
              >
                <td className="py-2 pr-4 font-semibold">
                  {r.rang_stabilite}
                  {r.rang_stabilite === 1 && ' 🥇'}
                  {r.rang_stabilite === 2 && ' 🥈'}
                  {r.rang_stabilite === 3 && ' 🥉'}
                </td>
                <td className="py-2 pr-4 font-medium">{r.genotype}</td>
                <td className="py-2 pr-4 text-right tabular-nums">
                  {r.rendement_moyen?.toFixed(3)}
                </td>
                <td className="py-2 pr-4 text-right tabular-nums">
                  {r.ipc1?.toFixed(3)}
                </td>
                <td className="py-2 pr-4 text-right tabular-nums">
                  {r.ipc2 !== null && r.ipc2 !== undefined ? r.ipc2.toFixed(3) : '—'}
                </td>
                <td className="py-2 text-right tabular-nums font-medium">
                  {r.asv?.toFixed(4)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="text-xs text-ink-500 mt-2">
        {t('researcher.stability.note')}
      </p>
    </div>
  )
}
