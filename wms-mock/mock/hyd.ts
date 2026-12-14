// Hydraulic model store (BA prompt v1.2 §9): model versions, simulation runs, calibrations. Precomputed results only:
// "Run simulation" moves queued → running → done over a few seconds and then shows the run's precomputed result.
import { getDB, persist, persistQuiet } from './db'

export interface ModelVersion { id: string; key?: string; ulb_id: string; version: string; file: string; uploaded_by: string; uploaded_at: string; status: 'approved' | 'archived' | 'awaiting_approval' | 'failed_validation'; locked: boolean; note: string; approved_at?: string; approved_by?: string }
export interface SimRun { id: string; ulb_id: string; model: string; horizon_h: number; step_min: number; boundary: string; status: 'queued' | 'running' | 'done' | 'failed'; by: string; at: string; error?: string; scenario: string; model_key?: string; setup?: any; start_ist?: string; progress?: number; warnings?: string[]; summary?: any; ms?: number; engine?: string }
export interface Calibration { id: string; ulb_id: string; base: string; status: 'running' | 'done' | 'awaiting_approval' | 'approved' | 'rejected'; by: string; at: string; days: number; fits: { sensor: string; before: number; after: number }[]; result_version?: string; approved_by?: string }
export interface HydStore { versions: ModelVersion[]; runs: SimRun[]; calibrations: Calibration[]; defaults: { horizon_h: number; step_min: number; boundary: string }; cal: { min_days: number; target_rmse_m: number; sensors: string } }
const ist = (d: number, mo: number, hh: number, mm = 0) => new Date(Date.UTC(2026, mo - 1, d, hh, mm) - 330 * 60e3).toISOString()
function seed(): HydStore {
  return {
    // v1.4: versions are the delivered .inp files (hyd/data/models.json key in `key`). The Jhansi history v1–v2 is kept;
    // v3 is the delivered Jhansi_SourceToEnd.inp (the model the Digital Twin run R-JHS-0412 uses). DECISIONS D-63.
    versions: [
      { id: 'MV-JHS-1', ulb_id: 'ulb_jhs', version: 'v1', file: 'Jhansi_HM_simu_v1.inp', uploaded_by: 'Pooja Mishra (DE)', uploaded_at: ist(1, 9, 11), status: 'archived', locked: false, note: 'First delivery from the UMPESL design cell (file not bundled)' },
      { id: 'MV-JHS-2', ulb_id: 'ulb_jhs', version: 'v2', file: 'Jhansi_HM_simu_v2.inp', uploaded_by: 'Pooja Mishra (DE)', uploaded_at: ist(14, 11, 15), status: 'archived', locked: true, note: 'Baseline (locked): DMA valves added (file not bundled)', approved_at: ist(14, 11, 18), approved_by: 'UMPESL design cell' },
      { id: 'MV-JHS-3', key: 'jhansi', ulb_id: 'ulb_jhs', version: 'v3', file: 'Jhansi_SourceToEnd.inp', uploaded_by: 'Pooja Mishra (DE)', uploaded_at: ist(1, 12, 16), status: 'approved', locked: false, note: 'Source to end network; FCV settings from the SCADA tag sheet', approved_at: ist(2, 12, 11), approved_by: 'UMPESL design cell' },
      { id: 'MV-BRL-1', key: 'bareilly', ulb_id: 'ulb_brl', version: 'v1', file: 'BAREILLY.inp', uploaded_by: 'Pooja Mishra (DE)', uploaded_at: ist(28, 11, 10), status: 'approved', locked: false, note: 'Delivered model', approved_at: ist(3, 12, 12), approved_by: 'UMPESL design cell' },
      { id: 'MV-LKP-1', key: 'lakhimpur.without10', ulb_id: 'ulb_lkp', version: 'v1', file: 'LAKHIMPUR-2.inp', uploaded_by: 'Pooja Mishra (DE)', uploaded_at: ist(29, 11, 12), status: 'archived', locked: false, note: 'Without the 10 % length allowance (kept for comparison)' },
      { id: 'MV-LKP-2', key: 'lakhimpur', ulb_id: 'ulb_lkp', version: 'v2', file: 'LAKHIMPUR.inp', uploaded_by: 'Pooja Mishra (DE)', uploaded_at: ist(29, 11, 12, 30), status: 'approved', locked: false, note: 'With 10 % length allowance', approved_at: ist(3, 12, 12, 30), approved_by: 'UMPESL design cell' },
      { id: 'MV-FKB-1', key: 'farrukhabad.without10', ulb_id: 'ulb_fkb', version: 'v1', file: 'FARRUKHABAD-2.inp', uploaded_by: 'Pooja Mishra (DE)', uploaded_at: ist(30, 11, 9), status: 'archived', locked: false, note: 'Without the 10 % length allowance (kept for comparison)' },
      { id: 'MV-FKB-2', key: 'farrukhabad', ulb_id: 'ulb_fkb', version: 'v2', file: 'FARRUKHABAD.inp', uploaded_by: 'Pooja Mishra (DE)', uploaded_at: ist(30, 11, 9, 30), status: 'approved', locked: false, note: 'With 10 % length allowance', approved_at: ist(3, 12, 13), approved_by: 'UMPESL design cell' },
      { id: 'MV-ETW-1', key: 'etawah.without10', ulb_id: 'ulb_etw', version: 'v1', file: 'Etawah_ULB_without10%.inp', uploaded_by: 'Pooja Mishra (DE)', uploaded_at: ist(30, 11, 14), status: 'archived', locked: false, note: 'Without the 10 % length allowance (kept for comparison)' },
      { id: 'MV-ETW-2', key: 'etawah', ulb_id: 'ulb_etw', version: 'v2', file: 'Etawah_ULB_with10%.inp', uploaded_by: 'Pooja Mishra (DE)', uploaded_at: ist(30, 11, 14, 30), status: 'approved', locked: false, note: 'With 10 % length allowance', approved_at: ist(3, 12, 13, 30), approved_by: 'UMPESL design cell' },
    ],
    // Seeded runs keep their set-up; their results are solved again in the browser (same engine, same input → same result).
    runs: [
      { id: 'R-JHS-0412', ulb_id: 'ulb_jhs', model: 'JHS v3', model_key: 'jhansi', horizon_h: 48, step_min: 15, boundary: 'Model tank levels', status: 'done', by: 'Pooja Mishra (DE)', at: ist(8, 12, 6, 4), scenario: 'Base demand, diurnal pattern', setup: { hours: 48, hydStepMin: 15, reportStepMin: 15, startSec: 6 * 3600, multiplier: 1 }, start_ist: '08-12-2026 06:00' },
      { id: 'R-JHS-0409', ulb_id: 'ulb_jhs', model: 'JHS v3', model_key: 'jhansi', horizon_h: 24, step_min: 15, boundary: 'Model tank levels', status: 'failed', by: 'Pooja Mishra (DE)', at: ist(7, 12, 6, 10), error: 'Run stopped by the user at 40 % (no results kept)', scenario: 'Demand × 1.3 (peak check)', setup: { hours: 24, hydStepMin: 15, reportStepMin: 15, startSec: 6 * 3600, multiplier: 1.3 }, start_ist: '07-12-2026 06:00' },
      { id: 'R-JHS-0405', ulb_id: 'ulb_jhs', model: 'JHS v3', model_key: 'jhansi', horizon_h: 24, step_min: 60, boundary: 'Model tank levels', status: 'done', by: 'Pooja Mishra (DE)', at: ist(5, 12, 6, 3), scenario: 'Demand × 1.2', setup: { hours: 24, hydStepMin: 60, reportStepMin: 60, startSec: 0, multiplier: 1.2 }, start_ist: '05-12-2026 00:00' },
      { id: 'R-BRL-0021', ulb_id: 'ulb_brl', model: 'BRL v1', model_key: 'bareilly', horizon_h: 24, step_min: 60, boundary: 'Model tank levels', status: 'done', by: 'Pooja Mishra (DE)', at: ist(4, 12, 6, 20), scenario: 'Base demand', setup: { hours: 24, hydStepMin: 60, reportStepMin: 60, startSec: 0, multiplier: 1 }, start_ist: '04-12-2026 00:00' },
    ],
    calibrations: [
      { id: 'CAL-JHS-007', ulb_id: 'ulb_jhs', base: 'JHS v2', status: 'approved', by: 'Pooja Mishra (DE)', at: ist(30, 11, 10), days: 28, approved_by: 'UMPESL design cell', result_version: 'JHS v3',
        fits: [{ sensor: 'PIT 216', before: 3.1, after: 0.9 }, { sensor: 'PIT 226', before: 2.6, after: 0.8 }, { sensor: 'PIT 336', before: 4.2, after: 1.2 }, { sensor: 'PIT 339', before: 4.8, after: 1.5 }, { sensor: 'FIT 330', before: 14.2, after: 5.1 }] },
    ],
    defaults: { horizon_h: 24, step_min: 15, boundary: 'Latest SCADA snapshot' },
    cal: { min_days: 28, target_rmse_m: 1.5, sensors: 'All mapped pressure and flow sensors (M4-35, M2-17)' },
  }
}
export function hyd(): HydStore { const db = getDB(); if (!db.records.hyd) { db.records.hyd = seed() as any; persistQuiet() } return db.records.hyd as any }
export function saveHyd(fn: (h: HydStore) => void) { const h = hyd(); fn(h); persist() }
// v1.4: runs are created by POST /admin/wms/simulations (mock/msw/handlers/sim.ts) and solved in the browser by EPANET 2.2
// (src/wms/modules/hyd/simRun.ts). The v1.2 startRun with fake timers was removed.
