import axios from 'axios'

const api = axios.create({
  baseURL: '',
  timeout: 60000,
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

/**
 * Intercepteur de réponse — normalise tous les types d'erreurs en quelque
 * chose de lisible par les composants :
 *
 *   err.response.data.detail  =  string lisible utilisateur
 *
 * Cas couverts :
 *   - 401 : redirige vers /login (sauf si on est déjà sur une page publique)
 *   - 403 : message lisible (accès refusé)
 *   - 404 : message lisible (ressource introuvable)
 *   - 409 : conflit (doublon, FK…)
 *   - 422 : erreurs de validation Pydantic (extraction du 1er .msg)
 *   - 5xx : message lisible "erreur serveur"
 *   - network/timeout : "connexion impossible"
 *   - JSON malformé (rare) : message générique
 */
api.interceptors.response.use(
  (r) => r,
  (err) => {
    // ─── Cas 1 : pas de réponse (réseau / timeout / serveur down) ───
    if (!err.response) {
      let msg = "Connexion impossible. Vérifie ta connexion ou réessaie."
      if (err.code === 'ECONNABORTED') msg = "La requête a pris trop de temps. Réessaie."
      else if (err.message?.includes('Network')) msg = "Le serveur est injoignable."
      // On crée un faux response.data.detail pour que les composants puissent
      // toujours faire err.response?.data?.detail
      err.response = { status: 0, data: { detail: msg } }
      return Promise.reject(err)
    }

    const { status, data } = err.response

    // ─── Cas 2 : 401 → déconnexion + redirection ───
    if (status === 401) {
      localStorage.removeItem('token')
      localStorage.removeItem('user')
      const publicPaths = ['/login', '/', '/register']
      if (!publicPaths.includes(window.location.pathname)) {
        window.location.href = '/login'
      }
      // Pas la peine de normaliser le detail, on redirige
      return Promise.reject(err)
    }

    // ─── Cas 3 : normaliser le `detail` en string lisible ───
    let detail = data?.detail

    // Pydantic peut renvoyer un tableau d'erreurs : on prend la 1ère
    if (Array.isArray(detail)) {
      const first = detail[0]
      detail = first?.msg || first?.detail || 'Données invalides'
    }
    // detail peut être un objet
    else if (detail && typeof detail === 'object') {
      detail = detail.msg || detail.message || JSON.stringify(detail)
    }
    // detail absent : message par défaut selon le status
    else if (!detail || typeof detail !== 'string') {
      if (status === 403)      detail = "Accès refusé"
      else if (status === 404) detail = "Ressource introuvable"
      else if (status === 409) detail = "Conflit — l'opération n'a pas pu être effectuée"
      else if (status === 422) detail = "Données invalides"
      else if (status === 429) detail = "Trop de requêtes — réessaie dans un instant"
      else if (status >= 500)  detail = "Erreur du serveur. Réessaie plus tard."
      else                      detail = `Erreur ${status}`
    }

    err.response.data = { ...(data || {}), detail }
    return Promise.reject(err)
  }
)

export default api
