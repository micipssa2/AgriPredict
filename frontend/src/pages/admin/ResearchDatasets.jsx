import { useEffect, useMemo, useState } from 'react'
import {
  Database, Download, FileArchive, Search, Loader2,
  User as UserIcon, Users, HardDrive, BarChart3,
} from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import { adminResearchApi, downloadBlob } from '../../api/research'
import { useToast } from '../../store/toast'

/**
 * Admin → Datasets de recherche.
 * Liste tous les CSV uploadés par les chercheurs avec téléchargement
 * CSV brut ou ZIP (CSV + métadonnées).
 */
export default function AdminResearchDatasets() {
  const toast = useToast()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [ownerFilter, setOwnerFilter] = useState('all')   // 'all' | ownerId(str)
  const [downloading, setDownloading] = useState(null)

  useEffect(() => { load() }, [])

  async function load() {
    setLoading(true)
    try {
      const { data } = await adminResearchApi.listAll()
      setItems(data)
    } catch {
      toast.error("Impossible de charger les datasets")
    } finally {
      setLoading(false)
    }
  }

  async function downloadCsv(d) {
    setDownloading(`${d.id}-csv`)
    try {
      const { data } = await adminResearchApi.downloadCsv(d.id)
      const fname = d.original_filename || `dataset_${d.id}.csv`
      downloadBlob(data, fname)
      toast.success("CSV téléchargé")
    } catch (e) {
      toast.error(e.response?.data?.detail || "Téléchargement échoué")
    } finally {
      setDownloading(null)
    }
  }

  async function downloadZip(d) {
    setDownloading(`${d.id}-zip`)
    try {
      const { data } = await adminResearchApi.downloadZip(d.id)
      const safe = (d.name || `dataset_${d.id}`).replace(/[\s/]+/g, '_').slice(0, 60)
      downloadBlob(data, `${safe}_id${d.id}.zip`)
      toast.success("ZIP téléchargé (CSV + métadonnées)")
    } catch (e) {
      toast.error(e.response?.data?.detail || "Téléchargement ZIP échoué")
    } finally {
      setDownloading(null)
    }
  }

  // ─── Stats agrégées ───
  const stats = useMemo(() => {
    const totalSize = items.reduce((s, d) => s + (d.size_bytes || 0), 0)
    const totalRows = items.reduce((s, d) => s + (d.n_rows || 0), 0)
    const owners = new Set(items.map((d) => d.owner_id))
    return {
      nDatasets: items.length,
      nOwners: owners.size,
      totalSize,
      totalRows,
    }
  }, [items])

  // Liste unique des propriétaires pour le filtre
  const owners = useMemo(() => {
    const map = new Map()
    items.forEach((d) => {
      if (!map.has(d.owner_id)) {
        map.set(d.owner_id, {
          id: d.owner_id,
          name: d.owner_name || `Chercheur #${d.owner_id}`,
          email: d.owner_email,
        })
      }
    })
    return Array.from(map.values()).sort((a, b) =>
      (a.name || '').localeCompare(b.name || ''))
  }, [items])

  // Filtrage texte + owner
  const filtered = items.filter((d) => {
    if (ownerFilter !== 'all' && String(d.owner_id) !== ownerFilter) return false
    if (!search) return true
    const q = search.toLowerCase()
    return (
      (d.name || '').toLowerCase().includes(q) ||
      (d.owner_name || '').toLowerCase().includes(q) ||
      (d.owner_email || '').toLowerCase().includes(q) ||
      (d.original_filename || '').toLowerCase().includes(q)
    )
  })

  return (
    <div className="fade-in">
      <PageHeader
        title="Datasets de recherche"
        subtitle="Tous les CSV uploadés par les chercheurs — téléchargement CSV brut ou ZIP (CSV + métadonnées)"
      />

      {/* ─── KPIs ─── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-6">
        <Kpi icon={<Database className="w-4 h-4" />} label="Datasets"
             value={stats.nDatasets} />
        <Kpi icon={<Users className="w-4 h-4" />} label="Chercheurs"
             value={stats.nOwners} />
        <Kpi icon={<BarChart3 className="w-4 h-4" />} label="Observations"
             value={stats.totalRows.toLocaleString()} />
        <Kpi icon={<HardDrive className="w-4 h-4" />} label="Taille totale"
             value={humanSize(stats.totalSize)} />
      </div>

      <div className="card-padded mt-6">
        {/* Filtres */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 mb-4">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher par nom, propriétaire ou fichier…"
              className="input w-full pl-9"
            />
          </div>
          <select
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
            className="input sm:w-64"
          >
            <option value="all">Tous les chercheurs ({owners.length})</option>
            {owners.map((o) => (
              <option key={o.id} value={String(o.id)}>
                {o.name}{o.email ? ` — ${o.email}` : ''}
              </option>
            ))}
          </select>
          <span className="text-sm text-ink-500 sm:ml-2 whitespace-nowrap">
            {filtered.length}/{items.length} dataset{items.length > 1 ? 's' : ''}
          </span>
        </div>

        {loading ? (
          <div className="text-center py-8">
            <Loader2 className="w-6 h-6 animate-spin mx-auto text-ink-400" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12">
            <Database className="w-10 h-10 mx-auto text-ink-300 mb-2" />
            <p className="text-sm text-ink-500">
              {items.length === 0
                ? "Aucun dataset uploadé pour l'instant."
                : "Aucun résultat pour ces filtres."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs uppercase tracking-wider text-ink-500 border-b border-ink-200">
                <tr>
                  <th className="text-left py-2 pr-3">Nom</th>
                  <th className="text-left py-2 pr-3">Propriétaire</th>
                  <th className="text-left py-2 pr-3">Dimensions</th>
                  <th className="text-left py-2 pr-3">Taille</th>
                  <th className="text-left py-2 pr-3">Analyses</th>
                  <th className="text-left py-2 pr-3">Date</th>
                  <th className="text-right py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {filtered.map((d) => (
                  <tr key={d.id} className="hover:bg-olive-50/50">
                    <td className="py-2 pr-3">
                      <div className="font-medium text-ink-900">{d.name}</div>
                      {d.original_filename && (
                        <div className="text-xs text-ink-500 italic">
                          {d.original_filename}
                        </div>
                      )}
                      {!d.is_active && (
                        <div className="text-xs text-red-600 mt-0.5">archivé</div>
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      <div className="flex items-center gap-1 text-ink-700">
                        <UserIcon className="w-3.5 h-3.5 text-ink-400" />
                        {d.owner_name || `#${d.owner_id}`}
                      </div>
                      <div className="text-xs text-ink-500">{d.owner_email}</div>
                    </td>
                    <td className="py-2 pr-3 text-ink-700">
                      {d.n_rows?.toLocaleString() || '—'} lignes
                      <div className="text-xs text-ink-500">
                        {d.n_genotypes || 0}G × {d.n_environments || 0}E
                        {d.n_years > 0 && ` × ${d.n_years}an`}
                      </div>
                    </td>
                    <td className="py-2 pr-3 text-ink-700">
                      {humanSize(d.size_bytes)}
                      {!d.has_blob && (
                        <div className="text-xs text-amber-700">disque uniquement</div>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-ink-700">{d.n_analyses}</td>
                    <td className="py-2 pr-3 text-ink-500 text-xs">
                      {new Date(d.created_at).toLocaleDateString()}
                    </td>
                    <td className="py-2 text-right">
                      <div className="flex justify-end gap-1">
                        <button
                          onClick={() => downloadCsv(d)}
                          disabled={downloading === `${d.id}-csv`}
                          className="btn-secondary text-xs flex items-center gap-1"
                          title="Télécharger le CSV brut"
                        >
                          {downloading === `${d.id}-csv`
                            ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            : <Download className="w-3.5 h-3.5" />}
                          CSV
                        </button>
                        <button
                          onClick={() => downloadZip(d)}
                          disabled={downloading === `${d.id}-zip`}
                          className="btn-secondary text-xs flex items-center gap-1"
                          title="ZIP avec CSV + métadonnées JSON"
                        >
                          {downloading === `${d.id}-zip`
                            ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            : <FileArchive className="w-3.5 h-3.5" />}
                          ZIP
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Petit composant KPI ───
function Kpi({ icon, label, value }) {
  return (
    <div className="card-padded">
      <div className="flex items-center gap-2 text-ink-500 text-xs uppercase tracking-wider">
        {icon}
        {label}
      </div>
      <div className="font-display text-2xl text-ink-900 mt-1">{value}</div>
    </div>
  )
}

function humanSize(b) {
  if (!b) return '—'
  if (b < 1024) return `${b} B`
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`
}
