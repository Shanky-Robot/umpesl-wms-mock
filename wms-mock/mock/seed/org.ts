// Project → Circle → ULB → DMA → Sub-DMA. Deterministic; no randomness here.
// Field names follow the cortex-base WMS module (src/admin/lib/wms.ts: NodeKind circle|ulb|dma|sub_dma)
// and the DB baseline naming (snake_case). See docs/MOCK_DATA.md.
export type NodeKind = 'project' | 'circle' | 'ulb' | 'dma' | 'sub_dma'
export interface OrgNode {
  id: string; kind: NodeKind; code: string; name: string; parent_id: string | null
  status: 'live' | 'onboarding'; phase?: 'pilot' | 'expansion'
  population?: number; connections?: number; supply_hours?: number
}

export const PROJECT: OrgNode = { id: 'prj_ump', kind: 'project', code: 'UMP', name: 'UMPESL AMRUT 2.0', parent_id: null, status: 'live' }
/** Second demo project (BA prompt v1.0 §3.1): zones only, client-owned. Names are illustrative demo data (M1-01 example). */
export const PROJECT_PUR: OrgNode = { id: 'prj_pur', kind: 'project', code: 'PUR', name: 'Purnia Water Supply', parent_id: null, status: 'live' }
export const PURNIA_ZONES: [string, string][] = [['PZ1', 'Zone 1 Central'], ['PZ2', 'Zone 2 North'], ['PZ3', 'Zone 3 East'], ['PZ4', 'Zone 4 South'], ['PZ5', 'Zone 5 West'], ['PZ6', 'Zone 6 Station Road'], ['PZ7', 'Zone 7 Riverside']]

const CIRCLES: [string, string][] = [['BUN', 'Bundelkhand'], ['ROH', 'Rohilkhand'], ['AWD', 'Awadh'], ['DOA', 'Doab']]
const PILOT: [string, string, string, number][] = [
  // code, name, circle, DMA count
  ['JHS', 'Jhansi', 'BUN', 15], ['LKP', 'Lakhimpur', 'AWD', 6], ['BRL', 'Bareilly', 'ROH', 8], ['FKB', 'Farrukhabad', 'DOA', 6], ['ETW', 'Etawah', 'DOA', 5],
]
const EXPANSION: [string, string, string][] = [
  ['LLP', 'Lalitpur', 'BUN'], ['BND', 'Banda', 'BUN'], ['MHB', 'Mahoba', 'BUN'], ['ORA', 'Orai', 'BUN'],
  ['SJP', 'Shahjahanpur', 'ROH'], ['PLB', 'Pilibhit', 'ROH'], ['BDN', 'Budaun', 'ROH'],
  ['STP', 'Sitapur', 'AWD'], ['HRD', 'Hardoi', 'AWD'], ['RBL', 'Rae Bareli', 'AWD'],
  ['MNP', 'Mainpuri', 'DOA'], ['KNJ', 'Kannauj', 'DOA'],
]
// Jhansi DMA names (localities) – fictitious mapping of real locality names.
// Order matches the v1.2 screens: DMA-02 Civil Lines, DMA-03 Sipri Bazar, DMA-07 Nandanpura.
const JHS_DMA_NAMES = ['Lahargird', 'Civil Lines', 'Sipri Bazar', 'Nai Basti', 'Sadar Bazar', 'Prem Nagar', 'Nandanpura', 'Pichhore',
  'Gwalior Road', 'Medical College', 'Babina Road', 'Rani Mahal', 'Talpura', 'Barua Sagar Road', 'Kanpur Road']

export function buildOrg(): OrgNode[] {
  const out: OrgNode[] = [PROJECT]
  for (const [c, n] of CIRCLES) out.push({ id: 'cir_' + c.toLowerCase(), kind: 'circle', code: c, name: n, parent_id: PROJECT.id, status: 'live' })
  for (const [code, name, cir, ndma] of PILOT) {
    const ulbId = 'ulb_' + code.toLowerCase()
    out.push({ id: ulbId, kind: 'ulb', code, name, parent_id: 'cir_' + cir.toLowerCase(), status: 'live', phase: 'pilot' })
    for (let i = 1; i <= ndma; i++) {
      const d = String(i).padStart(2, '0')
      const dmaId = `dma_${code.toLowerCase()}_${d}`
      const label = code === 'JHS' ? JHS_DMA_NAMES[i - 1] : `Zone ${d}`
      out.push({ id: dmaId, kind: 'dma', code: `DMA-${d}`, name: `DMA-${d} ${label}`, parent_id: ulbId, status: 'live',
        population: 18000 + ((i * 7919) % 14000), connections: 260 + ((i * 131) % 420), supply_hours: 14 + (i % 7) })
      const subs = code === 'JHS' ? (i % 3 === 0 ? 3 : 2) : 2
      for (let s = 0; s < subs; s++) {
        const L = String.fromCharCode(65 + s)
        out.push({ id: `${dmaId}_${L.toLowerCase()}`, kind: 'sub_dma', code: `SDMA-${d}${L}`, name: `Sub-DMA ${d}${L}`, parent_id: dmaId, status: 'live' })
      }
    }
  }
  for (const [code, name, cir] of EXPANSION)
    out.push({ id: 'ulb_' + code.toLowerCase(), kind: 'ulb', code, name, parent_id: 'cir_' + cir.toLowerCase(), status: 'onboarding', phase: 'expansion' })
  // Purnia: each zone is stored as a local body (kind ulb) shown with the project's label "Zone". No Circle, DMA or Sub-DMA.
  out.push(PROJECT_PUR)
  PURNIA_ZONES.forEach(([code, name], i) => out.push({ id: 'ulb_' + code.toLowerCase(), kind: 'ulb', code, name, parent_id: PROJECT_PUR.id, status: 'live', phase: 'pilot',
    population: 38000 + i * 5300, connections: 2100 + i * 340, supply_hours: 6 + (i % 3) }))
  return out
}
