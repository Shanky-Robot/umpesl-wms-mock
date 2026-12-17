// Master register of instrument tags and pumps (UI review Q7 and Q8, BA decision 13-12-2026; DECISIONS D-41 to D-44).
// One source that every page reads for a tag's type, unit, range, site, DMA, PLC and GIS asset, and for a pump's
// master ID and its local names. An uploaded tag sheet (Settings › SCADA set-up › Tags › Upload tag sheet) can re-map
// IDs after maker-checker approval: the approved map is kept in the mock DB (db.records.master), so "Reset demo data"
// restores the base list. Re-mapping changes IDs and labels only; received telemetry values are never edited (SEC-19).
import { getDB, persist, persistQuiet } from './db'

export interface TagRec {
  id: string; type: string; unit: string; range: string; site: string; site_id: string; ulb_id: string
  dma: string | null; dma_id: string | null; plc: string; gis: string; role?: string; aliases: string[]
  /** v1.3: where the row is in the delivered tag list; 'demo' tags exist only in the mock (Module 2 prototype sites). */
  list_ref?: string; source?: 'tag list' | 'demo'; list_conflict?: string
}
export interface PumpRec {
  id: string; name: string; site: string; ulb: string; ulb_id: string | null; dma_id: string | null
  asset_id: string | null; equipment_id: string | null; datasheet: string; aliases: string[]
}

