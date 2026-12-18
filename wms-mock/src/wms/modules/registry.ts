// Screens re-implemented as data-driven React pages (replacing the v1.2 content render). Grows per increment.
import type { ComponentType } from 'react'
import type { Screen } from '../spec/registry'
import { Approvals } from './uam/Approvals'
import { Users } from './uam/Users'
import { Audit } from './uam/Audit'
import Iwa from './v13/Iwa'
import AuditTrail from './v13/AuditTrail'
import { Diagrams, SitePids } from './v13/dwg/Diagrams'
import { DwgImport } from './v13/dwg/DwgImport'
import { Consumers } from './uam/Consumers'
import { NetworkOverview } from './uam/NetworkOverview'
import { Roles } from './uam/Roles'
import { Profile } from './uam/Profile'
import { Projects, Onboarding } from './tenancy/Onboarding'
import { ProjectAccess, HierarchyLevels, LocalBodies, Logos, DataRetention } from './tenancy/Project'
import { PidBuilder } from './stlm/PidBuilder'
import { Meters, MeterHealth } from './ami/Meters'
import { Exceptions, Tariffs, BillRun, Bills } from './ami/Billing'
import { InstallMapping } from './ami/InstallMapping'
import { NrwOverview, DmaBalance, SubDmaBalance, Mnf } from './wbn/Balance'
import { LossEvents, LossEventDetail, TankTimeToEmpty } from './wbn/Loss'
import { AlarmConsole, AlarmDetail, RuleList, RuleEditor, EscalationMatrix, CalibrationDue, DeliveryLog } from './aln/Alarms'
import { ComplaintList, ComplaintDetail, NewComplaint, ServiceRequests, OutageNotices, SlaSettings, FaultIntake } from './acw/Complaints'
import { AssetRegistry, AssetDetail } from './acw/Assets'
import { WorkOrders, WorkOrderDetail, WorkOrderTypes, PmCalendar, Spares, Predictive } from './acw/Work'
import { UlbDashboard, WaterQuality, ExecutiveDashboard, BillingDashboard, SystemHealth } from './dap/Dashboards'
import { ReportLibrary, ReportRuns, ExportCentre, OpenApi, ReportBuilder } from './dap/Reports'
import { EnergyDashboard, PumpEnergy, EnergyLoss, EquipmentComparison } from './ena/Energy'
import { ConfigHome, Thresholds, UiText, Templates, Lookups, FeatureToggles, Rules, ConfigHistory } from './cfg/Settings'
import { PrintSheet } from '../print/Print'
import { lazy } from 'react'
import { DtwOverview, NetworkState, PressureProfile, ModelHealth, SupplyDemand, TankOutlook, Anomalies, MaintenanceOutlook, PumpPoints, TwinWaterQuality, Scenarios, TwinSettings, Forecasts, Playback } from './dtw/Dtw'
import { Datasheets } from './graphs/Datasheets'
import { TrendsWorkspace } from './graphs/InstrumentGraphs'
import { GisModelUploads, IntakeGates, LayerSettings, GisExport, LeakHeatmap, SupplyDemandBalance, AnomalyReview, RecycleBin, SupportAccess, AccessReview } from './v12/Interactive'
import { PumpSchedule } from './v12/PumpSchedule'
import { HydHome, SimRuns, ModelElements, Validation, VersionCompare, RunSetup, Recommendations, Calibration, HydSettings } from './hyd/Hyd'
import { AcceptInvite, TwoFactorSetup } from '../auth/SignUp'
import { CustomRoleEditor, ApprovalRules, SessionPolicy, TempAccess, ConsumerFields, ConsumerUpload, ExpansionStatus } from './v16/Uam'
import { VendorAdapters, MeterImport, BillNotices, GapFill, MeterReplace, ConsumerUsage, BackdatedTariff } from './v16/Ami'
import { AttributeTable, ElevationView, GisVisualReport, EmergencyView, WaterAudit } from './v16/GisOps'
import { CalcReference } from './v16/CalcRef'
import { AnalyticsOverview } from './dap/Analytics'
import { ReportDocument } from './an/ReportDoc'
import { AnWaterBalance, AnSupply, AnMaps, AnQuality, AnEnergy, AnBilling, AnService, AnDataQuality, AnForecast } from './an/Pages'
import { StatesSheet, A11ySheet } from './v16/Sheets'
import { ConsoleShell, ScopePickerPage, IdleTimeoutPage, SearchResults, NotificationCentre, ExportDialogPage, ShareLinkPage, PendingChangePage, ErrorStatesPage, HelpLinksPage } from './v16/Shared'
// MapLibre + network data load on first visit to a GIS screen (keeps the first load small).
const GisMap = lazy(() => import('./ghm/GisMap').then(m => ({ default: m.GisMap })))
export const REACT_SCREENS: Record<string, ComponentType<{ screen: Screen }>> = {
  'WEB-M1-17': Approvals,
  'WEB-M1-08': Users, 'WEB-M1-09': Users, 'WEB-M1-10': Users,
  'WEB-M1-02': AcceptInvite, 'WEB-M1-24': TwoFactorSetup, // v1.5: rebuilt from Figma (were v1.2 static screens)
  'WEB-M1-20': AuditTrail,
  'WEB-M1-35': Consumers,
  'WEB-M1-12': Roles,
  'WEB-M1-11': Profile,
  'WEB-M1-06': Projects,
  // BA prompt v1.0: tenancy and branding
  'WEB-M1-33': ProjectAccess, 'WEB-M1-07': HierarchyLevels, 'ADD-01': Logos, 'ADD-02': LocalBodies, 'ADD-04': DataRetention,
  'WEB-M1-26': Onboarding, 'WEB-M1-27': Onboarding, 'WEB-M1-28': Onboarding, 'WEB-M1-29': Onboarding, 'WEB-M1-30': Onboarding, 'WEB-M1-31': Onboarding, 'WEB-M1-32': Onboarding,
  // AMI + billing (step 4)
  'WEB-M3-01': Meters, 'WEB-M3-02': Meters, 'WEB-M3-09': Meters, 'WEB-M3-07': MeterHealth, 'WEB-M3-08': Exceptions, 'WEB-M3-04': InstallMapping,
  'WEB-M3-12': Tariffs, 'WEB-M3-13': BillRun, 'WEB-M3-14': Bills, 'WEB-M3-16': Bills,
  // GIS and model (step 5)
  'WEB-M4-01': GisMap, 'WEB-M4-04': GisMap, 'WEB-M4-09': GisMap, 'WEB-M4-10': GisMap, 'WEB-M4-12': GisMap, 'WEB-M4-16': GisMap,
  // UI review decision 13-12-2026 (Q6, D-45): Network overview re-seeded from the mock organisation (was the M2 engine page)
  'M2-034': NetworkOverview,
  // BA prompt v1.2 §9: Hydraulic model (HYD)
  'WEB-M4-21': HydHome, 'WEB-M4-22': SimRuns, 'WEB-M4-23': ModelElements, 'WEB-M4-07': Validation, 'WEB-M4-08': VersionCompare, 'WEB-M4-11': RunSetup, 'WEB-M4-13': Recommendations, 'WEB-M4-14': Calibration, 'ADD-06': HydSettings, 'ADD-05': Datasheets, 'M2-100': TrendsWorkspace,
  // BA prompt v1.2 Batch E: static screens made interactive
  'WEB-M4-05': GisModelUploads, 'WEB-M4-06': IntakeGates, 'WEB-M4-02': LayerSettings, 'WEB-M4-17': GisExport, 'WEB-M5-13': LeakHeatmap, 'WEB-M5-07': SupplyDemandBalance, 'WEB-M5-10': AnomalyReview, 'WEB-M1-36': RecycleBin, 'WEB-M1-21': SupportAccess, 'WEB-M1-19': AccessReview, 'ADD-07': PumpSchedule, 'ADD-09': Iwa, 'ADD-11': SitePids, 'M2-065': Diagrams, ...Object.fromEntries(['M2-070', 'M2-071', 'M2-072', 'M2-073', 'M2-074', 'M2-075'].map(id => [id, DwgImport])),
  // BA prompt v1.2 §10: Digital Twin and Forecasting (DTW)
  'WEB-DTW-01': DtwOverview, 'WEB-DTW-02': NetworkState, 'WEB-DTW-03': PressureProfile, 'WEB-DTW-05': ModelHealth, 'WEB-DTW-07': SupplyDemand, 'WEB-DTW-08': TankOutlook, 'WEB-DTW-09': Anomalies, 'WEB-DTW-10': MaintenanceOutlook, 'WEB-DTW-11': PumpPoints, 'WEB-DTW-12': TwinWaterQuality, 'WEB-DTW-13': Scenarios, 'WEB-DTW-14': TwinSettings, 'WEB-M5-14': Forecasts, 'WEB-M5-15': Playback,
  // Water balance and alarms (step 6)
  'WEB-M5-01': NrwOverview, 'WEB-M5-02': DmaBalance, 'WEB-M5-03': SubDmaBalance, 'WEB-M5-04': Mnf, 'WEB-M5-05': LossEvents, 'WEB-M5-06': LossEventDetail, 'WEB-M5-08': TankTimeToEmpty,
  'WEB-M6-01': AlarmConsole, 'WEB-M6-02': AlarmDetail, 'WEB-M6-03': RuleList, 'WEB-M6-04': RuleEditor, 'WEB-M6-05': EscalationMatrix, 'WEB-M6-06': CalibrationDue, 'WEB-M6-07': DeliveryLog,
  // Complaints, assets, work orders (step 7)
  'WEB-M7-01': AssetRegistry, 'WEB-M7-02': AssetDetail, 'WEB-M7-03': ComplaintList, 'WEB-M7-04': ComplaintDetail, 'WEB-M7-05': NewComplaint, 'WEB-M7-06': ServiceRequests, 'WEB-M7-07': OutageNotices, 'WEB-M7-08': SlaSettings, 'WEB-M7-09': FaultIntake,
  'WEB-M7-10': WorkOrders, 'WEB-M7-11': WorkOrderDetail, 'WEB-M7-12': WorkOrderTypes, 'WEB-M7-13': PmCalendar, 'WEB-M7-14': Spares, 'WEB-M7-15': Predictive,
  // Dashboards, reports, exports, energy (step 7b)
  'WEB-M8-01': UlbDashboard, 'WEB-M8-03': ReportLibrary, 'WEB-M8-04': ReportRuns, 'WEB-M8-05': ExportCentre, 'WEB-M8-06': WaterQuality, 'WEB-M8-08': OpenApi,
  'WEB-M8-09': ExecutiveDashboard, 'WEB-M8-10': SystemHealth, 'WEB-M8-11': ReportBuilder, 'WEB-M8-12': BillingDashboard,
  'WEB-EN-02': EnergyDashboard, 'WEB-EN-03': PumpEnergy, 'WEB-EN-04': EnergyLoss, 'WEB-EN-05': EquipmentComparison,
  // Configuration (step 7c)
  'WEB-CA-01': ConfigHome, 'WEB-CA-02': UiText, 'WEB-CA-03': Templates, 'WEB-CA-04': Lookups, 'WEB-CA-05': FeatureToggles, 'WEB-CA-06': Rules, 'WEB-CA-07': Thresholds, 'WEB-CA-08': ConfigHistory,
  // M2 P&ID builder states on @xyflow/react (M2-084 Plant pages stays on the ported M2 engine)
  ...Object.fromEntries(['M2-076', 'M2-077', 'M2-078', 'M2-079', 'M2-080', 'M2-081', 'M2-082', 'M2-083', 'M2-085'].map(id => [id, PidBuilder])),
  // Printed sheets (step 8)
  'WEB-M3-15': PrintSheet, 'WEB-M8-13': PrintSheet, 'WEB-M8-14': PrintSheet, 'WEB-M8-15': PrintSheet, 'WEB-M8-16': PrintSheet, 'WEB-M8-17': PrintSheet, 'WEB-M8-18': PrintSheet, 'WEB-M8-19': PrintSheet,
  // BA prompt v1.6 batch 5a: shared patterns made interactive
  'WEB-M1-05': ConsoleShell, 'SHR-02': ConsoleShell, 'SHR-03': ScopePickerPage, 'SHR-09': IdleTimeoutPage, 'SHR-04': SearchResults, 'SHR-05': NotificationCentre,
  'SHR-06': ExportDialogPage, 'SHR-07': ShareLinkPage, 'SHR-08': PendingChangePage, 'SHR-10': ErrorStatesPage, 'SHR-11': ErrorStatesPage, 'SHR-12': ErrorStatesPage, 'SHR-14': HelpLinksPage,
  // BA prompt v1.6 batch 5b: access management
  'WEB-M1-13': CustomRoleEditor, 'WEB-M1-16': ApprovalRules, 'WEB-M1-18': SessionPolicy, 'WEB-M1-14': FeatureToggles, 'WEB-M1-15': TempAccess, 'WEB-M1-37': ConsumerFields, 'WEB-M1-34': ConsumerUpload, 'WEB-M1-39': ExpansionStatus,
  // BA prompt v1.6 batch 5c: meters and billing
  'WEB-M3-06': VendorAdapters, 'WEB-M3-03': MeterImport, 'WEB-M3-18': BillNotices, 'WEB-M3-10': GapFill, 'WEB-M3-05': MeterReplace, 'WEB-M3-11': ConsumerUsage, 'WEB-M3-17': BackdatedTariff,
  // BA prompt v1.6 batch 5d: GIS, emergency and water audit
  'WEB-M4-03': AttributeTable, 'WEB-M4-20': ElevationView, 'WEB-M4-18': GisVisualReport, 'WEB-M5-09': EmergencyView, 'WEB-M5-11': WaterAudit,
  // BA prompt v1.6 batch 7: state patterns and accessibility sheets (print channel)
  'SHR-13': StatesSheet, 'SHR-15': A11ySheet, 'ADD-12': CalcReference, 'ADD-13': AnalyticsOverview,
  'ADD-14': AnWaterBalance, 'ADD-15': AnSupply, 'ADD-16': AnMaps, 'ADD-17': AnQuality, 'ADD-18': AnEnergy, 'ADD-19': AnBilling, 'ADD-20': AnService, 'ADD-21': AnDataQuality, 'ADD-22': AnForecast, 'ADD-23': ReportDocument,
}
