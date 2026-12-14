import { useEffect } from 'react'
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Toaster, TooltipProvider } from '@medusajs/ui'
import { SessionProvider, useSession } from './wms/auth/session'
import { Login } from './wms/auth/Login'
import { Shell } from './wms/shell/Shell'
import { ConsoleRoute } from './wms/shell/ConsoleRoute'
import { SoloRoute } from './wms/shell/SoloRoute'
import { ScreensIndex } from './wms/dev/ScreensIndex'
import { DemoControls } from './wms/dev/DemoControls'
import { FlowsPage, FlowBar } from './wms/dev/FlowRunner'
import { InboxPage } from './wms/shell/InboxPage'
import { ChecksPage } from './wms/dev/ChecksPage'
import { CoveragePage } from './wms/dev/CoveragePage'
import { UiGallery } from './wms/ui/Gallery'

function RequireStaff({ children }: { children: JSX.Element }) {
  const { user, loading } = useSession(); const loc = useLocation()
  if (loading) return <div className="v12"><div className="app solo"><div className="pg" aria-busy="true"><span className="skl" style={{ width: '40%' }} /></div></div></div>
  if (!user) return <Navigate to={'/login?next=' + encodeURIComponent(loc.pathname + loc.search)} replace />
  return children
}
function GoListener() {
  const nav = useNavigate()
  useEffect(() => { const f = (e: Event) => nav((e as CustomEvent).detail); window.addEventListener('wms-go', f); return () => window.removeEventListener('wms-go', f) }, [nav])
  return null
}
export default function App() {
  return (<TooltipProvider><SessionProvider>
    <GoListener />
    <Routes>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<Login />} />
      <Route path="/auth/two-factor-code" element={<Login initial="totp" />} />
      <Route path="/auth/forgot-password-and-reset" element={<Login initial="forgot" />} />
      <Route path="/auth/phone-otp-sign-in-sms-flag" element={<Login initial="phone" />} />
      <Route path="/auth/*" element={<SoloRoute channel="auth" />} />
      {/* D-60: the operator and consumer apps and the citizen portal are removed from the mock (client decision 14-12-2026). */}
      <Route path="/m/*" element={<Navigate to="/login" replace />} />
      <Route path="/portal/*" element={<Navigate to="/login" replace />} />
      <Route path="/print/*" element={<SoloRoute channel="print" />} />
      <Route path="/__screens" element={<ScreensIndex />} />
      <Route path="/__flows" element={<FlowsPage />} />
      <Route path="/__demo" element={<DemoControls />} />
      <Route path="/__checks" element={<ChecksPage />} />
      <Route path="/__coverage" element={<CoveragePage />} />
      <Route path="/__ui" element={<UiGallery />} />
      <Route path="/inbox" element={<RequireStaff><Shell><InboxPage /></Shell></RequireStaff>} />
      <Route path="*" element={<RequireStaff><Shell><ConsoleRoute /></Shell></RequireStaff>} />
    </Routes>
    <FlowBar />
    <Toaster />
  </SessionProvider></TooltipProvider>)
}