// ── Tags ───────────────────────────────────────────────────────────────────────────────────
// SCADA sites follow the Module 2 prototype site list (TW3, OHT7, DMA3, CWR, TW7). DMA-03 inlet flow is FIT 332
// (decision Q7); FCV 330 stays the DMA-03 flow-control valve; PIT 336 / PIT 339 (twin pressure sensors) are added to
// the DMA-03 SCADA site so they exist on both sides.
const SITE: Record<string, [string, string, string | null, string]> = { // id → name, ULB, DMA, PLC
  TW3: ['TW-3 Lahargird', 'ulb_jhs', 'DMA-03', 'JHS-TW3-RTU1'], OHT7: ['OHT (Lahargird campus)', 'ulb_jhs', 'DMA-02', 'PLC / RTU 101'],
  DMA3: ['DMA-03 inlet chamber', 'ulb_jhs', 'DMA-03', 'PLC / RTU 101'], CWR: ['CWR Lahargird', 'ulb_jhs', null, 'PLC / RTU 001'],
  TW7: ['TW-7 (demo site)', 'ulb_jhs', 'DMA-01', 'JHS-TW7-RTU1'], TW4: ['TW-04 (demo site)', 'ulb_jhs', 'DMA-01', 'JHS-TW4-RTU1'],
  WTP: ['Jhansi WTP', 'ulb_jhs', null, 'JHS-WTP-PLC1'], DMA1: ['DMA-01', 'ulb_jhs', 'DMA-01', 'Not on a SCADA site yet'],
  DMA2: ['DMA-02', 'ulb_jhs', 'DMA-02', 'Not on a SCADA site yet'], DMA5: ['DMA-02 inlet', 'ulb_jhs', 'DMA-02', 'Not on a SCADA site yet'],
  DMA7: ['DMA-02 inlet', 'ulb_jhs', 'DMA-02', 'Not on a SCADA site yet'], OHT12: ['OHT-12 (demo site)', 'ulb_jhs', 'DMA-02', 'Not on a SCADA site yet'],
  CPP7: ['DMA-02 CPP', 'ulb_jhs', 'DMA-02', 'PLC / RTU 101'], OHT: ['OHT Jhansi (model tank)', 'ulb_jhs', null, 'Not on a SCADA site yet'],
  BRL2: ['DMA-02 inlet', 'ulb_brl', 'DMA-02', 'Not on a SCADA site yet'],
}
const T = (id: string, type: string, unit: string, range: string, site: string, gis = 'Not mapped yet (tag-to-GIS mapping, M2-17)', role?: string): TagRec => {
  const s = SITE[site]; const dmaNo = s[2] ? s[2].slice(4) : null
  return { id, type, unit, range, site: s[0], site_id: site, ulb_id: s[1], dma: s[2], dma_id: dmaNo ? `dma_${s[1].slice(4)}_${dmaNo}` : null, plc: s[3], gis, role, aliases: [], source: 'demo' }
}
export const BASE_TAGS: TagRec[] = [
  T('PIT 301', 'Pressure transmitter', 'm', '0–60 m · deadband 0.2', 'TW3', 'VLV-JHS-1182 / PIT 301', 'TW-3 delivery pressure'),
  T('FIT 302', 'Flow meter (EMF)', 'm³/h', '0–600 m³/h · deadband 2', 'TW3', undefined, 'TW-3 delivery flow'),
  T('FIT 302.TOT', 'Totaliser', 'm³', 'Totaliser · never edited (SEC-19)', 'TW3'),
  T('HLT 303', 'Hydrostatic level transmitter', 'm', '0–20 m · deadband 0.1', 'TW3', 'TW-JHS-0031 (host asset: tubewell)'),
  T('NTU 304', 'Turbidity analyser', 'NTU', '0–400 NTU · limit ≤ 1 NTU', 'TW3', 'TW-JHS-0031 (host asset: tubewell)'),
  T('RCA 305', 'Chlorine analyser', 'mg/L', '0–20 mg/L · allowed 0.2–1.0 mg/L', 'TW3', 'TW-JHS-0031 (host asset: tubewell)'),
  T('LIT 701', 'Level transmitter (radar)', 'm', '0–10 m', 'OHT7', 'AST-TNK-0007 (OHT-07)'),
  T('FIT 702', 'Flow meter (EMF)', 'm³/h', '0–600 m³/h', 'OHT7'), T('FIT 703', 'Flow meter (EMF)', 'm³/h', '0–600 m³/h', 'OHT7'),
  T('PIT 331', 'Pressure transmitter', 'm', '0–60 m', 'DMA3', 'AST-PT-0301', 'DMA inlet pressure'),
  T('FIT 332', 'Flow meter (EMF)', 'm³/h', '0–600 m³/h', 'DMA3', 'AST-FM-0301 · model link FCV&FM-03', 'DMA inlet flow'),
  T('FCV 330', 'Flow-control valve', '%', '0–100 % open (read only, SEC-01)', 'DMA3', 'FCV&FM-03 (model valve)', 'DMA flow-control valve'),
  T('PIT 336', 'Pressure transmitter', 'm', '0–60 m', 'DMA3', 'Model node J-368', 'DMA AZP pressure'),
  T('PIT 339', 'Pressure transmitter', 'm', '0–60 m', 'DMA3', 'Model node J-451', 'DMA CPP pressure'),
  T('RCA 333', 'Chlorine analyser', 'mg/L', '0–20 mg/L · allowed 0.2–1.0 mg/L', 'DMA3'), T('NTU 334', 'Turbidity analyser', 'NTU', '0–400 NTU', 'DMA3'),
  T('LIT 901', 'Level transmitter (radar)', 'm', '0–10 m', 'CWR'), T('FIT 902', 'Flow meter (EMF)', 'm³/h', '0–1,500 m³/h', 'CWR'), T('FIT 903', 'Flow meter (EMF)', 'm³/h', '0–1,500 m³/h', 'CWR'),
  T('PIT 701', 'Pressure transmitter', 'm', '0–60 m', 'TW7'), T('FIT 711', 'Flow meter (EMF)', 'm³/h', '0–600 m³/h', 'TW7'),
  T('PIT 112', 'Pressure transmitter', 'm', '0–60 m', 'TW4'), T('FIT 104', 'Flow meter (EMF)', 'm³/h', '0–600 m³/h', 'TW4'),
  T('NTU 101', 'Turbidity analyser', 'NTU', '0–400 NTU', 'WTP'), T('CL 101', 'Chlorine analyser', 'mg/L', '0–20 mg/L', 'WTP'), T('PH 101', 'pH analyser', 'pH', '0–14', 'WTP'),
  T('LIT 007', 'Level transmitter (radar)', 'm', '0–10 m', 'OHT7'), T('FIT 701', 'Flow meter (EMF)', 'm³/h', '0–600 m³/h', 'DMA7', undefined, 'DMA inlet flow'),
  T('PIT 207', 'Pressure transmitter', 'm', '0–60 m', 'CPP7'), T('FIT 501', 'Flow meter (EMF)', 'm³/h', '0–600 m³/h', 'DMA5', undefined, 'DMA inlet flow'),
  T('LIT 012', 'Level transmitter (radar)', 'm', '0–10 m', 'OHT12'),
  // Twin sensors of DMA-01 / DMA-02 (prompt v1.2 §10): not yet on a SCADA site page.
  T('PIT 216', 'Pressure transmitter', 'm', '0–60 m', 'DMA1', 'Model node J-206', 'DMA AZP pressure'),
  T('PIT 226', 'Pressure transmitter', 'm', '0–60 m', 'DMA2', 'Model node J-140', 'DMA AZP pressure'),
  T('FIT 210', 'Flow meter (EMF)', 'm³/h', '0–600 m³/h', 'DMA1', 'Model link FCV&FM-01', 'DMA inlet flow'),
  T('FIT 220', 'Flow meter (EMF)', 'm³/h', '0–600 m³/h', 'DMA2', 'Model link FCV&FM-02', 'DMA inlet flow'),
  T('LIT 101', 'Level transmitter (radar)', 'm', '0–20 m', 'OHT', 'Model tank OHT', 'Model tank level'),
  T('FIT 201', 'Flow meter (EMF)', 'm³/h', '0–600 m³/h', 'BRL2', undefined, 'DMA inlet flow'),
]
// The DMA-03 inlet flow tag was FIT 330 in the twin before 13-12-2026; it stays findable as an alias of FIT 332.
BASE_TAGS.find(t => t.id === 'FIT 332')!.aliases.push('FIT 330 (twin, before 13-12-2026)', 'FIT 103 (delivered I/O list, PLC / RTU 101)')
// BA prompt v1.3 §3 (D-51): the delivered tag lists of the five pilot ULBs (mock/data/tag-list.json, built by
// scripts/v13/build-master.py from 8. Tag List … and the Jhansi I/O list). Every row is in the register; a row whose tag is
// already a demo register ID in the same ULB is recorded as an ID clash on that tag; FIT 103 is the list ID of FIT 332 (above).
import TAG_LIST from './data/tag-list.json'
export interface ListRow { ulb_id: string; tag: string; desc: string; purpose: string; unit: string; unit_assumed: boolean; range: string; signals: string; site: string; site_type: string; dma: string | null; sub: string | null; plc: string; sheet: string; row: number }
export const DELIVERED_LIST = TAG_LIST as ListRow[]
const LIST_SKIP = new Set(['ulb_jhs:FIT 103'])
for (const r of DELIVERED_LIST) {
  if (LIST_SKIP.has(r.ulb_id + ':' + r.tag)) continue
  const have = BASE_TAGS.find(t => t.id === r.tag && t.ulb_id === r.ulb_id)
  const ref = `${r.sheet} row ${r.row}`
  // Same ID at another site in the list: the demo tag keeps the ID; the clash is shown (TAG_MAP.md, open point V13-F2).
  if (have) { have.list_conflict = `${r.site} · ${r.purpose || r.desc} (${ref})`; continue }
  const code = r.ulb_id.slice(4)
  BASE_TAGS.push({ id: r.tag, type: r.desc || 'Field device', unit: r.unit ? r.unit.replace(/ \(.*\)$/, '') + (r.unit_assumed ? ' (assumed)' : '') : '', range: r.range || 'Range not in the I/O list',
    site: r.site, site_id: `${code}:${r.site}`, ulb_id: r.ulb_id, dma: r.dma, dma_id: r.dma ? `dma_${code}_${r.dma.slice(4)}` : null, plc: r.plc || '—',
    gis: 'Not mapped yet (tag-to-GIS mapping, M2-17)', role: r.purpose || undefined, aliases: [], list_ref: ref, source: 'tag list' } as TagRec)
}

