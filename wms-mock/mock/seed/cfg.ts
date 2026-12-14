// Configuration (SRS CA-01..16): thresholds and rates, UI text, notification templates, lookups, rules, feature toggles, versions.
// Thresholds feed the modules: NRW target → water balance, loss-cost rate → loss value, energy tariff → energy cost.
import { getDB, persist, now } from '../db'
import { istIso } from './ops'

export interface Threshold { key: string; label: string; unit: string; source: string; project: number | string | null; ulb: Record<string, number | string | null>; kind: 'num' | 'text'
  /** BA prompt v1.6 §6 / Appendix B: group on the Thresholds page, PRD 15.2 default (Reset to default), who changes it, ULB override allowed. */
  group?: string; def?: number | string | null; who?: string; ulb_ok?: boolean }
export interface UiString { key: string; en: string; hi: string | null; channel: string; updated: string | null }
export interface Template { event: string; channel: 'SMS' | 'Push' | 'App' | 'Email'; langs: string; dlt: string | null; sender?: string; en: string; hi: string; vars: string[] }
export interface LookupValue { code: string; en: string; hi: string; order: number; state: 'active' | 'retired' }
export interface CfgRule { id: string; group: 'Validation' | 'Recommendation' | 'Calculation'; name: string; applies: string; version: number; state: 'active' | 'draft' | 'pending'; condition: string; action: string; effective: string; flagged7d: number }
export interface CfgVersion { id: string; at: string; by: string; changes: string; diff: { path: string; before: string; after: string }[]; approved_by?: string; pending?: boolean }
export interface CfgState { thresholds: Threshold[]; th_pending?: string; strings: UiString[]; templates: Template[]; lookups: Record<string, LookupValue[]>; rules: CfgRule[]; versions: CfgVersion[]; toggles: { alarm_export: boolean; demand_forecast: Record<string, boolean> } }

