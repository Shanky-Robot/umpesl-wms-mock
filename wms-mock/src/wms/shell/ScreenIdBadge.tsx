import { useUi } from '../lib/ui-state'
import type { Screen } from '../spec/registry'
export function ScreenIdBadge({ screen }: { screen?: Screen }) {
  const u = useUi(); if (!u.showIds || !screen) return null
  return <div role="note" aria-label={`Screen ID ${screen.id}`} style={{ position: 'fixed', right: 12, bottom: 12, zIndex: 90, fontFamily: 'var(--font-mono)', fontSize: 12, padding: '4px 8px', borderRadius: 6, background: '#18181B', color: '#fff', boxShadow: '0 2px 8px rgba(0,0,0,.25)' }}>{screen.id} · {screen.phase}{screen.source.includes('React') ? ' · React' : ''}</div>
}