// v1.3 (D-51): Jhansi DMA inlet flow meters are the delivered FIT 101 / FIT 102 (FIT 332 stays the DMA-03 master ID).
// The v1.2 mock IDs of these meters, and the inlet meters of the folded DMA-05 / DMA-07, become aliases.
export const V12_TAG_ALIAS: Record<string, string> = { 'FIT 210': 'FIT 101', 'FIT 220': 'FIT 102', 'FIT 701': 'FIT 102', 'FIT 501': 'FIT 102' }
for (const [old] of Object.entries(V12_TAG_ALIAS)) { const i = BASE_TAGS.findIndex(t => t.id === old && t.ulb_id === 'ulb_jhs'); if (i >= 0) BASE_TAGS.splice(i, 1) }
for (const [id, gis, dma] of [['FIT 101', 'Model link FCV&FM-01', 'DMA-01'], ['FIT 102', 'Model link FCV&FM-02', 'DMA-02']] as const) {
  const t = BASE_TAGS.find(x => x.id === id && x.ulb_id === 'ulb_jhs'); if (!t) continue
  Object.assign(t, { role: 'DMA inlet flow', gis, dma, dma_id: 'dma_jhs_' + dma.slice(4), type: 'Flow meter (EMF)', unit: 'm³/h (assumed)' })
  t.aliases.push(...Object.entries(V12_TAG_ALIAS).filter(([, n]) => n === id).map(([o]) => `${o} (v1.2 mock ID)`))
}

