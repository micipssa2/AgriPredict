import { useEffect, useRef } from 'react'

/**
 * Wrapper minimaliste pour Plotly.js — pas de dépendance react-plotly.js.
 * Affiche n'importe quelle figure {data, layout} renvoyée par le backend.
 *
 * Usage :
 *   <PlotlyChart figure={analysis.result_payload.biplot} height={500} />
 */
export default function PlotlyChart({ figure, height = 500, config }) {
  const ref = useRef(null)

  useEffect(() => {
    if (!figure || !ref.current) return
    let cancelled = false

    // Import dynamique pour éviter de charger Plotly tant que pas nécessaire
    import('plotly.js-dist-min').then((Plotly) => {
      if (cancelled || !ref.current) return
      const cfg = {
        responsive: true,
        displaylogo: false,
        toImageButtonOptions: { format: 'png', scale: 2 },
        ...config,
      }
      Plotly.default.newPlot(ref.current, figure.data, figure.layout, cfg)
    })

    return () => {
      cancelled = true
      if (ref.current) {
        import('plotly.js-dist-min').then((Plotly) =>
          Plotly.default.purge(ref.current)
        )
      }
    }
  }, [figure, config])

  if (!figure) {
    return (
      <div className="text-sm text-ink-500 italic p-4 text-center">
        Aucune figure à afficher
      </div>
    )
  }

  return <div ref={ref} style={{ width: '100%', height }} />
}
