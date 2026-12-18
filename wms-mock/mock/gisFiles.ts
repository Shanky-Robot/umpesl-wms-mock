// GIS packages and hydraulic model files: versions, baseline lock, delete to the recycle bin (Shanky 18-12-2026, from the
// Voltas-main importer; PRD M4-02/M4-03, SRS-M4-002: DE and SA may upload, lock and delete; the latest 5 versions per ULB are
// kept, a locked version is never deleted). Deleted versions go to the recycle bin for 30 days (SRS ADR-16 soft delete, M1-09).
import { getDB, persist, persistQuiet, now } from './db'

export type PkgStatus = 'approved' | 'archived' | 'awaiting_approval' | 'refused'
export interface GisPackage { id: string; ulb_id: string; file: string; version: string; report: string; features: number; status: PkgStatus; locked: boolean; by: string; at: string; note: string; fixes?: Record<string, 'apply' | 'keep'>; approved_at?: string }
export interface BinItem { id: string; kind: string; name: string; by: string; at: string; purge: string; payload?: { store: 'gis' | 'hyd'; item: any } }

export const ULB_CODE: Record<string, string> = { ulb_jhs: 'JHS', ulb_brl: 'BRL', ulb_lkp: 'LKP', ulb_fkb: 'FKB', ulb_etw: 'ETW' }
export const ULB_TOWN: Record<string, string> = { ulb_jhs: 'Jhansi', ulb_brl: 'Bareilly', ulb_lkp: 'Lakhimpur', ulb_fkb: 'Farrukhabad', ulb_etw: 'Etawah' }
const ist = (d: number, mo: number, hh: number, mm = 0) => new Date(Date.UTC(2026, mo - 1, d, hh, mm) - 330 * 60e3).toISOString()
const FEAT: Record<string, number> = { ulb_jhs: 4285, ulb_brl: 4540, ulb_lkp: 3388, ulb_fkb: 2977, ulb_etw: 1902 }

function seedPackages(): GisPackage[] {
  const de = 'Pooja Mishra (DE)'
  const p = (id: string, ulb_id: string, version: string, report: string, status: PkgStatus, at: string, note: string, locked = false): GisPackage =>
    ({ id, ulb_id, file: `${ULB_TOWN[ulb_id]}_GIS_${version}.zip`, version, report, features: FEAT[ulb_id], status, locked, by: de, at, note, ...(status === 'approved' ? { approved_at: at } : {}) })
  return [
    p('GP-JHS-6', 'ulb_jhs', 'v6', 'jhansi', 'archived', ist(14, 11, 11), 'Baseline (locked): survey before DMA valves were added', true),
    p('GP-JHS-7', 'ulb_jhs', 'v7', 'jhansi', 'approved', ist(21, 11, 10), 'GIS v7: corrected sub-DMA polygons'),
    p('GP-BRL-1', 'ulb_brl', 'v1', 'bareilly', 'approved', ist(22, 11, 10), 'Delivered package'),
    p('GP-LKP-1', 'ulb_lkp', 'v1', 'lakhimpur', 'approved', ist(23, 11, 10), 'Delivered package'),
    p('GP-FKB-1', 'ulb_fkb', 'v1', 'farrukhabad', 'approved', ist(24, 11, 10), 'Corrected Farrukhabad files (S46 Q-01)'),
    p('GP-FKB-2', 'ulb_fkb', 'v2', 'farrukhabad.v2', 'refused', ist(8, 12, 15), 'Refused: 7 Blockers (sample delivery with faults put in for the demo)'),
    p('GP-ETW-1', 'ulb_etw', 'v1', 'etawah', 'approved', ist(25, 11, 10), 'Delivered package; booster pump added'),
  ]
}
export function gisPackages(): GisPackage[] { const d = getDB() as any; if (!d.records.gis_packages) { d.records.gis_packages = seedPackages(); persistQuiet() } return d.records.gis_packages }

export function recycleBin(): BinItem[] {
  const d = getDB() as any
  if (!d.records.recycle_bin) {
    d.records.recycle_bin = [{ id: 'RB-0012', kind: 'Alarm rule', name: 'Old DMA-02 low pressure', by: 'Amit Verma (CR)', at: new Date(Date.UTC(2026, 11, 2, 6, 0)).toISOString(), purge: '01-01-2027' },
      { id: 'RB-0013', kind: 'Report template', name: 'Weekly NRW (draft)', by: 'Pooja Mishra (DE)', at: new Date(Date.UTC(2026, 11, 5, 9, 0)).toISOString(), purge: '04-01-2027' },
      { id: 'RB-0014', kind: 'Asset', name: 'Duplicate pump P-7', by: 'Pooja Mishra (DE)', at: new Date(Date.UTC(2026, 11, 7, 11, 0)).toISOString(), purge: '06-01-2027' }]
    persistQuiet()
  }
  return d.records.recycle_bin
}
const ddmmyyyy = (t: number) => { const x = new Date(t + 330 * 60e3); return `${String(x.getUTCDate()).padStart(2, '0')}-${String(x.getUTCMonth() + 1).padStart(2, '0')}-${x.getUTCFullYear()}` }
export function binPut(kind: string, name: string, by: string, payload: BinItem['payload']): BinItem {
  const bin = recycleBin(); const n = Math.max(14, ...bin.map(b => +b.id.slice(3) || 0)) + 1; const t = now()
  const item: BinItem = { id: `RB-${String(n).padStart(4, '0')}`, kind, name, by, at: new Date(t).toISOString(), purge: ddmmyyyy(t + 30 * 86400e3), payload }
  bin.unshift(item); persist(); return item
}