// ── Pumps ──────────────────────────────────────────────────────────────────────────────────
// PMP-01 … PMP-13 are the datasheet library rows (13 pumps, 12 ULBs). Every other pump gets the next free number
// (decision Q8): the Jhansi pumps first, then the remaining pumps of the Jhansi asset registry.
const DS = 'Datasheet awaited (no electrical data received for Jhansi, 12-12-2026)'
const LIB: [string, string, string | null][] = [['PMP-01', 'Farrukhabad', 'ulb_fkb'], ['PMP-02', 'Etawah', 'ulb_etw'], ['PMP-03', 'Kanpur', null], ['PMP-04', 'Bareilly', 'ulb_brl'], ['PMP-05', 'Pilibhit', null], ['PMP-06', 'Shahjahanpur', null], ['PMP-07', 'Lakhimpur', 'ulb_lkp'], ['PMP-08', 'Sitapur', null], ['PMP-09', 'Jalaun', null], ['PMP-10', 'Jalaun', null], ['PMP-11', 'Banda', null], ['PMP-12', 'Lalitpur', null], ['PMP-13', 'Lucknow', null]]
const EQ_OF: Record<string, string> = { 'PMP-01': 'EQ-FKB-PMP-01', 'PMP-02': 'EQ-ETW-PMP-02', 'PMP-04': 'EQ-BRL-PMP-04' }
export const BASE_PUMPS: PumpRec[] = [
  ...LIB.map(([id, ulb, ulb_id]) => ({ id, name: `${ulb} pump set`, site: ulb, ulb, ulb_id, dma_id: null, asset_id: null, equipment_id: EQ_OF[id] || null, datasheet: 'Summary_ULB_Pump_Details_NRW_Electrical.xlsx · Sheet1 row ' + id.slice(4), aliases: [] })),
  { id: 'PMP-14', name: 'Pump 001 · TW-3 Lahargird', site: 'TW-3 Lahargird', ulb: 'Jhansi', ulb_id: 'ulb_jhs', dma_id: 'dma_jhs_03', asset_id: 'AST-PMP-0001', equipment_id: 'EQ-JHS-PMP-03', datasheet: DS, aliases: ['Pump 001'] },
  { id: 'PMP-15', name: 'P-1 TW-04 · TW-04 Gwalior Rd', site: 'TW-04 Gwalior Rd', ulb: 'Jhansi', ulb_id: 'ulb_jhs', dma_id: 'dma_jhs_01', asset_id: 'AST-PMP-0041', equipment_id: null, datasheet: DS, aliases: ['P-1 TW-04', 'P-1'] },
  { id: 'PMP-16', name: 'P-2 BPS-02 · BPS-2 (demo site)', site: 'BPS-2 (demo site)', ulb: 'Jhansi', ulb_id: 'ulb_jhs', dma_id: 'dma_jhs_03', asset_id: 'AST-PMP-0002', equipment_id: null, datasheet: DS, aliases: ['P-2 BPS-02'] },
  { id: 'PMP-17', name: 'HSPS-1 · Jhansi WTP high-service', site: 'Jhansi WTP', ulb: 'Jhansi', ulb_id: 'ulb_jhs', dma_id: null, asset_id: 'AST-PMP-0003', equipment_id: null, datasheet: DS, aliases: ['HSPS-1'] },
  { id: 'PMP-18', name: 'HSPS-2 · Jhansi WTP high-service', site: 'Jhansi WTP', ulb: 'Jhansi', ulb_id: 'ulb_jhs', dma_id: null, asset_id: 'AST-PMP-0004', equipment_id: null, datasheet: DS, aliases: ['HSPS-2'] },
  { id: 'PMP-19', name: 'P-1 TW-09 · TW-09 Nandanpura', site: 'TW-09 Nandanpura', ulb: 'Jhansi', ulb_id: 'ulb_jhs', dma_id: 'dma_jhs_01', asset_id: 'AST-PMP-0005', equipment_id: null, datasheet: DS, aliases: ['P-1 TW-09'] },
  { id: 'PMP-20', name: 'P-2 TW-09 · TW-09 Nandanpura', site: 'TW-09 Nandanpura', ulb: 'Jhansi', ulb_id: 'ulb_jhs', dma_id: 'dma_jhs_01', asset_id: 'AST-PMP-0006', equipment_id: null, datasheet: DS, aliases: ['P-2 TW-09'] },
  // Remaining pumps of the Jhansi asset registry (AST-PMP-0007 … 0040): PMP-21 … PMP-54.
  ...Array.from({ length: 34 }, (_, i) => { const n = i + 7; const d = 1 + (n * 7) % 3; return { id: 'PMP-' + (n + 14), name: `Pump at DMA-${String(d).padStart(2, '0')}`, site: `DMA-${String(d).padStart(2, '0')}`, ulb: 'Jhansi', ulb_id: 'ulb_jhs', dma_id: 'dma_jhs_' + String(d).padStart(2, '0'), asset_id: 'AST-PMP-' + String(n).padStart(4, '0'), equipment_id: null, datasheet: DS, aliases: [] } }),
]
BASE_PUMPS.forEach(p => { for (const a of [p.asset_id, p.equipment_id]) if (a && !p.aliases.includes(a)) p.aliases.push(a) })

