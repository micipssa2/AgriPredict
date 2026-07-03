/**
import { useTranslation } from 'react-i18next'
 * Tableau ANOVA stylé. Reçoit l'objet rp.anova du backend :
 *   { sources, ss, df, ms, f, p }
 */
export default function AnovaTable({ anova }) {
  const { t } = useTranslation()
  if (!anova) return null
  const fmt = (x, d = 3) =>
    x === null || x === undefined ? '—' : Number(x).toFixed(d)
  const fmtP = (p) =>
    p === null || p === undefined ? '—' : p < 0.0001 ? '< 0.0001' : Number(p).toFixed(4)

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-ink-200 text-left">
            <th className="py-2 pr-4 font-semibold">{t('researcher.anova.source')}</th>
            <th className="py-2 pr-4 font-semibold text-right">SS</th>
            <th className="py-2 pr-4 font-semibold text-right">df</th>
            <th className="py-2 pr-4 font-semibold text-right">MS</th>
            <th className="py-2 pr-4 font-semibold text-right">F</th>
            <th className="py-2 font-semibold text-right">p-value</th>
          </tr>
        </thead>
        <tbody>
          {anova.sources.map((s, i) => (
            <tr key={s} className="border-b border-ink-100">
              <td className="py-2 pr-4 font-medium">{s}</td>
              <td className="py-2 pr-4 text-right tabular-nums">{fmt(anova.ss[i])}</td>
              <td className="py-2 pr-4 text-right tabular-nums">{anova.df[i]}</td>
              <td className="py-2 pr-4 text-right tabular-nums">{fmt(anova.ms[i])}</td>
              <td className="py-2 pr-4 text-right tabular-nums">{fmt(anova.f[i])}</td>
              <td className="py-2 text-right tabular-nums">{fmtP(anova.p[i])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
