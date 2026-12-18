// Dashboards, reports, exports, open API, system health, energy (SRS-M8, EN). Headline figures that no module computes
// (supply MLD, supply hours, energy, data health for the other ULBs) are the v1.2 values; live counts come from the module stores.
import { getDB, persist, SEED_CLOCK } from '../db'
import { istIso } from './ops'

export const ULB_HEAD: Record<string, { name: string; mld: number; planned: number; hours: number; kwh_m3: number; data_pct: number; nrw: number; alarms: number; complaints: number }> = {
  ulb_jhs: { name: 'Jhansi', mld: 42.6, planned: 45.0, hours: 17.5, kwh_m3: 0.34, data_pct: 93, nrw: 28.4, alarms: 7, complaints: 46 },
  ulb_brl: { name: 'Bareilly', mld: 36.1, planned: 40.0, hours: 16.0, kwh_m3: 0.41, data_pct: 88, nrw: 30.1, alarms: 11, complaints: 58 },
  ulb_etw: { name: 'Etawah', mld: 14.2, planned: 15.0, hours: 19.0, kwh_m3: 0.33, data_pct: 97, nrw: 24.6, alarms: 2, complaints: 21 },
  ulb_fkb: { name: 'Farrukhabad', mld: 12.8, planned: 14.0, hours: 15.4, kwh_m3: 0.38, data_pct: 95, nrw: 22.0, alarms: 4, complaints: 19 },
  ulb_lkp: { name: 'Lakhimpur', mld: 12.7, planned: 13.5, hours: 16.9, kwh_m3: 0.35, data_pct: 98, nrw: 19.2, alarms: 1, complaints: 18 },
  // Purnia (second demo project, zones only; illustrative figures)
  ulb_pz1: { name: 'Zone 1 Central', mld: 6.2, planned: 7.0, hours: 7.5, kwh_m3: 0.29, data_pct: 91, nrw: 31.0, alarms: 2, complaints: 9 },
  ulb_pz2: { name: 'Zone 2 North', mld: 4.8, planned: 5.5, hours: 6.0, kwh_m3: 0.31, data_pct: 87, nrw: 33.5, alarms: 3, complaints: 12 },
  ulb_pz3: { name: 'Zone 3 East', mld: 3.9, planned: 4.2, hours: 8.0, kwh_m3: 0.27, data_pct: 95, nrw: 27.8, alarms: 0, complaints: 5 },
  ulb_pz4: { name: 'Zone 4 South', mld: 4.1, planned: 4.5, hours: 6.5, kwh_m3: 0.30, data_pct: 89, nrw: 29.4, alarms: 1, complaints: 7 },
  ulb_pz5: { name: 'Zone 5 West', mld: 3.3, planned: 4.0, hours: 5.5, kwh_m3: 0.33, data_pct: 82, nrw: 35.2, alarms: 2, complaints: 11 },
  ulb_pz6: { name: 'Zone 6 Station Road', mld: 2.7, planned: 3.0, hours: 7.0, kwh_m3: 0.28, data_pct: 93, nrw: 26.1, alarms: 0, complaints: 4 },
  ulb_pz7: { name: 'Zone 7 Riverside', mld: 2.2, planned: 2.5, hours: 6.0, kwh_m3: 0.32, data_pct: 90, nrw: 30.7, alarms: 1, complaints: 6 },
}
// BA analytics prompt v1.7 §7 (D-164): the report library holds the prompt's 10 templates plus the two kept from step 7b
// (monthly NRW, water quality). Codes stay stable (runs and tests use them). UPJN formats are not supplied yet (placeholder:
// "Run now" refused, the preview shows the proposed layout). EXP rows run only where Phase 1 Expansion is on.
export const REPORTS: { code: string; name: string; category: string; schedule: string; latest: string | null; status: string; preview: string; nrw?: boolean; phase: 'MVP' | 'EXP'; reqs: string; sa_only?: boolean; doc: boolean }[] = [
  { code: 'RPT-01', name: 'Daily operational report', category: 'Operations', schedule: 'Daily 07:00', latest: '2026-12-08', status: 'ready', preview: 'web-m8-13', phase: 'MVP', reqs: 'M8-05 TP-11', doc: true },
  { code: 'RPT-08', name: 'Weekly O&M report', category: 'Operations', schedule: 'Weekly Mon 07:00', latest: '2026-12-08', status: 'ready', preview: 'web-m8-13', phase: 'MVP', reqs: 'M8-05 M7-13', doc: true },
  { code: 'RPT-02', name: 'Monthly NRW / water balance', category: 'NRW', schedule: 'Monthly 5th', latest: '2026-12-05', status: 'ready', preview: 'web-m8-14', nrw: true, phase: 'MVP', reqs: 'M5-07 M8-05', doc: true },
  { code: 'RPT-03', name: 'Monthly water audit', category: 'NRW', schedule: 'Monthly 5th', latest: '2026-12-05', status: 'draft', preview: 'web-m8-15', nrw: true, phase: 'MVP', reqs: 'M5-02 M5-07 F-01 F-08', doc: true },
  { code: 'RPT-04', name: 'Complaint report', category: 'Service', schedule: 'Weekly Mon', latest: '2026-12-08', status: 'ready', preview: 'web-m8-16', phase: 'MVP', reqs: 'M7-04 F-44', doc: true },
  { code: 'RPT-05', name: 'Water quality (IS 10500)', category: 'Quality', schedule: 'Daily', latest: '2026-12-08', status: 'ready', preview: 'web-m8-17', phase: 'MVP', reqs: 'TP-34', doc: true },
  { code: 'RPT-06', name: 'Monthly progress (UPJN)', category: 'Management', schedule: 'Monthly', latest: null, status: 'placeholder', preview: 'web-m8-18', nrw: true, phase: 'MVP', reqs: 'M8-05', doc: true },
  { code: 'RPT-09', name: 'Quarterly performance (UPJN)', category: 'Management', schedule: 'Quarterly', latest: null, status: 'placeholder', preview: 'web-m8-18', nrw: true, phase: 'MVP', reqs: 'M8-05', doc: true },
  { code: 'RPT-07', name: 'Energy audit', category: 'Energy', schedule: 'Monthly', latest: null, status: 'expansion', preview: 'web-m8-19', phase: 'EXP', reqs: 'EN-08 F-39 F-40', doc: true },
  { code: 'RPT-10', name: 'Map / GIS report', category: 'Network', schedule: 'On request', latest: null, status: 'expansion', preview: 'web-m8-14', phase: 'EXP', reqs: 'TP-10 TP-51', doc: true },
  { code: 'RPT-11', name: 'Billing summary', category: 'Billing', schedule: 'Monthly', latest: null, status: 'expansion', preview: 'web-m8-14', phase: 'EXP', reqs: 'M8-12 F-43', doc: true },
  { code: 'RPT-12', name: 'Full data export (Super Admin)', category: 'Data', schedule: 'On request', latest: '2026-12-01', status: 'ready', preview: 'web-m8-05', phase: 'MVP', reqs: 'M8-07 TP-47', sa_only: true, doc: false },
]
export interface Run { id: string; ulb_id: string; code: string; name: string; period: string; started: string; by: string; file: string | null; status: 'done' | 'running' | 'failed'; note?: string }
export interface Export { id: string; ulb_id: string; source: string; rows: number; format: 'XLSX' | 'CSV' | 'ZIP'; requested: string; by_id: string; status: 'ready' | 'running' | 'failed'; ready_at: string; masked: boolean; full?: boolean }
export interface ApiClient { id: string; name: string; scope: string; rate: number; key_last4: string; status: 'active' | 'revoked'; created: string }
export interface PortalItem { id: string; ulb_id: string; title: string; type: 'Announcement' | 'Approved values'; lang: string; publish: string | null; status: 'published' | 'draft' | 'pending'; body_en: string; body_hi: string }
export interface DapState { runs: Run[]; exports: Export[]; clients: ApiClient[]; calls: { at: string; client: string; endpoint: string; code: number; ms: number | null }[]; portal: PortalItem[] }

