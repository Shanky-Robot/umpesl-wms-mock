// Complaints, service requests, outage notices, field faults, assets and work orders (SRS-M7, TP-25..28, TP-08/42 EXP).
// Deterministic seed; mutable state in DB.records.acw. v1.2 rows (CMP-JHS-0821 …, SR-JHS-0211 …, OUT-JHS-0044 …, FLT-JHS-0102 …,
// AST-PMP-0041 …, WO-JHS-0031 …) are reproduced; the rest is generated to the v1.2 counts (46 open complaints, 23 open requests).
import { getDB, persist, SEED_CLOCK } from '../db'
import { consumers } from './consumers'
import { istIso } from './ops'
import { meterByEui } from './ami'

const h = (s: string) => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) } x ^= x >>> 16; x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13; return (x >>> 0) / 4294967296 }
const ago = (hrs: number) => new Date(SEED_CLOCK - hrs * 3600e3).toISOString()

export interface SlaRow { category: string; subs: string[]; sla_h: number; escalate_h: number; escalate_to: string[]; photo: boolean; assignee: 'FE of DMA' | 'CR' | 'Counter' }
export const DEFAULT_SLA: SlaRow[] = [
  { category: 'No water', subs: ['Whole area', 'Single house', 'Morning supply only', 'Evening supply only'], sla_h: 24, escalate_h: 12, escalate_to: ['UA'], photo: false, assignee: 'FE of DMA' },
  { category: 'Low pressure', subs: ['Morning supply only', 'Upper floors', 'All day'], sla_h: 24, escalate_h: 12, escalate_to: ['UA'], photo: false, assignee: 'FE of DMA' },
  { category: 'Leakage', subs: ['On road', 'Service line', 'At meter', 'Valve chamber', 'Overflowing tank'], sla_h: 12, escalate_h: 6, escalate_to: ['UA'], photo: true, assignee: 'FE of DMA' },
  { category: 'Dirty water', subs: ['Muddy', 'Smell', 'Colour'], sla_h: 12, escalate_h: 6, escalate_to: ['UA', 'MG'], photo: true, assignee: 'CR' },
  { category: 'Billing', subs: ['High bill', 'Wrong reading', 'Payment not shown', 'Name or address'], sla_h: 72, escalate_h: 48, escalate_to: ['UA'], photo: false, assignee: 'Counter' },
]
export type CmpStatus = 'new' | 'assigned' | 'in_progress' | 'resolved' | 'closed'
export interface Complaint { id: string; ulb_id: string; dma_id: string; category: string; sub: string; consumer_id: string | null; connection: string | null; channel: 'App' | 'Call centre' | 'Walk-in' | 'Phone' | 'Portal'
  description: string; raised_at: string; status: CmpStatus; assignee: string | null; assignee_id: string | null; resolved_at?: string; closed_at?: string; linked: string[]; location: string; photo?: string; events: { at: string; what: string; who?: string }[] }
export interface ServiceRequest { id: string; ulb_id: string; type: string; connection: string | null; raised_at: string; step: number; steps: string[]; status: 'in_progress' | 'waiting' | 'completed' | 'rejected'; via: string; reason: string; note?: string }
export interface Outage { id: string; ulb_id: string; area_id: string; area: string; connections: number; reason: string; from: string; to: string; message_en: string; message_hi: string; channels: string[]; published: boolean; created_by: string; published_by?: string }
export interface Fault { id: string; ulb_id: string; dma_id: string; asset: string; title: string; reported_by: string; at: string; status: 'new' | 'reviewed' | 'linked'; note: string; gps: string; photo: string; linked: string[] }
export interface Asset { id: string; ulb_id: string; type: string; name: string; site: string; dma_id: string | null; installed: number; tags: string[]; condition: string | null; status: string; make?: string; rated?: string; serial?: string; gis?: string }
export interface WorkOrder { id: string; ulb_id: string; title: string; asset: string; type: 'Corrective' | 'Preventive'; assignee: string; due: string; status: 'assigned' | 'in_progress' | 'done' | 'verified' | 'rejected'; source?: string
  /** DB Baseline 1.3 work_order.scope_path (tenant/ulb/dma/sub_dma, e.g. UMP/JHS/DMA-02) split into two fields for the mock.
   *  Filled from the source record or the asset (D-47); a work order with neither is ULB-level. */
  dma_id?: string | null; sub_dma_id?: string | null
  checklist: { item: string; done: boolean }[]; evidence: { gps?: string; spares?: string; time_on_site?: string; before?: boolean; after?: boolean }; events: { at: string; what: string; who?: string }[] }
