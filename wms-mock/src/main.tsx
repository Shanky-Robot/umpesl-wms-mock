import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, HashRouter, MemoryRouter } from 'react-router-dom'
import './styles.css'
import './wms/spec/generated/kit.css'
import './wms/wms.css'
import App from './App'
import { startMocks } from '@mock/msw/start'

// Router: history API in normal tabs; hash URLs when opened from file://; memory when history is blocked (sandboxed iframe).
function pickRouter() {
  if (location.protocol === 'file:') return HashRouter
  try { history.replaceState(history.state, '', location.href); return BrowserRouter } catch { return MemoryRouter }
}
window.addEventListener('unhandledrejection', e => { if (e.reason && typeof e.reason === 'object' && 'code' in e.reason) e.preventDefault() })
startMocks().finally(() => {
  const Router = pickRouter() as any
  const props = Router === BrowserRouter && import.meta.env.VITE_BASENAME ? { basename: import.meta.env.VITE_BASENAME } : {}
  ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><Router {...props}><App /></Router></React.StrictMode>)
})
