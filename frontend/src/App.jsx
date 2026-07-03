import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './store/auth'
import { Layout } from './components/common/Layout'
import Toaster from './components/common/Toaster'
import {
  LayoutDashboard, Stethoscope, Cpu, Map, FileClock, MessageSquare,
  Network, Database, Users, Activity, Crown, User, Sprout, Clock, History,
  CreditCard, MapPin, FileText, Calendar,
  BarChart3, FlaskConical, Layers3,
} from 'lucide-react'

// Pages publiques
import Landing from './pages/Landing'
import Login from './pages/Login'
import Register from './pages/Register'
import Profile from './pages/Profile'

// Farmer
import FarmerDashboard from './pages/farmer/Dashboard'
import FarmerParcelles from './pages/farmer/Parcelles'
import FarmerDiagnostic from './pages/farmer/Diagnostic'
import FarmerPrediction from './pages/farmer/Prediction'
import FarmerRecommendations from './pages/farmer/Recommendations'
import FarmerHistory from './pages/farmer/History'
import FarmerSubscription from './pages/farmer/Subscription'
import FarmerInvoice from './pages/farmer/Invoice'
import FarmerInvoices from './pages/farmer/Invoices'
import FarmerAppointments from './pages/farmer/Appointments'
import FarmerDiagnosticDetail from './pages/farmer/DiagnosticDetail'
import FarmerPredictionDetail from './pages/farmer/PredictionDetail'

// Admin
import AdminDashboard from './pages/admin/Dashboard'
import AdminUsers from './pages/admin/Users'
import AdminAudit from './pages/admin/Audit'
import AdminModels from './pages/admin/Models'
import AdminPayments from './pages/admin/Payments'
import AdminPaymentDetail from './pages/admin/PaymentDetail'
import AdminAppointments from './pages/admin/Appointments'
import AdminRecommendations from './pages/admin/Recommendations'
import AdminResearchDatasets from './pages/admin/ResearchDatasets'

// Researcher ─── NEW
import ResearcherDashboard from './pages/researcher/Dashboard'
import ResearcherDatasets from './pages/researcher/Datasets'
import ResearcherDatasetUpload from './pages/researcher/DatasetUpload'
import ResearcherDatasetDetail from './pages/researcher/DatasetDetail'
import ResearcherAnalysisList from './pages/researcher/analyses/AnalysisList'
import ResearcherAnalysisAmmi from './pages/researcher/analyses/AnalysisAmmi'
import ResearcherAnalysisGge from './pages/researcher/analyses/AnalysisGge'
import ResearcherAnalysisPca from './pages/researcher/analyses/AnalysisPca'
import ResearcherAnalysisDetail from './pages/researcher/analyses/AnalysisDetail'
import ResearcherAnalysisAmmi3Way from './pages/researcher/analyses/AnalysisAmmi3Way'
import ResearcherAnalysisAmmi3WayDetail from './pages/researcher/analyses/AnalysisAmmi3WayDetail'

// NEW v5 : analyses sur la base
import ResearcherBaseOverview from './pages/researcher/base/Overview'
import ResearcherBaseStability from './pages/researcher/base/Stability'

// ════════════════ NAV ITEMS ════════════════

const FARMER_NAV = [
  { to: '/farmer', labelKey: 'farmer.dashboard', icon: <LayoutDashboard className="w-4 h-4" />, end: true },
  { to: '/farmer/parcelles', labelKey: 'farmer.parcelles', icon: <MapPin className="w-4 h-4" /> },
  { to: '/farmer/diagnostic', labelKey: 'farmer.diagnostic', icon: <Stethoscope className="w-4 h-4" /> },
  { to: '/farmer/prediction', labelKey: 'farmer.prediction', icon: <Cpu className="w-4 h-4" /> },
  { to: '/farmer/recommendations', labelKey: 'farmer.recommendations', icon: <MessageSquare className="w-4 h-4" /> },
  { to: '/farmer/history', labelKey: 'farmer.history', icon: <FileClock className="w-4 h-4" /> },
  { to: '/farmer/subscription', labelKey: 'farmer.subscription', icon: <CreditCard className="w-4 h-4" /> },
  { to: '/farmer/invoices', labelKey: 'farmer.invoices', icon: <FileText className="w-4 h-4" /> },
  { to: '/farmer/appointments', labelKey: 'farmer.appointments', icon: <Calendar className="w-4 h-4" /> },
  { to: '/profile', labelKey: 'common.profile', icon: <User className="w-4 h-4" /> },
]

