// v1.4 §1.2 · "Show on GIS map" ↔ "Show in hydraulic model": both maps open at the same place and zoom (?c=lon,lat,zoom).
import type { Map as MLMap } from 'maplibre-gl'
export function viewParam(m: MLMap | null, town?: string, extra: Record<string, string> = {}): string {
  const q = new URLSearchParams(extra)
  if (m) { const c = m.getCenter(); q.set('c', `${c.lng.toFixed(6)},${c.lat.toFixed(6)},${m.getZoom().toFixed(2)}`) }
  if (town) q.set('town', town)
  return q.toString()
}
export function readView(search = location.search): { c: [number, number]; z: number } | null {
  const v = new URLSearchParams(search).get('c'); if (!v) return null
  const [lng, lat, z] = v.split(',').map(Number); return [lng, lat, z].every(Number.isFinite) ? { c: [lng, lat], z } : null
}
export const TOWN_OF_ULB: Record<string, string> = { ulb_jhs: 'jhansi', ulb_brl: 'bareilly', ulb_lkp: 'lakhimpur', ulb_fkb: 'farrukhabad', ulb_etw: 'etawah' }
export const ULB_OF_TOWN: Record<string, string> = Object.fromEntries(Object.entries(TOWN_OF_ULB).map(([u, t]) => [t, u]))
