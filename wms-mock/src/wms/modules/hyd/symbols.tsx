// v1.4 §4.1 · EPANET-style map symbols drawn on a canvas at run time (no sprite files, works offline):
// tank (square on a stand), reservoir (open basin), pump (circle with impeller), valves (bow-tie with the type letter),
// check valve (arrow on a bar) and the flow arrow. Valve and pump symbols point along +x and are rotated to the pipe.
import type { Map as MLMap } from 'maplibre-gl'

const S = 2 // pixel ratio
function draw(w: number, h: number, fn: (c: CanvasRenderingContext2D) => void) {
  const cv = document.createElement('canvas'); cv.width = w * S; cv.height = h * S; const c = cv.getContext('2d')!; c.scale(S, S); fn(c)
  return c.getImageData(0, 0, w * S, h * S)
}
export const VALVE_COLOUR: Record<string, string> = { PRV: '#b45309', PSV: '#9333ea', PBV: '#be123c', FCV: '#7c3aed', TCV: '#0f766e', GPV: '#475569' }
export function addModelSymbols(m: MLMap, dark: boolean) {
  const ink = dark ? '#e5e7eb' : '#111827', paper = dark ? '#1f2937' : '#ffffff'
  const put = (id: string, img: ImageData) => { if (!m.hasImage(id)) m.addImage(id, img, { pixelRatio: S }) }
  put('sym-tank', draw(22, 22, c => { c.fillStyle = '#0284c7'; c.strokeStyle = paper; c.lineWidth = 1.5; c.fillRect(4, 2, 14, 12); c.strokeRect(4, 2, 14, 12); c.fillStyle = ink; c.fillRect(7, 14, 2, 6); c.fillRect(13, 14, 2, 6); c.fillRect(5, 19, 12, 1.5) }))
  put('sym-reservoir', draw(24, 20, c => { c.fillStyle = '#0e7490'; c.strokeStyle = paper; c.lineWidth = 1.5; c.beginPath(); c.moveTo(2, 4); c.lineTo(6, 17); c.lineTo(18, 17); c.lineTo(22, 4); c.lineTo(19, 4); c.lineTo(16, 14); c.lineTo(8, 14); c.lineTo(5, 4); c.closePath(); c.fill(); c.stroke(); c.fillStyle = '#7dd3fc'; c.fillRect(7.5, 8, 9, 6) }))
  put('sym-pump', draw(22, 22, c => { c.fillStyle = '#be185d'; c.strokeStyle = paper; c.lineWidth = 1.5; c.beginPath(); c.arc(11, 11, 8, 0, Math.PI * 2); c.fill(); c.stroke(); c.fillStyle = paper; c.beginPath(); c.moveTo(7, 7); c.lineTo(16, 11); c.lineTo(7, 15); c.closePath(); c.fill() }))
  for (const [k, col] of Object.entries(VALVE_COLOUR)) put('sym-valve-' + k, draw(26, 18, c => { c.fillStyle = col; c.strokeStyle = paper; c.lineWidth = 1.4; c.beginPath(); c.moveTo(2, 2); c.lineTo(13, 9); c.lineTo(2, 16); c.closePath(); c.moveTo(24, 2); c.lineTo(13, 9); c.lineTo(24, 16); c.closePath(); c.fill(); c.stroke() }))
  put('sym-cv', draw(18, 14, c => { c.fillStyle = '#334155'; c.strokeStyle = paper; c.lineWidth = 1.2; c.beginPath(); c.moveTo(2, 2); c.lineTo(13, 7); c.lineTo(2, 12); c.closePath(); c.fill(); c.stroke(); c.fillRect(13.5, 1, 2.5, 12) }))
  put('flow-arrow', draw(14, 12, c => { c.fillStyle = dark ? '#f8fafc' : '#0f172a'; c.strokeStyle = dark ? '#0f172a' : '#ffffff'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(2, 2); c.lineTo(12, 6); c.lineTo(2, 10); c.lineTo(5, 6); c.closePath(); c.stroke(); c.fill() }))
}
/** Small inline SVG of a symbol, for the layer tree and the legend. */
export function SymbolSvg({ kind }: { kind: string }) {
  const s = { width: 18, height: 14, viewBox: '0 0 26 18', 'aria-hidden': true } as const
  if (kind === 'junction') return <svg {...s}><circle cx="13" cy="9" r="4" fill="#334155" /></svg>
  if (kind === 'tank') return <svg {...s}><rect x="7" y="1" width="12" height="10" fill="#0284c7" /><rect x="9" y="11" width="2" height="6" fill="#111827" /><rect x="15" y="11" width="2" height="6" fill="#111827" /></svg>
  if (kind === 'reservoir') return <svg {...s}><path d="M3 3 L7 16 L19 16 L23 3 L20 3 L17 13 L9 13 L6 3Z" fill="#0e7490" /></svg>
  if (kind === 'pipe') return <svg {...s}><line x1="1" y1="9" x2="25" y2="9" stroke="#2563eb" strokeWidth="3" /></svg>
  if (kind === 'pump') return <svg {...s}><circle cx="13" cy="9" r="7" fill="#be185d" /><path d="M10 5 L18 9 L10 13Z" fill="#fff" /></svg>
  if (kind === 'label') return <svg {...s}><text x="13" y="14" fontSize="13" textAnchor="middle" fill="#374151">A</text></svg>
  if (kind === 'cv') return <svg {...s}><path d="M3 3 L15 9 L3 15Z" fill="#334155" /><rect x="15" y="2" width="3" height="14" fill="#334155" /></svg>
  const col = VALVE_COLOUR[kind] || '#475569'
  return <svg {...s}><path d="M2 2 L13 9 L2 16Z M24 2 L13 9 L24 16Z" fill={col} /></svg>
}
