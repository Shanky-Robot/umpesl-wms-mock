// Start the mock API. Service worker when possible (dev, hosted static build); otherwise (file://,
// sandboxed iframe, no SW support) patch window.fetch and answer from the same handlers in-page.
import { getResponse } from 'msw'
import { handlers } from './handlers'

const MOCK_PREFIXES = ['/admin/', '/auth/', '/field/', '/consumer/', '/public/', '/ingest/', '/open/', '/__mock/']
let mode: 'worker' | 'fetch' = 'fetch'
export const mockMode = () => mode

function patchFetch() {
  const orig = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(new URL(String(input), location.href.startsWith('http') ? location.href : 'http://mock.local/'), init)
    const path = new URL(req.url).pathname
    if (MOCK_PREFIXES.some(p => path.includes(p))) {
      // Rebase onto a fixed origin so handlers with relative paths match in any host.
      // Copy the body as text: Firefox and Safari drop a stream body when a Request is used as the init of another Request,
      // so handlers read an empty body ("JSON.parse: unexpected end of data" at sign-in in the offline file).
      const u = new URL(req.url); const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.clone().text()
      const r2 = new Request('http://mock.local' + u.pathname + u.search, { method: req.method, headers: req.headers, body })
      const res = await getResponse(handlers, r2)
      if (res) return res
      return new Response(JSON.stringify({ code: 'NOT_FOUND', message: 'No mock for ' + path, requestId: 'req_mock', details: null }), { status: 404, headers: { 'content-type': 'application/json' } })
    }
    return orig(input as RequestInfo, init)
  }
}

export async function startMocks() {
  const canSW = typeof navigator !== 'undefined' && 'serviceWorker' in navigator && location.protocol.startsWith('http') && window.isSecureContext
  if (canSW) {
    try {
      const { setupWorker } = await import('msw/browser')
      const worker = setupWorker(...handlers)
      const base = (import.meta.env.VITE_BASENAME || '') + '/'
      await worker.start({ onUnhandledFrame: 'bypass', quiet: true, serviceWorker: { url: base + 'mockServiceWorker.js', options: { scope: base } } })
      mode = 'worker'; return mode
    } catch { /* fall back */ }
  }
  patchFetch(); mode = 'fetch'; return mode
}
