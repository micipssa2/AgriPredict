import { Component } from 'react'
import { AlertTriangle, RefreshCw, Home } from 'lucide-react'

/**
 * Capture toute exception non gérée dans l'arbre React et affiche
 * un écran d'erreur propre au lieu d'un écran blanc.
 *
 * Usage :
 *   <ErrorBoundary>
 *     <App />
 *   </ErrorBoundary>
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, info) {
    // En prod tu pourrais envoyer ça à Sentry / un endpoint /api/logs
    // eslint-disable-next-line no-console
    console.error("[ErrorBoundary]", error, info?.componentStack)
  }

  reset = () => {
    this.setState({ hasError: false, error: null })
  }

  goHome = () => {
    window.location.href = '/'
  }

  render() {
    if (!this.state.hasError) return this.props.children

    return (
      <div className="min-h-screen flex items-center justify-center bg-cream-100 p-6">
        <div className="bg-white rounded-lg shadow-lg max-w-lg w-full p-8 text-center">
          <div className="inline-flex p-3 rounded-full bg-red-100 text-red-600 mb-4">
            <AlertTriangle className="w-8 h-8" />
          </div>
          <h1 className="font-display text-2xl text-ink-900 mb-2">
            Une erreur inattendue s'est produite
          </h1>
          <p className="text-sm text-ink-600 mb-6">
            Pas de panique — ton compte et tes données sont en sécurité. Tu peux
            recharger la page ou retourner à l'accueil.
          </p>

          {this.state.error?.message && (
            <details className="text-left bg-cream-50 rounded p-3 mb-6 text-xs text-ink-600">
              <summary className="cursor-pointer font-medium mb-1">Détail technique</summary>
              <code className="break-all">{String(this.state.error.message)}</code>
            </details>
          )}

          <div className="flex gap-2 justify-center">
            <button onClick={() => window.location.reload()} className="btn-primary text-sm">
              <RefreshCw className="w-4 h-4" /> Recharger
            </button>
            <button onClick={this.goHome} className="btn-ghost text-sm">
              <Home className="w-4 h-4" /> Accueil
            </button>
          </div>
        </div>
      </div>
    )
  }
}