const TH: Threshold[] = [
  // ---- PRD 15.2 configurable defaults (BA prompt v1.6 Appendix B), grouped as Settings › Thresholds, units and rates (W-10)
  { group: 'Pressure', key: 'terminal_pressure', label: 'Terminal (service) pressure at CPP/AZP', unit: 'm', source: 'PRD 15.2 · Tender S23 p.408; CPHEEO 17–21 m', project: 21, def: 21, ulb: {}, kind: 'num', who: 'SA, PA, UA (own ULB)', ulb_ok: true },
  { group: 'Supply', key: 'lpcd', label: 'Per-capita supply norm', unit: 'lpcd', source: 'PRD 15.2 · Tender', project: '150 lpcd + 15 % UFW', def: '150 lpcd + 15 % UFW', ulb: {}, kind: 'text', who: 'SA, PA', ulb_ok: false },
  { group: 'Supply', key: 'peak_factor', label: 'Peak factor', unit: '×', source: 'PRD 15.2 · Tender', project: 3, def: 3, ulb: {}, kind: 'num', who: 'SA, PA', ulb_ok: false },
  { group: 'Ingestion', key: 'plc_offline_min', label: 'PLC offline time (no push)', unit: 'min', source: 'PRD 15.2 · M2-16; S83', project: 5, def: 5, ulb: {}, kind: 'num', who: 'SA, PA', ulb_ok: true },
  { group: 'Ingestion', key: 'push_rate', label: 'Push rate limit per login', unit: 'pushes/s', source: 'PRD 15.2 · M2-01, M2-21; S53, S83', project: 3, def: 3, ulb: {}, kind: 'num', who: 'SA', ulb_ok: false },
  { group: 'Ingestion', key: 'digital_storage', label: 'Digital tag storage', unit: 'rule', source: 'PRD 15.2 · AV-08; S87', project: 'On change, 60 s heartbeat; analogue every value', def: 'On change, 60 s heartbeat; analogue every value', ulb: {}, kind: 'text', who: 'SA', ulb_ok: false },
  { group: 'Ingestion', key: 'stale_intervals', label: 'Stale data', unit: 'missed intervals', source: 'PRD 15.2 · default', project: 3, def: 3, ulb: {}, kind: 'num', who: 'SA, PA', ulb_ok: true },
  { group: 'Ingestion', key: 'instrument_ranges', label: 'Instrument ranges', unit: 'rule', source: 'PRD 15.2 · S53, S64', project: 'Per tag from the I/O lists; HLT 0–20 m; confirmed at commissioning', def: 'Per tag from the I/O lists; HLT 0–20 m; confirmed at commissioning', ulb: {}, kind: 'text', who: 'DE, SA', ulb_ok: false },
  { group: 'Access', key: 'sa_grant', label: 'Super Admin write-access grant', unit: 'options', source: 'PRD 15.2 · M1-16; S87', project: '2 h, 24 h, chosen end time, until revoked', def: '2 h, 24 h, chosen end time, until revoked', ulb: {}, kind: 'text', who: 'PA', ulb_ok: false },
  { group: 'Access', key: 'lockout', label: 'Login lockout', unit: 'attempts / min', source: 'PRD 15.2 · CA-05', project: '5 failed attempts, then 15 minutes', def: '5 failed attempts, then 15 minutes', ulb: {}, kind: 'text', who: 'SA', ulb_ok: false },
  { group: 'NRW', key: 'nrw_target', label: 'NRW target', unit: '%', source: 'PRD 15.2 · CPHEEO, AMRUT 2.0 (15 % and 10 % shown as references)', project: 20, def: 20, ulb: {}, kind: 'num', who: 'SA, PA, UA (own ULB)', ulb_ok: true },
  { group: 'NRW', key: 'completeness', label: 'NRW day completeness (M5-02)', unit: '% of meters', source: 'PRD 15.2 · F-04; S48', project: 90, def: 90, ulb: {}, kind: 'num', who: 'SA, PA', ulb_ok: false },
  { group: 'NRW', key: 'loss_cost_rate', label: 'Loss cost rate', unit: '₹/kL', source: 'CA-14', project: null, def: null, ulb: { ulb_jhs: 12, ulb_lkp: 10, ulb_etw: 9 }, kind: 'num', who: 'SA, PA, UA (own ULB)', ulb_ok: true },
  { group: 'Water quality', key: 'cl_limits', label: 'Residual chlorine', unit: 'mg/L', source: 'PRD 15.2 · IS 10500', project: '0.2–1.0', def: '0.2–1.0', ulb: {}, kind: 'text', who: 'SA, PA', ulb_ok: false },
  { group: 'Water quality', key: 'ntu_limits', label: 'Turbidity', unit: 'NTU', source: 'PRD 15.2 · IS 10500', project: 'P2 > 1 · P1 > 5', def: 'P2 > 1 · P1 > 5', ulb: {}, kind: 'text', who: 'SA, PA', ulb_ok: false },
  { group: 'Water quality', key: 'ph_limits', label: 'pH', unit: 'pH', source: 'PRD 15.2 · IS 10500', project: '6.5–8.5', def: '6.5–8.5', ulb: {}, kind: 'text', who: 'SA, PA', ulb_ok: false },
  { group: 'Water quality', key: 'wq_sampling', label: 'Water-quality sampling schedule', unit: 'schedule', source: 'PRD 15.2 · Tender', project: 'Tender frequency', def: 'Tender frequency', ulb: {}, kind: 'text', who: 'SA, PA, UA (own ULB)', ulb_ok: true },
  { group: 'Night flow', key: 'mnf_window', label: 'Night-flow window', unit: 'IST', source: 'PRD 15.2 · S64', project: '02:00–04:00', def: '02:00–04:00', ulb: {}, kind: 'text', who: 'SA, PA, UA (own ULB)', ulb_ok: true },
  { group: 'Bursts and surges', key: 'burst_rule', label: 'Burst rule', unit: 'rule', source: 'PRD 15.2 · S47, S64', project: 'Pressure drop 0.5 psi (≈ 0.35 m) with a flow rise; P1 within 5 min', def: 'Pressure drop 0.5 psi (≈ 0.35 m) with a flow rise; P1 within 5 min', ulb: {}, kind: 'text', who: 'SA, PA, DE', ulb_ok: true },
  { group: 'Bursts and surges', key: 'flow_surge', label: 'Flow surge', unit: '% of same-hour 7-day baseline', source: 'PRD 15.2 · default', project: 150, def: 150, ulb: {}, kind: 'num', who: 'SA, PA, DE', ulb_ok: true },
  { group: 'Tanks', key: 'tank_bands', label: 'Tank level bands', unit: '%', source: 'PRD 15.2 · S64', project: '0–100 in 10 % steps; LL 10, L 20, H 90, HH 100', def: '0–100 in 10 % steps; LL 10, L 20, H 90, HH 100', ulb: {}, kind: 'text', who: 'SA, PA, UA (own ULB)', ulb_ok: true },
  { group: 'Tanks', key: 'tank_balance', label: 'Tank mass-balance tolerance', unit: '% per hour', source: 'PRD 15.2 · S64', project: 5, def: 5, ulb: {}, kind: 'num', who: 'SA, PA', ulb_ok: false },
  { group: 'Tanks', key: 'days_to_empty', label: 'Days-to-empty alert (TP-38)', unit: 'hours', source: 'PRD 15.2 · S60', project: 24, def: 24, ulb: {}, kind: 'num', who: 'SA, PA, UA (own ULB)', ulb_ok: true },
  { group: 'Alarm timing', key: 'deadband', label: 'Deadband, on-delay, off-delay', unit: '% of span / s / s', source: 'PRD 15.2 · S64', project: '0.5 % · 30 s · 60 s', def: '0.5 % · 30 s · 60 s', ulb: {}, kind: 'text', who: 'SA, PA, DE', ulb_ok: false },
  { group: 'Alarm timing', key: 'p1_escalation', label: 'Unacknowledged P1 escalation', unit: 'hours', source: 'PRD 15.2 · default', project: 3, def: 3, ulb: {}, kind: 'num', who: 'SA, PA, UA (own ULB)', ulb_ok: true },
  { group: 'Alarm timing', key: 'p0_features', label: 'P0 feature list and response', unit: 'rule', source: 'PRD 15.2 · S48; AV-07', project: 'Live SCADA, burst and pressure alarm routing, daily operational and NRW reports; 30-minute response', def: 'Live SCADA, burst and pressure alarm routing, daily operational and NRW reports; 30-minute response', ulb: {}, kind: 'text', who: 'SA', ulb_ok: false },
  { group: 'Meters and estimation', key: 'estimate_method', label: 'Missing-read estimate (F-05)', unit: 'method', source: 'PRD 15.2 · S54', project: 'Same meter 90-day average', def: 'Same meter 90-day average', ulb: {}, kind: 'text', who: 'SA, PA', ulb_ok: false },
  { group: 'Meters and estimation', key: 'high_use_x', label: 'Consumer high-use alert', unit: '× 30-day average', source: 'PRD 15.2 · S66, S10 (also zero read > 2 days)', project: 1.5, def: 1.5, ulb: {}, kind: 'num', who: 'SA, PA, UA (own ULB)', ulb_ok: true },
  { group: 'Meters and estimation', key: 'meter_down_h', label: 'Meter down', unit: 'hours without data', source: 'PRD 15.2 · S10, S14', project: 24, def: 24, ulb: {}, kind: 'num', who: 'SA, PA', ulb_ok: false },
  { group: 'Energy', key: 'power_factor_alert', label: 'Power factor alert (EN-05)', unit: 'below', source: 'PRD 15.2 · CPHEEO §5.24.2', project: 0.95, def: 0.95, ulb: {}, kind: 'num', who: 'SA, PA, DE', ulb_ok: false },
  { group: 'Energy', key: 'pump_eff_alert', label: 'Pump efficiency alert (EN-04)', unit: '% (below)', source: 'PRD 15.2 · Tender p.357', project: 75, def: 75, ulb: {}, kind: 'num', who: 'SA, PA, DE', ulb_ok: false },
  { group: 'Energy', key: 'pump_band', label: 'Pump operating band (EN-04)', unit: '% of rated flow', source: 'PRD 15.2 · Tender p.306', project: '75–120', def: '75–120', ulb: {}, kind: 'text', who: 'SA, PA, DE', ulb_ok: false },
  { group: 'Energy', key: 'sec_baseline', label: 'Specific-energy baseline (EN-02)', unit: 'rule', source: 'PRD 15.2 · S57', project: 'Rolling 30 days; Etawah reference 0.16–0.17 kWh/m³', def: 'Rolling 30 days; Etawah reference 0.16–0.17 kWh/m³', ulb: {}, kind: 'text', who: 'SA, PA, DE', ulb_ok: false },
  { group: 'Energy', key: 'energy_tariff', label: 'Energy tariff', unit: '₹/kWh', source: 'CA-14', project: 7.5, def: 7.5, ulb: { ulb_jhs: 7.1 }, kind: 'num', who: 'SA, PA, UA (own ULB)', ulb_ok: true },
  { group: 'Energy', key: 'power_factor', label: 'Assumed power factor (F-36 estimate)', unit: '—', source: 'EN-01 · F-36', project: 0.85, def: 0.85, ulb: {}, kind: 'num', who: 'SA, PA', ulb_ok: false },
  { group: 'Network and model', key: 'recommendation_rules', label: 'Recommendation rules', unit: 'rules', source: 'PRD 15.2 · 8.4.1; S60', project: 'R1 to R8 as in 8.4.1', def: 'R1 to R8 as in 8.4.1', ulb: {}, kind: 'text', who: 'DE', ulb_ok: false },
  { group: 'Network and model', key: 'hazen_c', label: 'Reported Hazen-Williams C', unit: 'rule', source: 'PRD 15.2 · S20, S24, S23', project: 'From each uploaded model; CPHEEO and tender values shown for comparison', def: 'From each uploaded model; CPHEEO and tender values shown for comparison', ulb: {}, kind: 'text', who: 'DE', ulb_ok: false },
  { group: 'Network and model', key: 'forecast_switch', label: 'Demand forecast switch-on (TP-12)', unit: 'rule', source: 'PRD 15.2 · CA-07', project: 'Per ULB when 90 days of clean daily flow exist for that DMA', def: 'Per ULB when 90 days of clean daily flow exist for that DMA', ulb: {}, kind: 'text', who: 'SA, PA', ulb_ok: false },
  { group: 'Work orders', key: 'wo_gps_photo', label: 'Work-order GPS and photo (M7-06)', unit: 'rule', source: 'PRD 15.2 · S54', project: 'Mandatory for every type; no exemption by default', def: 'Mandatory for every type; no exemption by default', ulb: {}, kind: 'text', who: 'SA', ulb_ok: false },
  { group: 'Work orders', key: 'wo_sla_p1', label: 'Work-order repair SLA (P1 burst)', unit: 'hours', source: 'PRD 15.2 · S02', project: 24, def: 24, ulb: {}, kind: 'num', who: 'SA, PA, UA (own ULB)', ulb_ok: true },
  { group: 'Reporting', key: 'om_period', label: 'O&M reporting period', unit: 'months', source: 'PRD 15.2 · S23, S64', project: 24, def: 24, ulb: {}, kind: 'num', who: 'SA', ulb_ok: false },
  { group: 'Reporting', key: 'share_days', label: 'Share-link expiry', unit: 'days', source: 'TP-52 (mock assumption, Proposed)', project: 30, def: 30, ulb: {}, kind: 'num', who: 'SA, PA', ulb_ok: false },
]
const STR: UiString[] = [
  { key: 'home.usage.today', en: "Today's use", hi: 'आज का उपयोग', channel: 'Consumer app', updated: '2026-12-02' },
  { key: 'bill.due_date', en: 'Due date', hi: 'देय तिथि', channel: 'Consumer app, bill', updated: '2026-12-02' },
  { key: 'complaint.category.no_water', en: 'No water', hi: 'पानी नहीं आ रहा', channel: 'Consumer app, portal', updated: '2026-11-28' },
  { key: 'outage.banner', en: 'Supply interrupted until {time}', hi: null, channel: 'App, portal', updated: null },
  { key: 'level.label.circle', en: 'Circle', hi: 'सर्किल', channel: 'All', updated: '2026-11-21' },
  { key: 'complaint.new.title', en: 'Report a problem', hi: 'समस्या दर्ज करें', channel: 'Consumer app', updated: '2026-11-20' },
  { key: 'otp.sent', en: 'We sent a code to {mobile}', hi: '{mobile} पर कोड भेजा गया', channel: 'Consumer app, portal', updated: '2026-11-20' },
  { key: 'bill.pay_now', en: 'Pay now', hi: null, channel: 'Consumer app, portal', updated: null },
  { key: 'portal.wq.title', en: 'Water quality', hi: 'जल गुणवत्ता', channel: 'Portal', updated: '2026-11-18' },
  { key: 'alarm.ack', en: 'Acknowledge', hi: 'स्वीकार करें', channel: 'Operator app', updated: '2026-11-15' },
  { key: 'fault.report', en: 'Report fault', hi: 'खराबी दर्ज करें', channel: 'Operator app', updated: '2026-11-15' },
  { key: 'tank.level', en: 'Tank level', hi: null, channel: 'Operator app', updated: null },
]
const TPL: Template[] = [
  { event: 'alarm.raised', channel: 'Push', langs: 'EN', dlt: null, en: '{priority} {site}: {rule} ({value})', hi: '', vars: ['priority', 'site', 'rule', 'value'] },
  { event: 'complaint.resolved', channel: 'SMS', langs: 'HI, EN', dlt: '1107169234812345678', sender: 'UMPWMS', en: 'Your complaint {code} is resolved. Rate us: {link} -UMPESL', hi: 'आपकी शिकायत {code} का समाधान हो गया है। -UMPESL', vars: ['code', 'link', 'consumer_name'] },
  { event: 'bill.issued', channel: 'SMS', langs: 'HI, EN', dlt: null, sender: 'UMPWMS', en: 'Bill {bill_no} of Rs {amount} is due on {due}. -UMPESL', hi: 'बिल {bill_no} राशि रु {amount} देय तिथि {due}। -UMPESL', vars: ['bill_no', 'amount', 'due'] },
  { event: 'outage.notice', channel: 'App', langs: 'HI, EN', dlt: null, en: 'Supply off in {area} till {time}: {reason}', hi: '{area} में {time} तक आपूर्ति बंद: {reason}', vars: ['area', 'time', 'reason'] },
]
const L = (rows: [string, string, string][], retired: string[] = []): LookupValue[] => rows.map(([code, en, hi], i) => ({ code, en, hi, order: i + 1, state: retired.includes(code) ? 'retired' : 'active' }))
const LOOK: Record<string, LookupValue[]> = {
  'Complaint category': L([['NO_WATER', 'No water', 'पानी नहीं'], ['LOW_PRESSURE', 'Low pressure', 'कम दबाव'], ['LEAKAGE', 'Leakage', 'रिसाव'], ['DIRTY_WATER', 'Dirty water', 'गंदा पानी'], ['BILLING', 'Billing', 'बिलिंग'], ['METER_FAULT', 'Meter fault', 'मीटर खराब']], ['METER_FAULT']),
  'Consumer category': L([['DOM', 'Domestic', 'घरेलू'], ['COM', 'Commercial', 'व्यावसायिक'], ['INS', 'Institutional', 'संस्थागत'], ['IND', 'Industrial', 'औद्योगिक']]),
  'Manual reading reason': L([['NO_COMMS', 'Meter not communicating', 'मीटर संचार नहीं'], ['DISPLAY', 'Display fault', 'डिस्प्ले खराब'], ['ACCESS', 'No access', 'पहुंच नहीं']]),
  'Pipe material': L([['DI', 'Ductile iron', 'डक्टाइल आयरन'], ['HDPE', 'HDPE', 'एचडीपीई'], ['CI', 'Cast iron', 'कास्ट आयरन'], ['AC', 'Asbestos cement', 'एस्बेस्टस सीमेंट']], ['AC']),
  'Payment mode': L([['CASH', 'Cash', 'नकद'], ['UPI', 'UPI', 'यूपीआई'], ['CHQ', 'Cheque', 'चेक'], ['DD', 'Demand draft', 'डिमांड ड्राफ्ट']]),
  'Outage reason': L([['REPAIR', 'Repair', 'मरम्मत'], ['TANK_CLEAN', 'Tank cleaning', 'टंकी सफाई'], ['POWER', 'Power cut', 'बिजली कटौती'], ['VALVE', 'Valve work', 'वाल्व कार्य']]),
  'Property type': L([['IND_HOUSE', 'Independent house', 'स्वतंत्र मकान'], ['FLAT', 'Flat', 'फ्लैट'], ['SHOP', 'Shop', 'दुकान']]),
}
const RULES: CfgRule[] = [
  { id: 'VR-01', group: 'Validation', name: 'Register decrease', applies: 'Meter readings', version: 2, state: 'active', condition: 'reading < previous reading', action: 'Send to exception queue', effective: '2026-11-01', flagged7d: 4 },
  { id: 'VR-02', group: 'Validation', name: 'Spike > 4 m³/h', applies: 'Meter readings', version: 1, state: 'active', condition: 'hourly_volume > 4.0 m³', action: 'Send to exception queue', effective: '2026-12-01', flagged7d: 12 },
  { id: 'VR-03', group: 'Validation', name: 'Long zero > 7 days', applies: 'Meter readings', version: 1, state: 'active', condition: 'daily_volume = 0 for 7 days', action: 'Send to exception queue', effective: '2026-12-01', flagged7d: 23 },
  { id: 'VR-04', group: 'Validation', name: 'Inlet ≥ sum of Sub-DMA', applies: 'DMA balance', version: 1, state: 'draft', condition: 'dma_inlet < Σ sub_dma_inlet', action: 'Mark balance “check failed”', effective: '2027-01-01', flagged7d: 1 },
  { id: 'RR-01', group: 'Recommendation', name: 'Pump off-peak shift', applies: 'Pumps', version: 1, state: 'active', condition: 'run hours in 18:00–22:00 > 2 h', action: 'Suggest moving to off-peak', effective: '2026-11-15', flagged7d: 3 },
  { id: 'RR-02', group: 'Recommendation', name: 'Check PRV setting', applies: 'DMA pressure', version: 1, state: 'active', condition: 'night pressure > 1.4 × day pressure', action: 'Suggest PRV check', effective: '2026-11-15', flagged7d: 2 },
  { id: 'CR-01', group: 'Calculation', name: 'NRW %', applies: 'Water balance', version: 1, state: 'active', condition: '(SIV − billed) / SIV × 100', action: 'Store daily and weekly', effective: '2026-10-01', flagged7d: 0 },
  { id: 'CR-02', group: 'Calculation', name: 'Loss value', applies: 'Water balance', version: 1, state: 'active', condition: 'NRW kL × loss cost rate (CA-07)', action: 'Store per DMA', effective: '2026-10-01', flagged7d: 0 },
  { id: 'CR-03', group: 'Calculation', name: 'Specific energy', applies: 'Energy (EXP)', version: 1, state: 'active', condition: 'kWh / m³ pumped', action: 'Store per pump and site', effective: '2026-10-01', flagged7d: 0 },
]
const VERS: CfgVersion[] = [
  { id: 'cfg-v42', at: istIso(2026, 12, 8, 16, 10), by: 'Ankit Tiwari', changes: 'OHT-07 level bands (pending)', diff: [{ path: 'alarm_rules.AR-JHS-OHT07.L', before: '20 %', after: '25 %' }], pending: true },
  { id: 'cfg-v41', at: istIso(2026, 12, 5, 11, 2), by: 'Neha Kapoor', changes: 'Energy tariff Jhansi 7.10', diff: [{ path: 'thresholds.energy_tariff.JHS', before: '7.50 ₹/kWh', after: '7.10 ₹/kWh' }], approved_by: 'Vikram Singh (PA) 05-12-2026 11:20' },
  { id: 'cfg-v40', at: istIso(2026, 12, 1, 9, 15), by: 'Vikram Singh', changes: 'Complaint SLA Leakage 12 h', diff: [{ path: 'complaint_sla.JHS.Leakage.sla_h', before: '24', after: '12' }], approved_by: 'Neha Agarwal (PA) 01-12-2026 10:02' },
]
export function cfg(): CfgState {
  const db = getDB(); let s = db.records.cfg as unknown as CfgState
  if (!s) { s = { thresholds: structuredClone(TH), strings: structuredClone(STR), templates: structuredClone(TPL), lookups: structuredClone(LOOK), rules: structuredClone(RULES), versions: structuredClone(VERS), toggles: { alarm_export: true, demand_forecast: { ulb_jhs: true, ulb_brl: false, ulb_lkp: false, ulb_fkb: false, ulb_etw: false } } }; db.records.cfg = s as any; persist() }
  return s
}
/** Effective value for a ULB: ULB override, else project default. */
export function thVal(key: string, ulb: string): number | string | null { const t = cfg().thresholds.find(x => x.key === key); if (!t) return null; const o = t.ulb[ulb]; return o !== undefined && o !== null ? o : t.project }
export const costRate = (ulb: string) => { const v = thVal('loss_cost_rate', ulb); return typeof v === 'number' ? v : null }
export const energyTariff = (ulb: string) => Number(thVal('energy_tariff', ulb)) || 7.5
export function addVersion(by: string, changes: string, diff: CfgVersion['diff'], approved_by?: string) {
  const s = cfg(); const n = Math.max(...s.versions.map(v => Number(v.id.slice(5)))) + 1
  s.versions.unshift({ id: 'cfg-v' + n, at: new Date(now()).toISOString(), by, changes, diff, approved_by }); persist()
}