export interface AcwState { complaints: Complaint[]; sla: Record<string, SlaRow[]>; requests: ServiceRequest[]; outages: Outage[]; faults: Fault[]; assets: Asset[]; work: WorkOrder[]; sla_pending?: string }

const FE_OF: Record<string, [string, string]> = { dma_jhs_03: ['usr_fe_jhs', 'Rakesh Yadav'] }
export const feFor = (dma: string): [string, string] => FE_OF[dma] || ['usr_fe_' + dma.slice(-2), ['Amit Kumar', 'Rakesh Kumar', 'Sunil Verma', 'Pooja Pal', 'Imran Khan'][Number(dma.slice(-2)) % 5]]

function seedComplaints(): Complaint[] {
  const cons = consumers(); const byNo = (n: string) => cons.find(c => c.consumer_no === n)
  const C = (o: Partial<Complaint> & Pick<Complaint, 'id' | 'dma_id' | 'category' | 'sub' | 'channel' | 'raised_at' | 'status'>): Complaint => {
    const c = o.connection ? byNo(o.connection) : null; const [fid, fname] = feFor(o.dma_id)
    return { ulb_id: 'ulb_jhs', consumer_id: c?.id || null, connection: o.connection ?? null, description: '', assignee: o.status === 'new' ? null : fname, assignee_id: o.status === 'new' ? null : fid, linked: [], location: '25.45, 78.57', events: [], ...o }
  }
  const out: Complaint[] = [
    C({ id: 'CMP-JHS-0821', dma_id: 'dma_jhs_03', category: 'No water', sub: 'Whole area', connection: 'JHS/03/004512', channel: 'App', raised_at: istIso(2026, 12, 9, 6, 52), status: 'in_progress', description: 'No water since morning. Tap dry.', linked: ['ALM-JHS-2301', 'LE-JHS-0412'], location: '25.4512, 78.5698', photo: 'Tap dry 06:51',
      events: [{ at: istIso(2026, 12, 9, 6, 52), what: 'Raised in app', who: 'Consumer' }, { at: istIso(2026, 12, 9, 6, 55), what: 'Auto-linked to burst LE-JHS-0412 (same sub-DMA)' }, { at: istIso(2026, 12, 9, 7, 5), what: 'Assigned', who: 'Amit Verma (CR)' }, { at: istIso(2026, 12, 9, 9, 30), what: 'Update: valves closed; supply after repair, ETA 14:00', who: 'Rakesh Yadav (FE)' }] }),
    C({ id: 'CMP-JHS-0819', dma_id: 'dma_jhs_03', category: 'Low pressure', sub: 'Morning supply only', connection: 'JHS/03/004513', channel: 'Call centre', raised_at: istIso(2026, 12, 9, 6, 10), status: 'assigned', description: 'Pressure too low to reach first floor.' }),
    C({ id: 'CMP-JHS-0790', dma_id: 'dma_jhs_02', category: 'Leakage', sub: 'On road', connection: null, channel: 'Portal', raised_at: istIso(2026, 12, 5, 11, 40), status: 'in_progress', description: 'Water leaking on road near lane 4.', linked: ['LE-JHS-0404'] }),
    C({ id: 'CMP-JHS-0788', dma_id: 'dma_jhs_02', category: 'Dirty water', sub: 'Muddy', connection: cons.find(c => c.dma_id === 'dma_jhs_02')?.consumer_no || null, channel: 'App', raised_at: istIso(2026, 12, 5, 9, 12), status: 'resolved', resolved_at: istIso(2026, 12, 5, 16, 0), description: 'Muddy water after supply restart.' }),
    C({ id: 'CMP-JHS-0781', dma_id: 'dma_jhs_02', category: 'Billing', sub: 'High bill', connection: 'JHS/02/007781', channel: 'Walk-in', raised_at: istIso(2026, 12, 4, 15, 30), status: 'closed', resolved_at: istIso(2026, 12, 5, 11, 0), closed_at: istIso(2026, 12, 6, 11, 0), description: 'Bill higher than usual; meter faulty.' }),
  ]
  const cats = DEFAULT_SLA.map(s => s.category); const ch: Complaint['channel'][] = ['App', 'Call centre', 'Walk-in', 'Phone', 'App', 'Portal']
  let open = out.filter(c => !['resolved', 'closed'].includes(c.status)).length
  const taken = new Set(out.map(c => c.id)); let nid = 818 // generated ids skip the hand-written ones (no duplicate keys)
  for (let i = 0; out.length < 140; i++) {
    while (taken.has('CMP-JHS-' + String(nid).padStart(4, '0'))) nid--
    const gid = 'CMP-JHS-' + String(nid--).padStart(4, '0')
    const dma = 'dma_jhs_' + String(1 + (i * 7) % 3).padStart(2, '0'); const cat = cats[i % 5 === 4 ? 4 : i % 4]; const sla = DEFAULT_SLA.find(s => s.category === cat)!
    const isOpen = open < 46 && i % 3 !== 2; const hrs = isOpen ? (i % 9 === 0 ? sla.sla_h + 3 + i % 11 : 1 + (i * 5) % Math.max(2, sla.sla_h - 2)) : 20 + i * 2.3
    const st: CmpStatus = isOpen ? (['new', 'assigned', 'in_progress'] as CmpStatus[])[i % 3] : i % 2 ? 'closed' : 'resolved'
    const c = cons.filter(x => x.dma_id === dma)[i % 20]; const raised = ago(hrs + h('m' + i) * 0.95)
    out.push(C({ id: gid, dma_id: dma, category: cat, sub: sla.subs[i % sla.subs.length], connection: i % 7 === 0 ? null : c?.consumer_no || null, channel: ch[i % ch.length], raised_at: raised, status: st,
      resolved_at: isOpen ? undefined : new Date(Date.parse(raised) + (sla.sla_h * (0.3 + h('r' + i) * (i % 6 === 0 ? 1.4 : 0.8))) * 3600e3).toISOString(), closed_at: st === 'closed' ? new Date(Date.parse(raised) + (sla.sla_h + 24) * 3600e3).toISOString() : undefined, description: `${cat} – ${sla.subs[i % sla.subs.length].toLowerCase()}.` }))
    if (isOpen) open++
  }
  // Bareilly sample for isolation checks
  out.push(C({ id: 'CMP-BRL-0233', ulb_id: 'ulb_brl', dma_id: 'dma_brl_02', category: 'No water', sub: 'Whole area', connection: null, channel: 'Call centre', raised_at: ago(3), status: 'assigned', description: 'No supply in Civil Lines.' }))
  return out
}
function seedAssets(): Asset[] {
  const A = (o: Partial<Asset> & Pick<Asset, 'id' | 'type' | 'name' | 'site' | 'installed'>): Asset => ({ ulb_id: 'ulb_jhs', dma_id: null, tags: [], condition: null, status: 'In service', ...o })
  const out: Asset[] = [
    A({ id: 'AST-PMP-0041', type: 'Pump', name: 'P-1 · 30 kW VT', site: 'TW-04 Gwalior Rd', dma_id: 'dma_jhs_01', installed: 2021, tags: ['RUN 104', 'FIT 104', 'PIT 112', 'KW 104'], condition: 'Good', make: 'KSB · UPA 200-30', rated: '30 kW · 120 m³/h @ 62 m', serial: 'KSB-21-88410', gis: 'N-04-112' }),
    A({ id: 'AST-PMP-0001', type: 'Pump', name: 'Pump 001 · TW-3', site: 'TW-3 Lahargird', dma_id: 'dma_jhs_03', installed: 2024, tags: ['Pump 001.RUN', 'Pump 001.IR', 'FIT 302', 'PIT 301', 'HLT 303'], condition: 'Good', make: 'Kirloskar · KDS 1040', rated: '37 kW · 420 m³/h @ 20 m', serial: 'KBL-24-10233', gis: 'N-03-001' }),
    A({ id: 'AST-PMP-0002', type: 'Pump', name: 'P-2 · 45 kW VT', site: 'BPS-2 (demo site)', dma_id: 'dma_jhs_03', installed: 2018, tags: [], condition: 'Fair', make: 'KSB · UPA 250-45', rated: '45 kW' }),
    A({ id: 'AST-PMP-0003', type: 'Pump', name: 'HSPS-1 · 110 kW', site: 'Jhansi WTP', dma_id: null, installed: 2016, tags: [], condition: 'Good', rated: '110 kW' }),
    A({ id: 'AST-PMP-0004', type: 'Pump', name: 'HSPS-2 · 110 kW', site: 'Jhansi WTP', dma_id: null, installed: 2016, tags: [], condition: 'Good', rated: '110 kW' }),
    A({ id: 'AST-PMP-0005', type: 'Pump', name: 'P-1 · 37 kW', site: 'TW-09 Nandanpura', dma_id: 'dma_jhs_01', installed: 2020, tags: [], condition: 'Good', rated: '37 kW' }),
    A({ id: 'AST-PMP-0006', type: 'Pump', name: 'P-2 · 37 kW', site: 'TW-09 Nandanpura', dma_id: 'dma_jhs_01', installed: 2020, tags: [], condition: 'Fair', rated: '37 kW' }),
    A({ id: 'AST-TNK-0007', type: 'Tank (OHT)', name: 'OHT-07 · 1,500 kL', site: 'OHT (Lahargird campus)', dma_id: 'dma_jhs_02', installed: 2019, tags: ['LIT 007', 'FIT 007'], condition: 'Fair', rated: '1,500 kL · 18 m staging' }),
    A({ id: 'AST-VLV-3118', type: 'Valve', name: 'V-03-0118 · DN 150', site: 'DMA-03', dma_id: 'dma_jhs_03', installed: 2012, status: 'Closed', gis: 'V-03-0118' }),
    A({ id: 'AST-PLC-0012', type: 'PLC panel', name: 'RTU-004', site: 'OHT (Lahargird campus)', dma_id: 'dma_jhs_02', installed: 2025, tags: Array.from({ length: 38 }, (_, i) => `IO-004-${String(i + 1).padStart(2, '0')}`), condition: 'Good', make: 'Siemens S7-1200' }),
    A({ id: 'AST-FM-0301', type: 'Flow meter', name: 'FIT 332 · EMF DN 300', site: 'DMA-03 inlet', dma_id: 'dma_jhs_03', installed: 2025, tags: ['FIT 332'], condition: 'Calibration due', make: 'Endress+Hauser Promag 10W' }),
    A({ id: 'AST-PT-0301', type: 'Pressure transmitter', name: 'PIT 331', site: 'DMA-03 inlet', dma_id: 'dma_jhs_03', installed: 2025, tags: ['PIT 331'], condition: 'Good' }),
  ]
  const types: [string, string, number][] = [['Pump', 'PMP', 40], ['Valve', 'VLV', 300], ['Tank (OHT)', 'TNK', 14], ['Flow meter', 'FM', 30], ['Pressure transmitter', 'PT', 30], ['PLC panel', 'PLC', 20], ['Tubewell', 'TW', 26], ['Pipe segment', 'PIP', 400]]
  for (const [t, code, n] of types) for (let i = 1; i <= n; i++) {
    const id = `AST-${code}-${String(i + 5000).slice(1)}`; if (out.some(a => a.id === id)) continue; const d = 1 + (i * 7) % 3; const dma = 'dma_jhs_' + String(d).padStart(2, '0')
    out.push(A({ id, type: t, name: t === 'Valve' ? `V-${String(d).padStart(2, '0')}-${String(100 + i).padStart(4, '0')} · DN ${[100, 150, 200, 300][i % 4]}` : t === 'Pipe segment' ? `P-${String(d).padStart(2, '0')}-${100 + i} · DI DN ${[100, 150, 200][i % 3]}` : `${t} ${i}`,
      site: `DMA-${String(d).padStart(2, '0')}`, dma_id: dma, installed: 2005 + (i * 3) % 21, tags: ['Pump', 'Flow meter', 'Pressure transmitter', 'PLC panel', 'Tank (OHT)'].includes(t) ? [`${t === 'Pump' ? 'RUN' : t === 'Flow meter' ? 'FIT' : t === 'Tank (OHT)' ? 'LIT' : 'PIT'} ${d}${i % 10}`] : [],
      condition: ['Pump', 'Tubewell', 'Tank (OHT)'].includes(t) ? ['Good', 'Fair', 'Poor'][i % 3] : null, status: t === 'Valve' && i % 9 === 0 ? 'Closed' : 'In service' }))
  }
  return out
}
function seedWork(): WorkOrder[] {
  const W = (o: Partial<WorkOrder> & Pick<WorkOrder, 'id' | 'title' | 'asset' | 'type' | 'assignee' | 'due' | 'status'>): WorkOrder => ({ ulb_id: 'ulb_jhs', checklist: [], evidence: {}, events: [], ...o })
  const out: WorkOrder[] = [
    W({ id: 'WO-JHS-0031', title: 'Repair burst main', asset: 'P-03-118', type: 'Corrective', assignee: 'Rakesh Yadav', due: '2026-12-09', status: 'in_progress', source: 'LE-JHS-0412', checklist: [{ item: 'Area barricaded', done: true }, { item: 'Valves isolated', done: true }, { item: 'Joint replaced', done: false }, { item: 'Pressure test', done: false }, { item: 'Road restored', done: false }] }),
    W({ id: 'WO-JHS-0030', title: 'Replace meter display', asset: 'Meter 70B3D5E75E01A410', type: 'Corrective', assignee: 'Rakesh Yadav', due: '2026-12-09', status: 'assigned', source: 'FLT-JHS-0101', checklist: [{ item: 'Old meter read', done: false }, { item: 'New display fitted', done: false }, { item: 'Reading photo', done: false }] }),
    W({ id: 'WO-JHS-0024', title: 'Pump P-1 quarterly check', asset: 'AST-PMP-0041', type: 'Preventive', assignee: 'Rakesh Kumar', due: '2026-12-05', status: 'done', checklist: ['Vibration within limit', 'Gland leakage none', 'Panel tightness', 'Insulation resistance > 2 MΩ', 'Area clean'].map(item => ({ item, done: true })),
      evidence: { gps: 'At site (6 m)', spares: 'Gland packing × 1', time_on_site: '1 h 20 min', before: true, after: true }, events: [{ at: istIso(2026, 12, 5, 11, 40), what: 'Marked done', who: 'Rakesh Kumar (FE)' }] }),
  ]
  const gen = Array.from({ length: 18 }, (_, k) => 29 - k).filter(n => n !== 24); for (let i = 0; i < 15; i++) out.push(W({ id: 'WO-JHS-' + String(gen[i]).padStart(4, '0'), title: ['Valve exercise', 'Leak repair', 'Chamber cleaning', 'Meter replacement', 'Panel inspection'][i % 5], asset: `V-${String(1 + i % 3).padStart(2, '0')}-${String(120 + i).padStart(4, '0')}`, type: i % 2 ? 'Preventive' : 'Corrective', assignee: ['Amit Kumar', 'Rakesh Kumar', 'Sunil Verma'][i % 3], due: `2026-12-${String(10 + (i % 15)).padStart(2, '0')}`, status: i % 4 === 0 ? 'in_progress' : 'assigned', checklist: [{ item: 'On site', done: false }, { item: 'Work done', done: false }, { item: 'Photo after', done: false }] }))
  return out
}
/** Second demo project (zones only): illustrative complaints. */
function purniaComplaints(): Complaint[] {
  const C = (n: number, z: string, cat: string, h: number, st: CmpStatus): Complaint => ({ id: 'CMP-PUR-' + String(n).padStart(4, '0'), ulb_id: z, dma_id: z, category: cat, sub: '—', consumer_id: null, connection: null, channel: (['App', 'Call centre', 'Walk-in'] as const)[n % 3],
    description: cat + ' reported in ' + z.replace('ulb_pz', 'Zone '), raised_at: ago(h), status: st, assignee: st === 'new' ? null : 'Zone operator', assignee_id: null, linked: [], location: z.replace('ulb_pz', 'Zone '), events: [{ at: ago(h), what: 'Raised' }] })
  return [C(41, 'ulb_pz2', 'No water', 5, 'assigned'), C(42, 'ulb_pz2', 'Low pressure', 9, 'new'), C(43, 'ulb_pz5', 'Leakage', 14, 'in_progress'), C(44, 'ulb_pz1', 'Dirty water', 20, 'new'), C(45, 'ulb_pz4', 'Billing', 30, 'resolved')]
}
export function acw(): AcwState {
  const db = getDB(); let s = db.records.acw as unknown as AcwState
  if (!s) {
    const ulbs = ['ulb_jhs', 'ulb_brl', 'ulb_lkp', 'ulb_fkb', 'ulb_etw']
    s = { complaints: [...seedComplaints(), ...purniaComplaints()], sla: Object.fromEntries(ulbs.map(u => [u, structuredClone(DEFAULT_SLA)])),
      requests: [
        { id: 'SR-JHS-0211', ulb_id: 'ulb_jhs', type: 'Meter shifting', connection: 'JHS/03/004633', raised_at: istIso(2026, 12, 7, 10, 0), step: 1, steps: ['Received', 'Site visit', 'Approval', 'Done'], status: 'in_progress', via: 'Consumer app', reason: 'House extension' },
        { id: 'SR-JHS-0208', ulb_id: 'ulb_jhs', type: 'Name change', connection: 'JHS/02/002240', raised_at: istIso(2026, 12, 5, 12, 0), step: 1, steps: ['Received', 'Documents check', 'Approval', 'Done'], status: 'waiting', via: 'Walk-in', reason: 'Property sold', note: 'Sale deed copy missing' },
        { id: 'SR-JHS-0199', ulb_id: 'ulb_jhs', type: 'New connection', connection: null, raised_at: istIso(2026, 12, 1, 11, 0), step: 3, steps: ['Received', 'Site visit', 'Approved', 'Done'], status: 'completed', via: 'Walk-in', reason: 'New house' },
        ...Array.from({ length: 24 }, (_, i): ServiceRequest => ({ id: 'SR-JHS-' + String(207 - i - (207 - i <= 199 ? 1 : 0)).padStart(4, '0') /* skip 0199, a fixed row above */, ulb_id: 'ulb_jhs', type: ['New connection', 'Meter shifting', 'Name change', 'Disconnection', 'Reconnection', 'Meter testing'][i % 6], connection: i % 6 === 0 ? null : `JHS/${String(1 + i % 15).padStart(2, '0')}/00${4600 + i}`,
          raised_at: ago(12 + i * 9), step: i % 3, steps: ['Received', i % 2 ? 'Site visit' : 'Documents check', 'Approval', 'Done'], status: i < 21 ? (i % 4 === 1 ? 'waiting' : 'in_progress') : 'completed', via: ['Consumer app', 'Walk-in', 'Portal'][i % 3], reason: '—' })),
      ],
      outages: [
        { id: 'OUT-JHS-0044', ulb_id: 'ulb_jhs', area_id: 'dma_jhs_03_a', area: 'SDMA-03A North', connections: 214, reason: 'Repair of burst main', from: istIso(2026, 12, 9, 9, 30), to: istIso(2026, 12, 9, 20, 0), message_en: 'Supply off till 20:00 for repair of a burst main.', message_hi: 'मुख्य पाइप की मरम्मत के कारण 20:00 तक पानी आपूर्ति बाधित।', channels: ['App', 'SMS'], published: true, created_by: 'Amit Verma', published_by: 'Sanjay Tiwari' },
        { id: 'OUT-JHS-0043', ulb_id: 'ulb_jhs', area_id: 'dma_jhs_02', area: 'DMA-02', connections: 331, reason: 'Valve replacement', from: istIso(2026, 12, 10, 10, 0), to: istIso(2026, 12, 10, 13, 0), message_en: 'Supply off 10:00–13:00 for valve replacement.', message_hi: 'वाल्व बदलने हेतु 10:00–13:00 पानी आपूर्ति बंद।', channels: ['App'], published: true, created_by: 'Amit Verma', published_by: 'Sanjay Tiwari' },
        { id: 'OUT-JHS-0041', ulb_id: 'ulb_jhs', area_id: 'dma_jhs_02', area: 'DMA-02', connections: 298, reason: 'Tank cleaning', from: istIso(2026, 12, 2, 8, 0), to: istIso(2026, 12, 2, 11, 0), message_en: 'Supply off 08:00–11:00 for OHT-07 cleaning.', message_hi: 'टंकी सफाई हेतु 08:00–11:00 आपूर्ति बंद।', channels: ['App'], published: true, created_by: 'Amit Verma', published_by: 'Sanjay Tiwari' },
      ],
      faults: [
        { id: 'FLT-JHS-0102', ulb_id: 'ulb_jhs', dma_id: 'dma_jhs_03', asset: 'Pipe P-03-118', title: 'P-03-118 burst', reported_by: 'Rakesh Yadav', at: istIso(2026, 12, 8, 7, 5), status: 'new', note: 'Road flooded near Sipri chowk; main burst', gps: '25.4510, 78.5699 ± 5 m', photo: 'Burst photo · 07:04', linked: [] },
        { id: 'FLT-JHS-0101', ulb_id: 'ulb_jhs', dma_id: 'dma_jhs_03', asset: 'Meter 70B3D5E75E01A410', title: 'Meter A410 display blank', reported_by: 'Rakesh Yadav', at: istIso(2026, 12, 8, 10, 40), status: 'linked', note: 'Display blank, no reading since 05-12', gps: '25.4515, 78.5702 ± 4 m', photo: 'Meter photo · 10:39', linked: ['WO-JHS-0030'] },
        { id: 'FLT-JHS-0098', ulb_id: 'ulb_jhs', dma_id: 'dma_jhs_02', asset: 'Valve V-05-0240', title: 'V-05-0240 gland leak', reported_by: 'Sunil Verma', at: istIso(2026, 12, 7, 16, 20), status: 'reviewed', note: 'Gland leaking, chamber full', gps: '25.4471, 78.5644 ± 6 m', photo: 'Chamber photo · 16:18', linked: [] },
        { id: 'FLT-JHS-0097', ulb_id: 'ulb_jhs', dma_id: 'dma_jhs_01', asset: 'OHT-09 Prem Nagar', title: 'OHT-09 ladder corroded', reported_by: 'Pooja Pal', at: istIso(2026, 12, 7, 9, 0), status: 'new', note: 'Safety risk', gps: '25.4430, 78.5801 ± 8 m', photo: 'Ladder photo', linked: [] },
        { id: 'FLT-JHS-0095', ulb_id: 'ulb_jhs', dma_id: 'dma_jhs_02', asset: 'Valve V-10-0133', title: 'Valve chamber cover missing', reported_by: 'Amit Kumar', at: istIso(2026, 12, 6, 12, 30), status: 'new', note: 'Open chamber on road', gps: '25.4602, 78.5711 ± 5 m', photo: 'Chamber photo', linked: [] },
      ],
      assets: seedAssets(), work: seedWork() }
    for (const w of s.work) Object.assign(w, woDma(s, w.asset, w.source))
    db.records.acw = s as any; persist()
  }
  return s
}
/** DMA of a work order (UI review Q5, D-47): a corrective work order inherits the DMA of its complaint, fault or loss
 *  event; otherwise the DMA comes from its asset, pipe (P-dd-…), valve (V-dd-…) or meter. */
