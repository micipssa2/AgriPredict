import { Link } from 'react-router-dom'
import { Sprout, Microscope, Leaf, Users, ArrowRight, BarChart3, Map, Brain } from 'lucide-react'

export default function Landing() {
  return (
    <div className="min-h-screen bg-white flex flex-col">

      {/* Header */}
      <header className="border-b border-cream-300 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sprout className="w-7 h-7 text-olive-700" />
            <span className="font-display text-2xl font-semibold">AgriPredict</span>
          </div>

          <nav className="flex items-center gap-3">
            <Link to="/login" className="text-sm text-ink-700 hover:text-olive-700">
              Se connecter
            </Link>
            <Link to="/register" className="btn-primary">
              S'inscrire
            </Link>
          </nav>
        </div>
      </header>

      {/* HERO CENTRÉ */}
      <main className="flex-1 flex items-center justify-center">
        <section className="max-w-6xl mx-auto px-6 py-16 lg:py-24 w-full">
          <div className="grid lg:grid-cols-2 gap-12 items-center">

            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-olive-100 text-olive-800 text-xs font-medium mb-4">
                🌾 Plateforme agronomique • Algérie
              </div>

              <h1 className="font-display text-5xl lg:text-6xl font-semibold text-olive-950 leading-tight mb-4">
                Analyse mieux,<br /> récolte plus.
              </h1>

              <p className="text-lg text-ink-700 mb-8 leading-relaxed">
                Diagnostic agronomique, prédiction de rendement par Machine Learning,
                et analyse Génotype × Environnement pour les agriculteurs et chercheurs.
              </p>
              <div className="flex flex-wrap gap-2 mb-6 text-xs">
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-olive-100 text-olive-800">
                  🔬 Chercheur : Français / English
                </span>
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-terra-50 text-terra-700 border border-terra-300">
                  🌾 Agriculteur : Français / العربية
                </span>
              </div>
              <div className="flex gap-3">
                <Link to="/register" className="btn-primary px-6 py-3 text-base">
                  Commencer <ArrowRight className="w-5 h-5" />
                </Link>
                <Link to="/login" className="btn-outline px-6 py-3 text-base">
                  Se connecter
                </Link>
              </div>
            </div>

            <div className="relative">
              <div className="card-padded">
                <div className="grid grid-cols-2 gap-3">
                  <FeatureMini icon={<Brain />} label="ML rendement et Qualité" sub="XGBoost + LightGBM" />
                  <FeatureMini icon={<Map />} label="Multi-sites" sub="60 zones Algérie" />
                  <FeatureMini icon={<BarChart3 />} label="G×E" sub="AMMI + GGE" />
                  <FeatureMini icon={<Leaf />} label="Diagnostic" sub="3 plans" />
                </div>
              </div>
            </div>

          </div>
        </section>
      </main>

      {/* FOOTER BAS */}
      <footer className="border-t border-cream-300 py-6 text-center text-sm text-ink-500">
        AgriPredict © 2026
      </footer>

    </div>
  )
}

function FeatureMini({ icon, label, sub }) {
  return (
    <div className="p-3 rounded-md bg-cream-100 border border-cream-300">
      <div className="text-olive-700 mb-1">{icon}</div>
      <div className="font-medium text-sm">{label}</div>
      <div className="text-xs text-ink-500">{sub}</div>
    </div>
  )
}

function RoleCard({ icon, title, desc, color }) {
  const colors = {
    olive: 'border-olive-300 bg-olive-50',
    terra: 'border-terra-300 bg-terra-50',
    ink: 'border-ink-300 bg-ink-50',
  }
  const iconColors = {
    olive: 'text-olive-700',
    terra: 'text-terra-600',
    ink: 'text-ink-700',
  }
  return (
    <div className={`card-padded ${colors[color]}`}>
      <div className={`${iconColors[color]} mb-3`}>{icon}</div>
      <h3 className="font-display text-lg font-semibold mb-2">{title}</h3>
      <p className="text-sm text-ink-600 leading-relaxed">{desc}</p>
    </div>
  )
}
