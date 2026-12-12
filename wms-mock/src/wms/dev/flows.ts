// Main flows (v1.2 chapters 1–20) as ordered screen-ID lists. `role` is the demo user the flow is walked as.
export interface Flow { id: string; title: string; role: string; steps: string[]; tour?: boolean }
export const FLOWS: Flow[] = [
  { id: 'signin', title: 'Sign-in and console', role: 'Any staff', tour: true, steps: ['WEB-M1-01', 'WEB-M1-25', 'WEB-M1-05', 'SHR-02', 'SHR-03', 'SHR-04', 'SHR-05', 'WEB-M1-11', 'SHR-09'] },
  { id: 'onboarding', title: 'Project onboarding (Super Admin)', role: 'SA', tour: true, steps: ['WEB-M1-06', 'WEB-M1-26', 'WEB-M1-27', 'WEB-M1-28', 'WEB-M1-29', 'WEB-M1-30', 'WEB-M1-31', 'WEB-M1-32', 'WEB-M1-33'] },
  { id: 'plc', title: 'PLC onboarding (data source → site → tags → ingestion)', role: 'SA / UA', steps: ['M2-044', 'M2-046', 'M2-047', 'M2-048', 'M2-052', 'M2-053', 'M2-054', 'M2-055', 'M2-058', 'M2-061', 'M2-063', 'M2-064', 'M2-087', 'M2-088', 'M2-086'] },
  { id: 'pid', title: 'P&ID build and publish', role: 'DE / UA', tour: true, steps: ['M2-065', 'M2-076', 'M2-078', 'M2-079', 'M2-077', 'M2-080', 'M2-082', 'M2-083', 'M2-089', 'M2-092'] },
  { id: 'control', title: 'Daily control-room work', role: 'CR', tour: true, steps: ['WEB-M8-01', 'M2-089', 'M2-092', 'M2-093', 'M2-094', 'M2-095', 'WEB-M6-01', 'WEB-M6-02', 'M2-100', 'M2-102', 'M2-103', 'M2-104', 'WEB-M5-01'] },
  { id: 'alarm2complaint', tour: true, title: 'Alarm to complaint (and work order · EXP)', role: 'CR', steps: ['WEB-M6-01', 'WEB-M6-02', 'WEB-M7-05', 'WEB-M7-03', 'WEB-M7-04', 'WEB-M7-09', 'WEB-M7-10', 'WEB-M7-11', 'APP-CN-12'] },
  { id: 'billing', title: 'Monthly billing cycle', role: 'UA', tour: true, steps: ['WEB-M3-12', 'WEB-M3-17', 'WEB-M3-13', 'WEB-M3-14', 'WEB-M3-15', 'WEB-M3-16', 'SHR-08', 'WEB-M1-17'] },
  { id: 'consumer', tour: true, title: 'Consumer journey (Hindi + English)', role: 'CO', steps: ['APP-CN-01', 'APP-CN-02', 'APP-CN-03', 'APP-CN-04', 'APP-CN-05', 'APP-CN-06', 'APP-CN-07', 'APP-CN-08', 'APP-CN-09', 'APP-CN-10', 'APP-CN-11', 'APP-CN-12', 'APP-CN-14', 'APP-CN-16'] },
  { id: 'field', tour: true, title: 'Field visit, offline', role: 'FE', steps: ['APP-OP-01', 'APP-OP-02', 'APP-OP-10', 'APP-OP-11', 'APP-OP-09', 'APP-OP-12', 'APP-OP-13', 'APP-OP-14', 'APP-OP-15'] },
  { id: 'meters', title: 'Smart meter set-up and readings', role: 'UA', steps: ['WEB-M3-06', 'WEB-M3-03', 'WEB-M3-04', 'WEB-M3-01', 'WEB-M3-02', 'WEB-M3-07', 'WEB-M3-08', 'WEB-M3-09', 'WEB-M3-10', 'WEB-M3-05', 'WEB-M3-11'] },
  { id: 'gis', title: 'GIS and hydraulic model', role: 'DE', steps: ['WEB-M4-05', 'WEB-M4-06', 'WEB-M4-02', 'WEB-M4-01', 'WEB-M4-04', 'WEB-M4-03', 'WEB-M4-07', 'WEB-M4-08', 'WEB-M4-09', 'WEB-M4-10', 'WEB-M4-11', 'WEB-M4-12', 'WEB-M4-13', 'WEB-M4-14', 'WEB-M4-16', 'WEB-M4-17', 'WEB-M4-20'] },
  { id: 'nrw', title: 'Water balance and NRW', role: 'DE / UA', steps: ['WEB-M5-01', 'WEB-M5-02', 'WEB-M5-03', 'WEB-M5-04', 'WEB-M5-05', 'WEB-M5-06', 'WEB-M5-07', 'WEB-M5-08', 'WEB-M5-09', 'WEB-M5-10', 'WEB-M5-11'] },
  { id: 'portal', tour: true, title: 'Citizen portal (EXP)', role: 'PUB', steps: ['PTL-01', 'PTL-02', 'PTL-03', 'PTL-04', 'PTL-05', 'PTL-06', 'PTL-07', 'PTL-08', 'PTL-09', 'PTL-10', 'PTL-11'] },
  { id: 'reports', title: 'Reports, exports and governance', role: 'MG / UA', steps: ['WEB-M8-03', 'WEB-M8-04', 'WEB-M8-13', 'WEB-M8-05', 'SHR-06', 'SHR-07', 'WEB-M1-20', 'WEB-M1-19', 'WEB-M1-21', 'WEB-M1-36'] },
]
