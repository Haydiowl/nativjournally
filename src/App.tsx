import React, { Suspense, lazy, useSyncExternalStore } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import Layout from './components/Layout'
import ToastProvider from './components/ui/Toast'
import { Spinner } from './components/ui/Loading'
import { getSession, subscribeSession } from './lib/session'

const SignIn = lazy(() => import('./pages/SignIn'))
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

const RouteFallback: React.FC = () => (
  <div className="flex items-center justify-center py-24" role="status" aria-label="Loading page">
    <Spinner size="lg" />
  </div>
)

const App: React.FC = () => {
  // Correction Phase 1 §1: signed-out sessions never render the app shell or
  // any protected route; the local data itself is left untouched.
  const session = useSyncExternalStore(subscribeSession, getSession)
  if (session === 'signedout') {
    return (
      <ToastProvider>
        <Suspense fallback={<RouteFallback />}>
          <SignIn />
        </Suspense>
      </ToastProvider>
    )
  }
  return (
    <BrowserRouter>
      <ToastProvider>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
          <Route path="/" element={<Layout />}>
            <Route index element={<Dashboard />} />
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
          </Routes>
        </Suspense>
      </ToastProvider>
    </BrowserRouter>
  )
}

export default App
