// UMPESL platform logo (supplied artwork, 384 × 197, ≈1.95 : 1) and CA-15 scope logos with inheritance.
import logoUrl from './umpesl-logo.webp'
import { resolveLogo, type Logo } from '@mock/logos'
import { getDB } from '@mock/db'

export const PLATFORM_LOGO = logoUrl
/** Shown on a white chip so the artwork stays legible in dark mode. */
export function PlatformLogo({ h = 36, chip = true }: { h?: number; chip?: boolean }) {
  const img = <img src={logoUrl} alt="UMPESL – Universal MEP Projects & Engineering Services Ltd" height={h} width={Math.round(h * 1.95)} style={{ height: h, width: 'auto', display: 'block' }} />
  return chip ? <span className="logo-chip">{img}</span> : img
}
export function LogoView({ logo, h = 36, title }: { logo: Logo; h?: number; title?: string }) {
  if (logo.kind === 'platform') return <PlatformLogo h={h} />
  if (logo.kind === 'image') return <span className="logo-chip"><img src={logo.src} alt={title || logo.name} style={{ height: h, width: 'auto', maxWidth: h * 3, display: 'block' }} /></span>
  const w = Math.round(h * 2.4)
  return (<span className="logo-chip" title={title}><svg role="img" aria-label={`${logo.sub} logo (placeholder)`} width={w} height={h} viewBox="0 0 120 50">
    <rect x="1" y="1" width="48" height="48" rx="10" fill={`hsl(${logo.hue} 55% 92%)`} stroke={`hsl(${logo.hue} 45% 45%)`} strokeDasharray="3 2" />
    <text x="25" y="30" textAnchor="middle" fontSize="14" fontWeight="700" fill={`hsl(${logo.hue} 50% 30%)`} fontFamily="Inter, sans-serif">{logo.text}</text>
    <text x="56" y="22" fontSize="9" fill="#3f3f46" fontFamily="Inter, sans-serif">{logo.sub.length > 18 ? logo.sub.slice(0, 18) + '…' : logo.sub}</text>
    <text x="56" y="36" fontSize="7.5" fill="#71717a" fontFamily="Inter, sans-serif">logo placeholder</text></svg></span>)
}
/** Logo of the scope a screen/report/bill belongs to (ULB → zone/circle → project → platform). */
export function ScopeLogo({ nodeId, h = 36, showFrom = false }: { nodeId: string | null | undefined; h?: number; showFrom?: boolean }) {
  const r = resolveLogo(nodeId); const name = r.from === 'platform' ? 'platform' : getDB().org.find(n => n.id === r.from)?.name
  return <span className="scope-logo" data-logo-from={r.from}><LogoView logo={r.logo} h={h} title={`Logo of ${name}`} />{showFrom && <small className="txt s">{r.from === nodeId ? 'Own logo' : `Inherited from ${name}`}</small>}</span>
}