const ADMIN_NAV = [
  { to: '/admin', labelKey: 'admin.dashboard', icon: <LayoutDashboard className="w-4 h-4" />, end: true },
  { to: '/admin/users', labelKey: 'admin.users', icon: <Users className="w-4 h-4" /> },
  { to: '/admin/payments', labelKey: 'admin.payments', icon: <CreditCard className="w-4 h-4" /> },
  { to: '/admin/appointments', labelKey: 'admin.appointments', icon: <Calendar className="w-4 h-4" /> },
  { to: '/admin/recommendations', labelKey: 'admin.recommendations', icon: <MessageSquare className="w-4 h-4" /> },
  { to: '/admin/research-datasets', labelKey: 'admin.research_datasets', icon: <Database className="w-4 h-4" /> },
  { to: '/admin/audit', labelKey: 'admin.audit', icon: <Activity className="w-4 h-4" /> },
  { to: '/admin/models', labelKey: 'admin.ml_models', icon: <Cpu className="w-4 h-4" /> },
  { to: '/profile', labelKey: 'common.profile', icon: <User className="w-4 h-4" /> },
]

// ─── NAV chercheur (v5 — groupée en 3 sections logiques, FR/EN) ───
const RESEARCHER_NAV = [
  { type: 'section', labelKey: 'researcher.nav.section_dashboard', label: 'Tableau de bord' },
  { to: '/researcher', labelKey: 'researcher.nav.home', icon: <LayoutDashboard className="w-4 h-4" />,
    end: true, fallback: 'Accueil' },

  { type: 'section', labelKey: 'researcher.nav.section_base', label: 'Analyses sur la base' },
  { to: '/researcher/base/overview', labelKey: 'researcher.nav.overview', icon: <Layers3 className="w-4 h-4" />,
    fallback: "Vue d'ensemble G×E×M" },
  { to: '/researcher/base/stability', labelKey: 'researcher.nav.stability', icon: <Activity className="w-4 h-4" />,
    fallback: "Stabilité par espèce" },

  { type: 'section', labelKey: 'researcher.nav.section_datasets', label: 'Mes datasets' },
  { to: '/researcher/datasets', labelKey: 'researcher.nav.datasets', icon: <Database className="w-4 h-4" />,
    fallback: 'Mes datasets' },
  { to: '/researcher/analyses', labelKey: 'researcher.nav.analyses', icon: <BarChart3 className="w-4 h-4" />,
    fallback: 'Mes analyses' },

  { type: 'section', labelKey: 'researcher.nav.section_account', label: 'Compte' },
  { to: '/profile', labelKey: 'common.profile', icon: <User className="w-4 h-4" />,
    fallback: 'Profil' },
]

// ─── Langues autorisées par espace ───
const FARMER_LANGS     = ['fr', 'ar']   // agriculteur : français + arabe
const RESEARCHER_LANGS = ['fr', 'en']   // chercheur   : français + anglais
const ADMIN_LANGS      = ['fr', 'ar', 'en']

// ════════════════ GUARDS ════════════════

function RequireAuth({ children }) {
  const user = useAuth((s) => s.user)
  if (!user) return <Navigate to="/login" replace />
  return children
}

function RequireRole({ role, children }) {
  const user = useAuth((s) => s.user)
  if (!user) return <Navigate to="/login" replace />
  const roles = user.roles || []
  if (!roles.includes(role) && !roles.includes('admin')) {
    return <Navigate to="/forbidden" replace />
  }
  return children
}

function Forbidden() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-white p-6">
      <div className="card-padded max-w-md text-center">
        <h2 className="font-display text-2xl mb-2">Accès refusé</h2>
        <p className="text-sm text-ink-600 mb-4">Tu n'as pas le droit d'accéder à cette page.</p>
        <a href="/" className="btn-primary">Retour à l'accueil</a>
      </div>
    </div>
  )
}

// ════════════════ APP ════════════════

