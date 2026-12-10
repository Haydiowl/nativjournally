import React, { Suspense, lazy, useEffect, useSyncExternalStore } from 'react'
import { BrowserRouter, Navigate, Routes, Route, useLocation } from 'react-router-dom'
import Layout from './components/Layout'
import ToastProvider from './components/ui/Toast'
import { Spinner } from './components/ui/Loading'
import { getAuthSession, getSession, subscribeSession } from './lib/session'
import { AuthProvider } from './lib/auth/AuthProvider'
import LandingPage from './landing/LandingPage'
import { useTradeStore, hydrateStorageScope } from './store/useTradeStore'
const SignInRoute = lazy(() => import('./landing/SignInRoute').then(m => ({ default: m.SignInRoute })))
import { getIntendedDestination } from './lib/auth/redirects'
import { PrivacyPage, TermsPage } from './landing/LegalPages'

const SignUp = lazy(() => import('./pages/SignUp'))
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'))
const ResetPassword = lazy(() => import('./pages/ResetPassword'))
const VerifyEmail = lazy(() => import('./pages/VerifyEmail'))
const VerifyRecovery = lazy(() => import('./pages/VerifyRecovery'))
const AuthCallback = lazy(() => import('./pages/AuthCallback'))

const Dashboard = lazy(() => import('./pages/Dashboard'))
const Journal = lazy(() => import('./pages/Journal'))
const AddTrade = lazy(() => import('./pages/AddTrade'))
const LogTrade = lazy(() => import('./pages/LogTrade'))
const TradeLogs = lazy(() => import('./pages/TradeLogs'))
const LogTradeMethod = lazy(() => import('./pages/LogTradeMethod'))
const LogTradeBrokerSync = lazy(() => import('./pages/LogTradeBrokerSync'))
const LogTradeCsvImport = lazy(() => import('./pages/LogTradeCsvImport'))
const LogTradeScreenshotImport = lazy(() => import('./pages/LogTradeScreenshotImport'))
const EditTrade = lazy(() => import('./pages/EditTrade'))
const TradeDetails = lazy(() => import('./pages/TradeDetails'))
const Calendar = lazy(() => import('./pages/Calendar'))
const Analytics = lazy(() => import('./pages/Analytics'))
const Goals = lazy(() => import('./pages/Goals'))
const Portfolio = lazy(() => import('./pages/Portfolio'))
const Settings = lazy(() => import('./pages/Settings'))
const Profile = lazy(() => import('./pages/Profile'))
const AlertsComingSoon = lazy(() => import('./pages/AlertsComingSoon'))
const PositionCalculator = lazy(() => import('./pages/PositionCalculator'))
const MyEdge = lazy(() => import('./pages/MyEdge'))
const Showcase = lazy(() => import('./pages/Showcase'))
const NotFound = lazy(() => import('./pages/NotFound'))

// Admin panel (Phase 1) — isolated route branch with its own layout, shell,
// and server-verified session. Modular pages lazy-load exactly like the app.
const AdminLayout = lazy(() => import('./components/admin/AdminLayout'))
const AdminOverview = lazy(() => import('./pages/admin/AdminOverview'))
const AdminStubPage = lazy(() => import('./pages/admin/AdminStubPage'))
const AdminSubscriptions = lazy(() => import('./pages/admin/AdminSubscriptions'))
const AdminAnalytics = lazy(() => import('./pages/admin/AdminAnalytics'))
const AdminSupport = lazy(() => import('./pages/admin/AdminSupport'))
const AdminAnnouncements = lazy(() => import('./pages/admin/AdminAnnouncements'))
const AdminSecurity = lazy(() => import('./pages/admin/AdminSecurity'))

const RouteFallback: React.FC = () => (
  <div className="flex items-center justify-center py-24" role="status" aria-label="Loading page">
    <Spinner size="lg" />
  </div>
)

const AuthLoading: React.FC = () => (
  <div className="flex min-h-screen items-center justify-center" role="status" aria-label="Loading session">
    <Spinner size="lg" />
  </div>
)

const StorageLoading: React.FC = () => (
  <div className="flex min-h-screen items-center justify-center" role="status" aria-label="Loading account data">
    <Spinner size="lg" />
  </div>
)

const AuthenticatedStorageGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const storageScope = useTradeStore(s => s.storageScope)
  const storageReady = useTradeStore(s => s.storageReady)
  const userId = getAuthSession()?.user?.id ?? null
  const readyForUser = storageReady && storageScope.kind === 'user' && !!userId && storageScope.userId === userId

  useEffect(() => {
    if (userId && !readyForUser) {
      hydrateStorageScope({ kind: 'user', userId })
    }
  }, [userId, readyForUser])

  if (!readyForUser) return <StorageLoading />
  return <>{children}</>
}

const NavigateToSignIn: React.FC = () => {
  const location = useLocation()
  return <Navigate to="/signin" replace state={{ from: location }} />
}

const RedirectAuthenticatedFromAuthPage: React.FC = () => {
  const location = useLocation()
  return <Navigate to={getIntendedDestination(location)} replace />
}