// ── Approved re-mapping (from an uploaded tag sheet) ─────────────────────────────────────────
export interface MasterState { version: string; tag_map: Record<string, string>; pump_map: Record<string, string>; applied_at?: string; request?: string; rows?: number }
const seedState = (): MasterState => ({ version: 'v1 (base list, 13-12-2026)', tag_map: {}, pump_map: {} })
export function masterState(): MasterState {
  const db = getDB(); if (!db.records.master) { db.records.master = seedState() as any; persistQuiet() }
  return db.records.master as unknown as MasterState
}
let memo: { key: string; tags: TagRec[]; pumps: PumpRec[]; tagIdx: Map<string, TagRec>; pumpIdx: Map<string, PumpRec> } | null = null
function build() {
  const st = masterState(); const key = JSON.stringify(st)
  if (memo && memo.key === key) return memo
  const tags = BASE_TAGS.map(t => { const n = st.tag_map[t.id]; return n ? { ...t, id: n, aliases: [t.id, ...t.aliases] } : { ...t, aliases: [...t.aliases] } })
  const pumps = BASE_PUMPS.map(p => { const n = st.pump_map[p.id]; return n ? { ...p, id: n, aliases: [p.id, ...p.aliases] } : { ...p, aliases: [...p.aliases] } })
  const tagIdx = new Map<string, TagRec>(); for (const t of tags) { if (!tagIdx.has(t.id)) tagIdx.set(t.id, t); tagIdx.set(t.ulb_id + ':' + t.id, t); for (const a of t.aliases) tagIdx.set(a.split(' (')[0], t) }
  // Base IDs also resolve after a re-map (the base ID is the first alias), so records keyed by the base ID still find the row.
  const pumpIdx = new Map<string, PumpRec>(); for (const p of pumps) { pumpIdx.set(p.id, p); for (const a of p.aliases) if (!pumpIdx.has(a)) pumpIdx.set(a, p) }
  memo = { key, tags, pumps, tagIdx, pumpIdx }; return memo
}
export const tags = () => build().tags
export const pumps = () => build().pumps
/** Tag record for a current ID or any alias (old IDs stay findable after a re-map). */
export const tagRec = (idOrAlias: string) => build().tagIdx.get(idOrAlias)
/** Current ID of a tag given any of its IDs. Unknown tags are returned unchanged. */
export const tagId = (idOrAlias: string) => tagRec(idOrAlias)?.id ?? idOrAlias
/** The tag holding a role in a DMA, e.g. ('DMA inlet flow', 'DMA-03') → FIT 332. */
export const tagByRole = (role: string, dma?: string | null, ulb = 'ulb_jhs') => tags().find(t => t.role === role && t.ulb_id === ulb && (dma === undefined || t.dma === dma))
/** DMA inlet flow tag for a DMA code; DMAs without a registered meter follow the FIT n01 numbering. */
export const inletTag = (dmaCode: string, ulb = 'ulb_jhs') => tagByRole('DMA inlet flow', dmaCode, ulb)?.id ?? `FIT ${Number(dmaCode.slice(4))}01`
export const pumpRec = (idOrAlias: string) => build().pumpIdx.get(idOrAlias)
/** "PMP-14 · Pump 001 · TW-3 Lahargird": master ID first, local name after it. */
export const pumpLabel = (idOrAlias: string) => { const p = pumpRec(idOrAlias); return p ? `${p.id} · ${p.name}` : idOrAlias }
export const pumpByAsset = (assetId: string) => pumps().find(p => p.asset_id === assetId)
/** Replace every old tag or pump ID in a text with the current one (display only, used by the Module 2 engine pages). */
export function remapText(s: string) {
  const st = masterState(); let out = s
  for (const [a, b] of [...Object.entries(V12_TAG_ALIAS), ...Object.entries(st.tag_map)]) out = out.replace(new RegExp('(?<![\\w.])' + a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![0-9A-Za-z])', 'g'), b)
  return out
}

// ── Tag sheet upload (Settings › SCADA set-up › Tags › Upload tag sheet) ─────────────────────
export const SHEET_COLUMNS = ['tag_id', 'type', 'unit', 'range', 'site', 'dma', 'plc', 'gis_asset', 'role', 'master_pump_id', 'aliases'] as const
export type SheetRow = Record<typeof SHEET_COLUMNS[number], string>
const csvCell = (v: string) => /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
/** Template with the current master list (tags, then one row per pump with master_pump_id). */
export function templateCsv() {
  const rows: string[][] = [SHEET_COLUMNS as unknown as string[]]
  for (const t of tags()) rows.push([t.id, t.type, t.unit, t.range, t.site, t.dma || '', t.plc, t.gis, t.role || '', '', t.aliases.join('; ')])
  for (const p of pumps()) rows.push(['', 'Pump', '', '', p.site, '', '', p.asset_id || '', 'Pump', p.id, [p.name, ...p.aliases].join('; ')])
  return rows.map(r => r.map(csvCell).join(',')).join('\n')
}
/** Bundled "sample tag list v2" used by the demo control: the DMA-03 inlet meter becomes FIT 3321 and Pump 001 · TW-3
 *  becomes PMP-JHS-001. Plus one new tag, one changed range, one unmatched pump and a duplicate row for the preview. */
export const SAMPLE_V2 = [
  SHEET_COLUMNS.join(','),
  'FIT 3321,Flow meter (EMF),m³/h,0–600 m³/h,DMA-03 inlet,DMA-03,JHS-DMA3-RTU1,AST-FM-0301,DMA inlet flow,,FIT 332',
  'PIT 331,Pressure transmitter,m,0–80 m,DMA-03 inlet,DMA-03,JHS-DMA3-RTU1,AST-PT-0301,DMA inlet pressure,,',
  'PIT 340,Pressure transmitter,m,0–60 m,DMA-03 inlet,DMA-03,JHS-DMA3-RTU1,,DMA CPP pressure 2,,',
  ',Pump,,,TW-3 Lahargird,,,AST-PMP-0001,Pump,PMP-JHS-001,PMP-14; Pump 001',
  ',Pump,,,TW-15 Babina,,,AST-PMP-0099,Pump,PMP-JHS-099,Pump 015',
  'NTU 334,Turbidity analyser,NTU,0–400 NTU,DMA-03 inlet,DMA-03,JHS-DMA3-RTU1,,,,',
  'NTU 334,Turbidity analyser,NTU,0–100 NTU,DMA-03 inlet,DMA-03,JHS-DMA3-RTU1,,,,',
  // v1.8 (W-52): one row left to the type template (unit and range blank) and one with no template and no range (correction queue).
  'PIT 341,Pressure transmitter,,,DMA-03 inlet,DMA-03,JHS-DMA3-RTU1,,,,',
  'LLG 342,Leak logger,,,DMA-03 inlet,DMA-03,JHS-DMA3-RTU1,,,,',
].join('\n')
export function parseCsv(text: string): SheetRow[] {
  const lines: string[][] = []; let row: string[] = [], cell = '', q = false
  for (let i = 0; i < text.length; i++) { const c = text[i]
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') q = false; else cell += c; continue }
    if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = '' } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); lines.push(row); row = []; cell = '' } else cell += c }
  if (cell || row.length) { row.push(cell); lines.push(row) }
  const head = (lines.shift() || []).map(h => h.trim().toLowerCase().replace(/[^a-z]+/g, '_').replace(/^_|_$/g, ''))
  return lines.filter(l => l.some(x => x.trim())).map(l => Object.fromEntries(SHEET_COLUMNS.map(k => [k, (l[head.indexOf(k)] ?? '').trim()])) as SheetRow)
}
export interface SheetPreview {
  changes: { kind: 'tag' | 'pump'; what: string; from: string; to: string }[]
  added: SheetRow[]; changed: { row: SheetRow; fields: string[] }[]; unmatched: SheetRow[]; duplicates: string[]; unchanged: number
  tag_map: Record<string, string>; pump_map: Record<string, string>; rows: number
}
/** Compare an uploaded sheet with the master register. A row re-maps a tag when its aliases (or its role in the same
 *  DMA) name an existing tag under another ID; a pump row re-maps when its aliases name an existing pump. */
