// Project → Circle → ULB → DMA → Sub-DMA. Deterministic; no randomness here.
// Field names follow the cortex-base WMS module (src/admin/lib/wms.ts: NodeKind circle|ulb|dma|sub_dma)
// and the DB baseline naming (snake_case). See docs/MOCK_DATA.md.
export type NodeKind = 'project' | 'circle' | 'ulb' | 'dma' | 'sub_dma'
export interface OrgNode {
  id: string; kind: NodeKind; code: string; name: string; parent_id: string | null
  status: 'live' | 'onboarding'; phase?: 'pilot' | 'expansion'
  population?: number; connections?: number; supply_hours?: number
  /** v1.3 (V13-Q6): optional local name shown after the code; null until the ULB names its DMAs. */
  display_name?: string | null
}

export const PROJECT: OrgNode = { id: 'prj_ump', kind: 'project', code: 'UMP', name: 'UMPESL AMRUT 2.0', parent_id: null, status: 'live' }
/** Second demo project (BA prompt v1.0 §3.1): zones only, client-owned. Names are illustrative demo data (M1-01 example). */
export const PROJECT_PUR: OrgNode = { id: 'prj_pur', kind: 'project', code: 'PUR', name: 'Purnia Water Supply', parent_id: null, status: 'live' }
export const PURNIA_ZONES: [string, string][] = [['PZ1', 'Zone 1 Central'], ['PZ2', 'Zone 2 North'], ['PZ3', 'Zone 3 East'], ['PZ4', 'Zone 4 South'], ['PZ5', 'Zone 5 West'], ['PZ6', 'Zone 6 Station Road'], ['PZ7', 'Zone 7 Riverside']]

// BA prompt v1.3 §3 (D-50): circles and ULBs from the approval letters (5. P&IDs of NRW Project, scanned – read page by page)
// cross-checked with the folders 10 and 11 (scripts/v13/read-org.py → docs/v13/data/org-sources.json). 4 circles, 17 ULBs.
const CIRCLES: [string, string][] = [['JHN', 'Jhansi'], ['KNP', 'Kanpur'], ['BRY', 'Bareilly'], ['LKO', 'Lucknow']]
/** Pilot ULBs: DMAs and sub-DMAs as coded in the delivered GIS (scripts/v13/read-gis.py). Codes only (V13-Q6); a display
 *  name can be set per DMA later (display_name). Farrukhabad: GIS DMA-01 with 1A–1D (the boundary folder and the tag list
 *  show DMA-1…4; V13-Q2). Etawah: DMA-01…04 without sub-DMAs. */
const PILOT: [string, string, string, string[][]][] = [
  ['JHS', 'Jhansi', 'JHN', [['A', 'B'], ['A', 'B'], ['A', 'B', 'C']]],
  ['LKP', 'Lakhimpur', 'LKO', [['A', 'B', 'C', 'D'], ['A', 'B', 'C']]],
  ['BRL', 'Bareilly', 'BRY', [['A', 'B', 'C'], ['A', 'B']]],
  ['FKB', 'Farrukhabad', 'KNP', [['A', 'B', 'C', 'D']]],
  ['ETW', 'Etawah', 'KNP', [[], [], [], []]],
]
/** Connections per DMA in the GIS consumer / connection layers (Jhansi DMA-01: blank DMA field, see consumers.ts). */
const GIS_CONNECTIONS: Record<string, number[]> = { JHS: [0, 984, 1214], BRL: [1334, 1647], LKP: [1359, 1012], FKB: [2033], ETW: [355, 292, 196, 316] }
const EXPANSION: [string, string, string][] = [
  ['LLP', 'Lalitpur', 'JHN'], ['BND', 'Banda', 'JHN'], ['JLN', 'Jalaun (Orai)', 'JHN'],
  ['KNR', 'Kanpur', 'KNP'],
  ['SJP', 'Shahjahanpur', 'BRY'], ['PLB', 'Pilibhit', 'BRY'], ['BDN', 'Badaun', 'BRY'],
  ['LKN', 'Lucknow', 'LKO'], ['STP', 'Sitapur', 'LKO'], ['HRD', 'Hardoi', 'LKO'], ['RBL', 'Raebareli', 'LKO'], ['UNO', 'Unnao', 'LKO'],
]

export function buildOrg(): OrgNode[] {
  const out: OrgNode[] = [PROJECT]
  for (const [c, n] of CIRCLES) out.push({ id: 'cir_' + c.toLowerCase(), kind: 'circle', code: c, name: n, parent_id: PROJECT.id, status: 'live' })
  for (const [code, name, cir, dmas] of PILOT) {
    const ulbId = 'ulb_' + code.toLowerCase()
    out.push({ id: ulbId, kind: 'ulb', code, name, parent_id: 'cir_' + cir.toLowerCase(), status: 'live', phase: 'pilot' })
    dmas.forEach((subs, k) => {
      const i = k + 1, d = String(i).padStart(2, '0'), dmaId = `dma_${code.toLowerCase()}_${d}`
      out.push({ id: dmaId, kind: 'dma', code: `DMA-${d}`, name: `DMA-${d}`, display_name: null, parent_id: ulbId, status: 'live',
        population: 9000 + ((i * 7919) % 6000), connections: GIS_CONNECTIONS[code][k], supply_hours: 14 + (i % 7) })
      for (const L of subs) out.push({ id: `${dmaId}_${L.toLowerCase()}`, kind: 'sub_dma', code: `SDMA-${d}${L}`, name: `Sub-DMA ${i}${L}`, display_name: null, parent_id: dmaId, status: 'live' })
    })
  }
  for (const [code, name, cir] of EXPANSION)
    out.push({ id: 'ulb_' + code.toLowerCase(), kind: 'ulb', code, name, parent_id: 'cir_' + cir.toLowerCase(), status: 'onboarding', phase: 'expansion' })
  // Purnia: each zone is stored as a local body (kind ulb) shown with the project's label "Zone". No Circle, DMA or Sub-DMA.
  out.push(PROJECT_PUR)
  PURNIA_ZONES.forEach(([code, name], i) => out.push({ id: 'ulb_' + code.toLowerCase(), kind: 'ulb', code, name, parent_id: PROJECT_PUR.id, status: 'live', phase: 'pilot',
    population: 38000 + i * 5300, connections: 2100 + i * 340, supply_hours: 6 + (i % 3) }))
  return out
}