const App: React.FC = () => {
  // Session gate (B2): Supabase Auth is the source of truth. While resolving the
  // initial session no authenticated content is rendered. Signed-out sessions
  // never render the app shell or protected routes; local data is untouched.
  const session = useSyncExternalStore(subscribeSession, getSession)
  return (
    <AuthProvider>
      <BrowserRouter>
        <ToastProvider>
          {session === 'loading' ? (
            <AuthLoading />
          ) : session === 'signedout' ? (
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route path="/signin" element={<SignInRoute />} />
                <Route path="/signup" element={<SignUp />} />
                <Route path="/forgot-password" element={<ForgotPassword />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route path="/verify-email" element={<VerifyEmail />} />
                <Route path="/verify-recovery" element={<VerifyRecovery />} />
                <Route path="/auth/callback" element={<AuthCallback />} />
                <Route path="/privacy" element={<PrivacyPage />} />
                <Route path="/terms" element={<TermsPage />} />
                {/* Signed-out deep link into the app: capture intended destination */}
                <Route path="*" element={<NavigateToSignIn />} />
              </Routes>
            </Suspense>
          ) : (
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                {/* Public/auth routes accessible while authenticated */}
                <Route path="/" element={<LandingPage />} />
                <Route path="/signin" element={<SignInRoute />} />
                <Route path="/signup" element={<RedirectAuthenticatedFromAuthPage />} />
                <Route path="/forgot-password" element={<ForgotPassword />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route path="/verify-email" element={<VerifyEmail />} />
                <Route path="/verify-recovery" element={<VerifyRecovery />} />
                <Route path="/auth/callback" element={<AuthCallback />} />
                <Route path="/privacy" element={<PrivacyPage />} />
                <Route path="/terms" element={<TermsPage />} />
                <Route path="/" element={<AuthenticatedStorageGate><Layout /></AuthenticatedStorageGate>}>
            {/* App index moved from `/` to /dashboard (D2); `/` is now the
                public landing page, so the app's own index is not used —
                signed-in hits on `/` rank the landing route above this. */}
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="journal" element={<Journal />} />
            <Route path="trade-logs" element={<TradeLogs />} />
            <Route path="add-trade" element={<AddTrade />} />
            <Route path="log-trade" element={<LogTrade />} />
            <Route path="log-trade/broker-sync" element={<LogTradeBrokerSync />} />
            <Route path="log-trade/csv-import" element={<LogTradeCsvImport />} />
            <Route path="log-trade/screenshot-import" element={<LogTradeScreenshotImport />} />
            <Route path="log-trade/:methodId" element={<LogTradeMethod />} />
            <Route path="trade/:id/edit" element={<EditTrade />} />
            <Route path="trade/:id" element={<TradeDetails />} />
            <Route path="calendar" element={<Calendar />} />
            <Route path="analytics" element={<Analytics />} />
            <Route path="goals" element={<Goals />} />
            <Route path="portfolio" element={<Portfolio />} />
            <Route path="settings" element={<Settings />} />
            <Route path="profile" element={<Profile />} />
            {/* Correction Phase 1 §3: Alerts archived — URL kept, feature gated. */}
            <Route path="alerts" element={<AlertsComingSoon />} />
            <Route path="position-calculator" element={<PositionCalculator />} />
            <Route path="my-edge" element={<MyEdge />} />
            <Route path="showcase" element={<Showcase />} />
            <Route path="*" element={<NotFound />} />
          </Route>
          {/* Phase 1 (PRD §2): the admin panel. Authorization is enforced by
              the server (server.mjs issues an HttpOnly session cookie and
              re-verifies it on every /api/admin/* request); AdminLayout only
              reflects the server's decision. The trading app's routes, shell,
              and navigation remain untouched. */}
          <Route path="admin" element={<AdminLayout />}>
            <Route index element={<AdminOverview />} />
            {/* Later-phase modules: reachable placeholder pages, no dead links. */}
            <Route path="users" element={<AdminStubPage
              title="Users"
              planned="User accounts, registration cohorts, activity statuses and plan assignments — requires the server-side account registry planned for this module's phase."
            />} />
            {/* Phase 4 (PRD): Growth & product analytics — server-computed
                metrics from the append-only product-event log; honest empty
                states until real events arrive. */}
            <Route path="analytics" element={<AdminAnalytics />} />
            {/* Phase 3 (PRD): the Subscriptions module — server-computed
                metrics over the operator-provided billing export; the page
                stays an honest placeholder until that source exists. */}
            <Route path="subscriptions" element={<AdminSubscriptions />} />
            <Route path="usage" element={<AdminStubPage
              title="Product Usage"
              planned="Per-module usage depth. Phase 4's feature-adoption view (under Analytics) covers the measurable part today."
            />} />
            <Route path="support" element={<AdminSupport />} />
            <Route path="notifications" element={<AdminAnnouncements />} />
            <Route path="security" element={<AdminSecurity />} />
            <Route path="settings" element={<AdminStubPage
              title="Settings"
              planned="Admin panel preferences and server configuration status — arrives in a later phase."
            />} />
            <Route path="*" element={<AdminStubPage
              title="Not found"
              planned="This admin page does not exist. Use the sidebar to choose a section."
            />} />
          </Route>
          </Routes>
            </Suspense>
          )}
        </ToastProvider>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
