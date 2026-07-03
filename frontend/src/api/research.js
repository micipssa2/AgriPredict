import api from './client'

export const researchApi = {
  // ─── Datasets ───
  uploadDataset: (formData) =>
    api.post('/api/research/datasets', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  listDatasets:  ()       => api.get('/api/research/datasets'),
  getDataset:    (id)     => api.get(`/api/research/datasets/${id}`),
  updateSchema:  (id, m)  => api.patch(`/api/research/datasets/${id}/schema`, m),
  deleteDataset: (id)     => api.delete(`/api/research/datasets/${id}`),

  // ─── Analyses ───
  runAmmi: (payload) => api.post('/api/research/analyses/ammi', payload),
  runGge:  (payload) => api.post('/api/research/analyses/gge',  payload),
  runPca:  (payload) => api.post('/api/research/analyses/pca',  payload),

  listAnalyses:   (params) => api.get('/api/research/analyses', { params }),
  getAnalysis:    (id)     => api.get(`/api/research/analyses/${id}`),
  deleteAnalysis: (id)     => api.delete(`/api/research/analyses/${id}`),

  // ─── Comparison ───
  compareGenotypes:    (p) => api.post('/api/research/comparison/genotypes', p),
  compareEnvironments: (p) => api.post('/api/research/comparison/environments', p),

  // ─── Exports ───
  exportCsv: (id) =>
    api.get(`/api/research/analyses/${id}/export.csv`, { responseType: 'blob' }),
  exportPdf: (id) =>
    api.get(`/api/research/analyses/${id}/export.pdf`, { responseType: 'blob' }),

  // ─── Analyses sur la BASE (données AgriPredict intégrées) ───
  baseCategories: () =>
    api.get('/api/research/base/categories'),
  baseEspeces: (categorieId) =>
    api.get('/api/research/base/especes',
            { params: categorieId ? { categorie_id: categorieId } : {} }),
  baseYears: ({ categorieId, especeId } = {}) =>
    api.get('/api/research/base/years', {
      params: {
        ...(categorieId ? { categorie_id: categorieId } : {}),
        ...(especeId    ? { espece_id:    especeId    } : {}),
      },
    }),
  baseManagements: (especeId) =>
    api.get('/api/research/base/managements', { params: { espece_id: especeId } }),

  // 1. Vue d'ensemble (décomposition variance G×E×M)
  baseOverviewRun: ({ categorieId, especeId, anneeDebut, anneeFin, bypassCache }) =>
    api.get('/api/research/base/overview/run', {
      params: {
        ...(categorieId ? { categorie_id: categorieId } : {}),
        ...(especeId    ? { espece_id:    especeId    } : {}),
        ...(anneeDebut  ? { annee_debut:  anneeDebut  } : {}),
        ...(anneeFin    ? { annee_fin:    anneeFin    } : {}),
        ...(bypassCache ? { bypass_cache: true        } : {}),
      },
    }),

  // 2. Stabilité par espèce (AMMI / FW / Wricke)
  baseStabilityRun: ({ especeId, anneeDebut, anneeFin, mode, managementId, bypassCache }) =>
    api.get('/api/research/base/stability/run', {
      params: {
        espece_id: especeId,
        mode: mode || 'ge',
        ...(anneeDebut    ? { annee_debut:    anneeDebut    } : {}),
        ...(anneeFin      ? { annee_fin:      anneeFin      } : {}),
        ...(managementId  ? { management_id:  managementId  } : {}),
        ...(bypassCache   ? { bypass_cache:   true          } : {}),
      },
    }),

  baseClearCache: () =>
    api.delete('/api/research/base/cache'),

  // ─── G×E sur un dataset uploadé ───
  datasetGxe: (id, { trait, qTrait } = {}) =>
    api.get(`/api/research/datasets/${id}/gxe`, {
      params: {
        ...(trait  ? { trait }   : {}),
        ...(qTrait ? { q_trait: qTrait } : {}),
      },
    }),
}

// ─── Admin : datasets recherche (visibles uniquement par admin) ───
export const adminResearchApi = {
  listAll: (params) => api.get('/api/admin/research-datasets', { params }),
  downloadCsv: (id) =>
    api.get(`/api/admin/research-datasets/${id}/download`,
            { responseType: 'blob' }),
  downloadZip: (id) =>
    api.get(`/api/admin/research-datasets/${id}/download-zip`,
            { responseType: 'blob' }),
}

// Helper pour télécharger un blob avec un nom de fichier
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