export default function App() {
  return (
    <>
      <Toaster />
      <Routes>
        {/* Routes publiques */}
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forbidden" element={<Forbidden />} />

        {/* Profil (tous rôles) */}
        <Route path="/profile" element={
          <RequireAuth>
            <ProfileLayout />
          </RequireAuth>
        } />

        {/* Farmer */}
        <Route path="/farmer/*" element={
          <RequireRole role="farmer">
            <Layout items={FARMER_NAV} title="Agriculteur" langs={FARMER_LANGS}>
              <Routes>
                <Route path="" element={<FarmerDashboard />} />
                <Route path="parcelles" element={<FarmerParcelles />} />
                <Route path="diagnostic" element={<FarmerDiagnostic />} />
                <Route path="prediction" element={<FarmerPrediction />} />
                <Route path="recommendations" element={<FarmerRecommendations />} />
                <Route path="history" element={<FarmerHistory />} />
                <Route path="subscription" element={<FarmerSubscription />} />
                <Route path="invoice/:id" element={<FarmerInvoice />} />
                <Route path="invoices" element={<FarmerInvoices />} />
                <Route path="appointments" element={<FarmerAppointments />} />
                <Route path="diagnostic/:id" element={<FarmerDiagnosticDetail />} />
                <Route path="prediction/:id" element={<FarmerPredictionDetail />} />
                <Route path="*" element={<Navigate to="" replace />} />
              </Routes>
            </Layout>
          </RequireRole>
        } />

        {/* Admin */}
        <Route path="/admin/*" element={
          <RequireRole role="admin">
            <Layout items={ADMIN_NAV} title="Administration" langs={ADMIN_LANGS}>
              <Routes>
                <Route path="" element={<AdminDashboard />} />
                <Route path="users" element={<AdminUsers />} />
                <Route path="payments" element={<AdminPayments />} />
                <Route path="payments/:id" element={<AdminPaymentDetail />} />
                <Route path="appointments" element={<AdminAppointments />} />
                <Route path="recommendations" element={<AdminRecommendations />} />
                <Route path="research-datasets" element={<AdminResearchDatasets />} />
                <Route path="audit" element={<AdminAudit />} />
                <Route path="models" element={<AdminModels />} />
                <Route path="*" element={<Navigate to="" replace />} />
              </Routes>
            </Layout>
          </RequireRole>
        } />

        {/* ─── NEW : Researcher ─── */}
        <Route path="/researcher/*" element={
          <RequireRole role="researcher">
            <Layout items={RESEARCHER_NAV} title="Recherche" langs={RESEARCHER_LANGS}>
              <Routes>
                <Route path="" element={<ResearcherDashboard />} />

                {/* Analyses sur la base AgriPredict (NEW v5) */}
                <Route path="base/overview"  element={<ResearcherBaseOverview />} />
                <Route path="base/stability" element={<ResearcherBaseStability />} />

                {/* Mes datasets */}
                <Route path="datasets" element={<ResearcherDatasets />} />
                <Route path="datasets/upload" element={<ResearcherDatasetUpload />} />
                <Route path="datasets/:id" element={<ResearcherDatasetDetail />} />

                {/* Mes analyses (CSV uploadés) */}
                <Route path="analyses" element={<ResearcherAnalysisList />} />
                <Route path="analyses/new/ammi" element={<ResearcherAnalysisAmmi />} />
                <Route path="analyses/new/gge" element={<ResearcherAnalysisGge />} />
                <Route path="analyses/new/pca" element={<ResearcherAnalysisPca />} />
                <Route path="analyses/new/ammi3way" element={<ResearcherAnalysisAmmi3Way />} />
                <Route path="analyses/:id" element={<ResearcherAnalysisDetail />} />
                <Route path="analyses/3way/:id" element={<ResearcherAnalysisAmmi3WayDetail />} />

                <Route path="*" element={<Navigate to="" replace />} />
              </Routes>
            </Layout>
          </RequireRole>
        } />

        {/* Catch-all */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}

function ProfileLayout() {
  const user = useAuth((s) => s.user)
  const roles = user?.roles || []
  let nav = FARMER_NAV
  let title = 'Agriculteur'
  let langs = FARMER_LANGS
  if (roles.includes('admin')) { nav = ADMIN_NAV; title = 'Administration'; langs = ADMIN_LANGS }
  else if (roles.includes('researcher')) { nav = RESEARCHER_NAV; title = 'Recherche'; langs = RESEARCHER_LANGS }
  return (
    <Layout items={nav} title={title} langs={langs}>
      <Profile />
    </Layout>
  )
}