export function woDma(s: Pick<AcwState, 'complaints' | 'faults' | 'assets'>, asset: string, source?: string): { dma_id: string | null; sub_dma_id: string | null } {
  if (source) {
    const c = s.complaints.find(x => x.id === source); if (c) return { dma_id: c.dma_id, sub_dma_id: (c as any).sub_dma_id ?? null }
    const f = s.faults.find(x => x.id === source); if (f) return { dma_id: f.dma_id, sub_dma_id: null }
    const le = (getDB().records.ops as any)?.loss?.find((x: any) => x.id === source); if (le) return { dma_id: le.dma_id, sub_dma_id: null }
  }
  const a = s.assets.find(x => x.id === asset); if (a) return { dma_id: a.dma_id, sub_dma_id: null }
  const m = /^(?:Pipe |Valve )?[PV]-(\d{2})-/.exec(asset); if (m) return { dma_id: 'dma_jhs_' + m[1], sub_dma_id: null }
  const eui = /^Meter ([0-9A-F]{16})$/.exec(asset); if (eui) { const m = meterByEui(eui[1]); if (m) return { dma_id: m.dma_id, sub_dma_id: m.sub_dma_id } }
  return { dma_id: null, sub_dma_id: null }
}
export function slaOf(c: Complaint, ms: number) {
  const row = (acw().sla[c.ulb_id] || DEFAULT_SLA).find(s => s.category === c.category) || DEFAULT_SLA[0]
  const end = c.resolved_at ? Date.parse(c.resolved_at) : ms; const used = (end - Date.parse(c.raised_at)) / 3600e3; const left = row.sla_h - used
  return { sla_h: row.sla_h, left_h: +left.toFixed(1), met: c.resolved_at ? left >= 0 : null, over: left < 0, escalate_h: row.escalate_h, escalate_to: row.escalate_to, escalated: !c.resolved_at && used >= row.escalate_h }
}