export function previewSheet(rows: SheetRow[]): SheetPreview {
  const out: SheetPreview = { changes: [], added: [], changed: [], unmatched: [], duplicates: [], unchanged: 0, tag_map: {}, pump_map: {}, rows: rows.length }
  const seen = new Map<string, number>()
  for (const r of rows) { const k = r.tag_id || r.master_pump_id; seen.set(k, (seen.get(k) || 0) + 1) }
  out.duplicates = [...seen].filter(([k, n]) => k && n > 1).map(([k]) => k)
  const done = new Set<string>()
  for (const r of rows) {
    const key = r.tag_id || r.master_pump_id; if (out.duplicates.includes(key)) { if (done.has(key)) continue; done.add(key) }
    const aliases = r.aliases.split(/;\s*/).filter(Boolean)
    if (r.master_pump_id) {
      const p = [r.master_pump_id, ...aliases, r.gis_asset].map(a => pumpRec(a)).find(Boolean)
      if (!p) { out.unmatched.push(r); continue }
      if (p.id !== r.master_pump_id) { out.pump_map[BASE_PUMPS.find(b => b.asset_id === p.asset_id)?.id || p.id] = r.master_pump_id; out.changes.push({ kind: 'pump', what: p.name, from: p.id, to: r.master_pump_id }) } else out.unchanged++
      continue
    }
    const cur = tagRec(r.tag_id) || aliases.map(a => tagRec(a)).find(Boolean) || (r.role ? tagByRole(r.role, r.dma || null) : undefined)
    if (!cur) { out.added.push(r); continue }
    if (cur.id !== r.tag_id) {
      const base = BASE_TAGS.find(b => b.id === cur.id || cur.aliases.includes(b.id))!.id
      out.tag_map[base] = r.tag_id; out.changes.push({ kind: 'tag', what: `${cur.dma ? cur.dma + ' ' : ''}${(cur.role || cur.type).replace(/^DMA /, '')}`, from: cur.id, to: r.tag_id }); continue
    }
    const fields = ([['unit', cur.unit], ['range', cur.range], ['plc', cur.plc]] as const).filter(([k, v]) => r[k] && r[k] !== v).map(([k]) => k)
    if (fields.length) out.changed.push({ row: r, fields }); else out.unchanged++
  }
  return out
}
/** Apply an approved sheet: called by the approval inbox when the checker approves the request (maker-checker). */
export function applyMasterMap(p: { tag_map: Record<string, string>; pump_map: Record<string, string>; version: string; request: string; rows: number }, at: string) {
  const st = masterState(); const db = getDB()
  db.records.master = { version: p.version, tag_map: { ...st.tag_map, ...p.tag_map }, pump_map: { ...st.pump_map, ...p.pump_map }, applied_at: at, request: p.request, rows: p.rows } as any
  persist()
}