export function dap(): DapState {
  const db = getDB(); let s = db.records.dap as unknown as DapState
  if (!s) {
    const runs: Run[] = [
      { id: 'RUN-11820', ulb_id: 'ulb_jhs', code: 'RPT-01', name: 'Daily supply', period: '07-12-2026', started: istIso(2026, 12, 8, 7, 0), by: 'Schedule', file: 'PDF · 412 KB', status: 'done' },
      { id: 'RUN-11815', ulb_id: 'ulb_jhs', code: 'RPT-04', name: 'Complaints', period: '01–07 Dec', started: istIso(2026, 12, 8, 7, 5), by: 'Schedule', file: 'XLSX · 88 KB', status: 'done' },
      { id: 'RUN-11790', ulb_id: 'ulb_jhs', code: 'RPT-02', name: 'NRW', period: 'Nov 2026', started: istIso(2026, 12, 5, 9, 0), by: 'Ravi Sharma', file: 'PDF · 1.2 MB', status: 'done' },
      { id: 'RUN-11788', ulb_id: 'ulb_jhs', code: 'RPT-05', name: 'Water quality', period: '04-12-2026', started: istIso(2026, 12, 5, 7, 0), by: 'Schedule', file: null, status: 'failed', note: 'No analyser data' },
    ]
    for (let d = 7; d >= 1; d--) if (d !== 7) runs.push({ id: 'RUN-' + (11700 + d * 10), ulb_id: 'ulb_jhs', code: 'RPT-01', name: 'Daily supply', period: `0${d - 1 || 1}-12-2026`, started: istIso(2026, 12, d, 7, 0), by: 'Schedule', file: 'PDF · 40' + d + ' KB', status: 'done' })
    s = { runs,
      exports: [
        { id: 'EXP-JHS-0391', ulb_id: 'ulb_jhs', source: 'Consumers (DMA-03)', rows: 612, format: 'XLSX', requested: istIso(2026, 12, 8, 15, 12), by_id: 'usr_ua_jhs', status: 'ready', ready_at: istIso(2026, 12, 8, 15, 13), masked: false },
        { id: 'EXP-JHS-0390', ulb_id: 'ulb_jhs', source: 'Meter readings, Nov', rows: 48120, format: 'CSV', requested: new Date(SEED_CLOCK - 6 * 60e3).toISOString(), by_id: 'usr_ua_jhs', status: 'running', ready_at: new Date(SEED_CLOCK + 4 * 60e3).toISOString(), masked: false },
        { id: 'EXP-JHS-0372', ulb_id: 'ulb_jhs', source: 'Full ULB export (SA) · all tables', rows: 1284310, format: 'ZIP', requested: istIso(2026, 12, 1, 22, 0), by_id: 'usr_sa', status: 'ready', ready_at: istIso(2026, 12, 1, 23, 40), masked: false, full: true },
      ],
      clients: [
        { id: 'cli_upjn', name: 'UPJN dashboard', scope: 'ULB KPIs (all)', rate: 60, key_last4: '8a21', status: 'active', created: '2026-10-02' },
        { id: 'cli_iccc', name: 'Smart City ICCC Jhansi', scope: 'Jhansi KPIs, alarms', rate: 120, key_last4: 'f0c3', status: 'active', created: '2026-11-14' },
      ],
      calls: [
        { at: istIso(2026, 12, 9, 18, 30), client: 'ICCC Jhansi', endpoint: '/v1/kpi/ulb/JHS', code: 200, ms: 84 },
        { at: istIso(2026, 12, 9, 18, 29), client: 'UPJN', endpoint: '/v1/kpi/ulb', code: 200, ms: 131 },
        { at: istIso(2026, 12, 9, 18, 12), client: 'ICCC Jhansi', endpoint: '/v1/alarms?state=open', code: 429, ms: null },
        { at: istIso(2026, 12, 9, 17, 58), client: 'ICCC Jhansi', endpoint: '/v1/alarms?state=open', code: 200, ms: 97 },
      ],
      portal: [
        { id: 'PC-JHS-0012', ulb_id: 'ulb_jhs', title: 'Water quality – November results', type: 'Approved values', lang: 'HI / EN', publish: '2026-12-01', status: 'published', body_en: 'Residual chlorine and turbidity were within IS 10500 limits on 29 of 30 days.', body_hi: '30 में से 29 दिन अवशिष्ट क्लोरीन और गंदलापन IS 10500 सीमा में रहे।' },
        { id: 'PC-JHS-0013', ulb_id: 'ulb_jhs', title: 'Summer timings from 01-04', type: 'Announcement', lang: 'HI / EN', publish: null, status: 'draft', body_en: 'From 1 April supply is 05:00–08:00 and 17:00–19:00.', body_hi: '1 अप्रैल से आपूर्ति 05:00–08:00 और 17:00–19:00 रहेगी।' },
      ] }
    db.records.dap = s as any; persist()
  }
  return s
}
// Water quality: WTP outlet chlorine series for December (deterministic), 3 days below 0.2 mg/L.
export const WQ_SITES = [
  { site: 'WTP outlet', cl: 0.62, ntu: 1.4, ph: 7.3 }, { site: 'TW-04', cl: 0.48, ntu: 0.6, ph: 7.4 }, { site: 'CWR Lahargird', cl: 0.31, ntu: 0.8, ph: 7.2 }, { site: 'TW-3 Lahargird', cl: 0.42, ntu: 0.8, ph: 7.3 },
]
export const WQ_CL = Array.from({ length: 9 }, (_, i) => +(0.55 + Math.sin(i * 1.3) * 0.18 - (i === 3 || i === 6 ? 0.42 : 0) - (i === 7 ? 0.38 : 0)).toFixed(2))
export const ENERGY_PUMPS = [
  { id: 'P-1 TW-04', kw: 30, kwh_m3: 0.23, eff: 72, design: 74, state: 'OK' }, { id: 'P-2 BPS-02', kw: 45, kwh_m3: 0.28, eff: 62, design: 70, state: '−7 % eff.' },
  { id: 'HSPS-1', kw: 110, kwh_m3: 0.33, eff: 76, design: 78, state: 'OK' }, { id: 'HSPS-2', kw: 110, kwh_m3: 0.35, eff: 74, design: 78, state: 'OK' },
  { id: 'P-1 TW-09', kw: 37, kwh_m3: 0.31, eff: 69, design: 72, state: 'OK' }, { id: 'P-2 TW-09', kw: 37, kwh_m3: 0.40, eff: 58, design: 72, state: 'Check' },
]
export const ENERGY_DAILY = [38.2, 39.0, 37.6, 40.1, 41.5, 39.8, 41.2]
