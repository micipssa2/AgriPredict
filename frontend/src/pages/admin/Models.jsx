import { useEffect, useState } from 'react'
import api from '../../api/client'
import { useToast } from '../../store/toast'
import PageHeader from '../../components/common/PageHeader'
import {
  Loader2, Cpu, RefreshCw, CheckCircle2, XCircle,
  HardDrive, Database, Trash2, Info, AlertTriangle,
} from 'lucide-react'

export default function AdminModels() {
  const toast = useToast()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [reloading, setReloading] = useState(false)

  async function load() {
    setLoading(true)
    try {
      const { data } = await api.get('/api/admin/models')
      setData(data)
    } catch (e) {
      toast.error("Erreur chargement modèles")
      setData(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  async function reloadManifest() {
    setReloading(true)
    try {
      const { data } = await api.post('/api/admin/models/reload')
      toast.success(`Manifest rechargé : ${data.n_especes} espèce(s)`)
      load()
    } catch (e) {
      toast.error('Erreur rechargement manifest')
    } finally {
      setReloading(false)
    }
  }

  async function clearCache() {
    try {
      await api.post('/api/admin/models/cache/clear')
      toast.success('Cache LRU vidé')
      load()
    } catch (e) {
      toast.error('Erreur vidage cache')
    }
  }

  if (loading) {
    return (
      <div className="text-center py-20">
        <Loader2 className="w-6 h-6 animate-spin mx-auto" />
      </div>
    )
  }

  if (!data || !data.manifest_loaded) {
    return (
      <div className="fade-in max-w-5xl">
        <PageHeader title="Modèles ML" subtitle="Manifest absent" />
        <div className="card-padded bg-terra-50 border-terra-200">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-6 h-6 text-terra-700 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-display text-lg text-terra-900">
                manifest.json non chargé
              </h3>
              <p className="text-sm text-ink-700 mt-1">
                Copie les fichiers depuis Kaggle dans le dossier :
              </p>
              <code className="block bg-white px-3 py-2 rounded mt-2 text-xs font-mono break-all">
                {data?.manifest_path || 'backend/app/ml_models/manifest.json'}
              </code>
              <button
                onClick={reloadManifest}
                disabled={reloading}
                className="btn-primary mt-3 flex items-center gap-2"
              >
                {reloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                Réessayer
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const { rows, summary, cache, manifest_version } = data

  // Pivoter en tableau espèce × cible
  const especesSet = new Set(rows.map(r => r.espece))
  const especes = [...especesSet].sort()
  const cibles = ['rendement_q_ha', 'Q_global']

  function getRow(espece, cible) {
    return rows.find(r => r.espece === espece && r.cible === cible) || null
  }

  return (
    <div className="fade-in max-w-6xl">
      <PageHeader
        title="Modèles ML"
        subtitle={`${summary.available}/${summary.total} modèles disponibles · manifest ${manifest_version}`}
        actions={
          <div className="flex gap-2">
            <button
              onClick={clearCache}
              className="btn-secondary flex items-center gap-2 text-xs"
              title="Vider le cache LRU en RAM"
            >
              <Trash2 className="w-3.5 h-3.5" /> Cache
            </button>
            <button
              onClick={reloadManifest}
              disabled={reloading}
              className="btn-primary flex items-center gap-2"
            >
              {reloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              Recharger manifest
            </button>
          </div>
        }
      />

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3 mt-6">
        <StatCard
          icon={<CheckCircle2 />}
          label="Modèles dispo"
          value={summary.available}
          color="olive"
        />
        <StatCard
          icon={<XCircle />}
          label="Manquants"
          value={summary.missing}
          color={summary.missing === 0 ? 'olive' : 'terra'}
        />
        <StatCard
          icon={<HardDrive />}
          label="Cache RAM"
          value={`${cache?.size || 0}/${cache?.max_size || 5}`}
          color="ink"
        />
      </div>

      {/* TABLEAU 10 × 2 */}
      <div className="card mt-6 overflow-hidden">
        <div className="px-4 py-3 border-b border-cream-300 bg-cream-50">
          <h3 className="font-display text-base">Tableau espèce × cible</h3>
          <p className="text-xs text-ink-500">
            Cliquer sur une cellule pour voir les détails ; les modèles déjà
            chargés en RAM sont marqués 🔥.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-cream-50 border-b border-cream-300">
              <tr>
                <th className="text-left px-4 py-2 font-display text-ink-700">Espèce</th>
                {cibles.map(c => (
                  <th key={c} className="text-left px-4 py-2 font-display text-ink-700">
                    {c === 'rendement_q_ha' ? 'Rendement (q/ha)' : 'Qualité (Q_global)'}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {especes.map(espece => (
                <tr key={espece} className="border-b border-cream-200 hover:bg-cream-50/50">
                  <td className="px-4 py-3">
                    <div className="font-medium">{espece}</div>
                  </td>
                  {cibles.map(cible => {
                    const row = getRow(espece, cible)
                    return (
                      <td key={cible} className="px-4 py-3">
                        <ModelCell row={row} />
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Cache actuel */}
      {cache?.keys?.length > 0 && (
        <div className="card mt-6 p-4">
          <h3 className="font-display text-sm mb-2 flex items-center gap-2">
            <Database className="w-4 h-4" /> Modèles actuellement en cache RAM
          </h3>
          <div className="flex flex-wrap gap-2">
            {cache.keys.map(k => (
              <span key={k} className="badge bg-olive-100 text-olive-800 text-xs">
                🔥 {k}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Info */}
      <div className="mt-6 text-xs text-ink-500 flex items-start gap-2">
        <Info className="w-4 h-4 shrink-0 mt-0.5" />
        <div>
          Les modèles sont chargés à la demande (lazy loading) avec un cache LRU de taille 5.
          Pour ajouter ou remplacer un modèle, copie les fichiers .joblib depuis Kaggle dans
          le dossier <code className="bg-cream-100 px-1 rounded">backend/app/ml_models/&lt;Espèce&gt;/</code>
          puis clique sur "Recharger manifest".
        </div>
      </div>
    </div>
  )
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANTS
// ════════════════════════════════════════════════════════════════════════════

function ModelCell({ row }) {
  if (!row || !row.available) {
    return (
      <div className="text-xs text-ink-400 italic flex items-center gap-1">
        <XCircle className="w-3.5 h-3.5" /> indisponible
      </div>
    )
  }

  const r2 = row.r2
  const r2Color = r2 == null ? 'text-ink-500' :
    r2 >= 0.8 ? 'text-green-700' :
    r2 >= 0.6 ? 'text-terra-600' : 'text-red-700'

  const algoColors = {
    'LightGBM': 'bg-green-100 text-green-800',
    'XGBoost':  'bg-blue-100 text-blue-800',
    'CatBoost': 'bg-purple-100 text-purple-800',
  }
  const algoCls = algoColors[row.best_model] || 'bg-cream-200 text-ink-700'

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <span className={`badge text-[10px] ${algoCls}`}>{row.best_model || '?'}</span>
        {row.loaded_in_cache && (
          <span className="badge text-[10px] bg-olive-100 text-olive-800" title="Chargé en RAM">
            🔥 RAM
          </span>
        )}
      </div>
      <div className="grid grid-cols-3 gap-1 text-[11px] font-mono">
        <Metric label="R²" value={r2} fmt="3" color={r2Color} />
        <Metric label="RMSE" value={row.rmse} fmt="2" />
        <Metric label="MAE" value={row.mae} fmt="2" />
      </div>
      <div className="text-[10px] text-ink-400">
        {row.file_size_mb} MB
      </div>
    </div>
  )
}

function Metric({ label, value, fmt = '3', color = '' }) {
  const formatted = value == null ? '—' :
    fmt === '3' ? Number(value).toFixed(3) :
    fmt === '2' ? Number(value).toFixed(2) :
    String(value)
  return (
    <div className="flex flex-col">
      <span className="text-ink-400 text-[9px] uppercase">{label}</span>
      <span className={`font-bold ${color}`}>{formatted}</span>
    </div>
  )
}

function StatCard({ icon, label, value, color }) {
  const colors = {
    olive: 'border-l-4 border-olive-600 text-olive-700',
    terra: 'border-l-4 border-terra-500 text-terra-600',
    ink: 'border-l-4 border-ink-700 text-ink-700',
  }
  return (
    <div className={`card-padded ${colors[color]}`}>
      <div className="flex items-center gap-2 mb-2">
        <div className="w-5 h-5">{icon}</div>
        <span className="text-xs uppercase tracking-wider text-ink-500">{label}</span>
      </div>
      <div className="font-display text-3xl text-ink-900">{value}</div>
    </div>
  )
}
