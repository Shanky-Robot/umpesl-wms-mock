// v1.4 · Hydraulic model data, lazy-loaded per model version (src/wms/modules/hyd/data, written by scripts/v14/*).
import CATALOGUE from './data/models.json'
import QA from './data/qa.json'
import type { RunResult } from './engine'

export interface ModelInfo { key: string; town: string; town_name: string; ulb_id: string; label: string; inp: string; approved: boolean; counts: Record<string, number>; units: { flow: string; flowCode: string; headloss_formula: string; si: boolean }; demand_model: string; title: string[]; bbox: number[]; crs: string; georef_median_m: number; errors: number; warnings: number }
export const MODELS = CATALOGUE as unknown as ModelInfo[]
export const MODEL_QA = (QA as any).models as Record<string, any>
export const QA_TOOL = (QA as any).tool as string
export const approvedOf = (town: string) => MODELS.find(m => m.town === town && m.approved) || MODELS.find(m => m.town === town)!
export const versionsOf = (town: string) => MODELS.filter(m => m.town === town)
export const TOWNS = [...new Set(MODELS.map(m => m.town))]

const INP: Record<string, () => Promise<any>> = {
  jhansi: () => import('./data/jhansi.inp.json'), bareilly: () => import('./data/bareilly.inp.json'), lakhimpur: () => import('./data/lakhimpur.inp.json'), 'lakhimpur.without10': () => import('./data/lakhimpur.without10.inp.json'),
  farrukhabad: () => import('./data/farrukhabad.inp.json'), 'farrukhabad.without10': () => import('./data/farrukhabad.without10.inp.json'), etawah: () => import('./data/etawah.inp.json'), 'etawah.without10': () => import('./data/etawah.without10.inp.json'),
}
const BASE: Record<string, () => Promise<any>> = {
  jhansi: () => import('./data/jhansi.base.json'), bareilly: () => import('./data/bareilly.base.json'), lakhimpur: () => import('./data/lakhimpur.base.json'), 'lakhimpur.without10': () => import('./data/lakhimpur.without10.base.json'),
  farrukhabad: () => import('./data/farrukhabad.base.json'), 'farrukhabad.without10': () => import('./data/farrukhabad.without10.base.json'), etawah: () => import('./data/etawah.base.json'), 'etawah.without10': () => import('./data/etawah.without10.base.json'),
}
const GIS: Record<string, () => Promise<any>> = { jhansi: () => import('../ghm/data/jhansi.json'), bareilly: () => import('../ghm/data/bareilly.json'), lakhimpur: () => import('../ghm/data/lakhimpur.json'), farrukhabad: () => import('../ghm/data/farrukhabad.json'), etawah: () => import('../ghm/data/etawah.json') }
const memo: Record<string, Promise<any>> = {}
const get = (k: string, f?: () => Promise<any>) => memo[k] ||= (f ? f() : Promise.reject(new Error('No data for ' + k))).then(m => m.default || m)
export const loadInp = (key: string) => get('inp:' + key, INP[key])
export const loadBase = (key: string): Promise<RunResult & { ok: boolean; error?: string; steady?: any; label: string }> => get('base:' + key, BASE[key])
export const loadGis = (town: string) => get('gis:' + town, GIS[town])

/** Delivered .inp text (gzip + base64 bundle from scripts/v13/bundle-inp.mjs), as the engine reads it. */
export async function inpText(key: string): Promise<string> {
  const { INP_GZ_B64 } = await import('../ghm/inp/models')
  const b64 = INP_GZ_B64[key]; if (!b64) throw new Error('No model file for this version.')
  const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0))
  const buf = new Uint8Array(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return s
}

/** Time label for a result step: "07:00" (+ day when the run passes midnight), IST clock = run start + t. */
export function stepLabel(res: { times: number[]; setup?: { startSec?: number } }, k: number) {
  const t = (res.setup?.startSec || 0) + (res.times[k] ?? 0); const d = Math.floor(t / 86400); const h = Math.floor((t % 86400) / 3600), m = Math.floor((t % 3600) / 60)
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}${d ? ` +${d}d` : ''}`
}
