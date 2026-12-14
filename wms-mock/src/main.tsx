import './storage-shim'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, HashRouter, MemoryRouter } from 'react-router-dom'
import './styles.css'
import './wms/spec/generated/kit.css'
import './wms/wms.css'
import './wms/ba.css'
import App from './App'
import { screenFor } from './wms/spec/registry'
import { startMocks } from '@mock/msw/start'

// Router: history API in normal tabs; hash URLs when opened from file://; memory when history is blocked (sandboxed iframe).
function isAppPath(p: string) {
  return p === '/' || /^\/(login|auth|m|portal|print|__screens|__flows|__demo|__checks|__coverage)(\/|$)/.test(p) || !!screenFor(p, '')
}
function pickRouter() {
  if (location.protocol === 'file:') return HashRouter
  try {
    // A hosted single-file build is often opened as /index.html (or with a #/route link): start at the app route instead.
    const base = import.meta.env.VITE_BASENAME || ''
    let url = location.href
    if (/\/index\.html$/.test(location.pathname)) url = base + '/' + (location.hash.startsWith('#/') ? location.hash.slice(2) : '') + location.search
    // Hosted inside another app's frame (e.g. an artifact viewer) the page path is not an app route: start at "/".
    else if (!base && !isAppPath(location.pathname)) url = '/' + location.search
    history.replaceState(history.state, '', url); return BrowserRouter
  } catch { return MemoryRouter }
}
window.addEventListener('unhandledrejection', e => { if (e.reason && typeof e.reason === 'object' && 'code' in e.reason) e.preventDefault() })
startMocks().finally(() => {
  const Router = pickRouter() as any
  const props = Router === BrowserRouter && import.meta.env.VITE_BASENAME ? { basename: import.meta.env.VITE_BASENAME } : {}
  ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><Router {...props}><App /></Router></React.StrictMode>)
})
