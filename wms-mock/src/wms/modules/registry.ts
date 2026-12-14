// Screens re-implemented as data-driven React pages (replacing the v1.2 content render). Grows per increment.
import type { ComponentType } from 'react'
import type { Screen } from '../spec/registry'
import { Approvals } from './uam/Approvals'
import { Users } from './uam/Users'
import { Audit } from './uam/Audit'
import { Consumers } from './uam/Consumers'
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
import { ReportLibrary, ReportRuns, ExportCentre, OpenApi, ReportBuilder, PortalContent } from './dap/Reports'
import { EnergyDashboard, PumpEnergy, EnergyLoss } from './ena/Energy'
import { ConfigHome, Thresholds, UiText, Templates, Lookups, FeatureToggles, Rules, ConfigHistory } from './cfg/Settings'
import { OperatorApp } from '../mobile/Operator'
import { ConsumerApp } from '../mobile/Consumer'
import { PortalPage } from '../portal/Portal'
import { PrintSheet } from '../print/Print'
import { lazy } from 'react'
import { TrendsWorkspace, Datasheets, Parameters } from './inst/Pages'
import { EquipmentPerformance } from './inst/Equipment'
// MapLibre + network data load on first visit to a GIS screen (keeps the first load small).
const GisMap = lazy(() => import('./ghm/GisMap').then(m => ({ default: m.GisMap })))
export const REACT_SCREENS: Record<string, ComponentType<{ screen: Screen }>> = {
  'WEB-M1-17': Approvals,
  'WEB-M1-08': Users, 'WEB-M1-09': Users, 'WEB-M1-10': Users,
  'WEB-M1-20': Audit,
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
  // Water balance and alarms (step 6)
  'WEB-M5-01': NrwOverview, 'WEB-M5-02': DmaBalance, 'WEB-M5-03': SubDmaBalance, 'WEB-M5-04': Mnf, 'WEB-M5-05': LossEvents, 'WEB-M5-06': LossEventDetail, 'WEB-M5-08': TankTimeToEmpty,
  'WEB-M6-01': AlarmConsole, 'WEB-M6-02': AlarmDetail, 'WEB-M6-03': RuleList, 'WEB-M6-04': RuleEditor, 'WEB-M6-05': EscalationMatrix, 'WEB-M6-06': CalibrationDue, 'WEB-M6-07': DeliveryLog,
  // Complaints, assets, work orders (step 7)
  'WEB-M7-01': AssetRegistry, 'WEB-M7-02': AssetDetail, 'WEB-M7-03': ComplaintList, 'WEB-M7-04': ComplaintDetail, 'WEB-M7-05': NewComplaint, 'WEB-M7-06': ServiceRequests, 'WEB-M7-07': OutageNotices, 'WEB-M7-08': SlaSettings, 'WEB-M7-09': FaultIntake,
  'WEB-M7-10': WorkOrders, 'WEB-M7-11': WorkOrderDetail, 'WEB-M7-12': WorkOrderTypes, 'WEB-M7-13': PmCalendar, 'WEB-M7-14': Spares, 'WEB-M7-15': Predictive,
  // Dashboards, reports, exports, energy (step 7b)
  'WEB-M8-01': UlbDashboard, 'WEB-M8-03': ReportLibrary, 'WEB-M8-04': ReportRuns, 'WEB-M8-05': ExportCentre, 'WEB-M8-06': WaterQuality, 'WEB-M8-07': PortalContent, 'WEB-M8-08': OpenApi,
  'WEB-M8-09': ExecutiveDashboard, 'WEB-M8-10': SystemHealth, 'WEB-M8-11': ReportBuilder, 'WEB-M8-12': BillingDashboard,
  'WEB-EN-02': EnergyDashboard, 'WEB-EN-03': PumpEnergy, 'WEB-EN-04': EnergyLoss, 'WEB-EN-05': EquipmentPerformance,
  // BA prompt v1.1: instrument-wise trends, datasheets, parameters
  'M2-100': TrendsWorkspace, 'ADD-05': Datasheets, 'ADD-06': Parameters,
  // Configuration (step 7c)
  'WEB-CA-01': ConfigHome, 'WEB-CA-02': UiText, 'WEB-CA-03': Templates, 'WEB-CA-04': Lookups, 'WEB-CA-05': FeatureToggles, 'WEB-CA-06': Rules, 'WEB-CA-07': Thresholds, 'WEB-CA-08': ConfigHistory,
  // M2 P&ID builder states on @xyflow/react (M2-084 Plant pages stays on the ported M2 engine)
  ...Object.fromEntries(['M2-076', 'M2-077', 'M2-078', 'M2-079', 'M2-080', 'M2-081', 'M2-082', 'M2-083', 'M2-085'].map(id => [id, PidBuilder])),
  // Operator app (step 8)
  'APP-OP-01': OperatorApp, 'APP-OP-02': OperatorApp, 'APP-OP-03': OperatorApp, 'APP-OP-04': OperatorApp, 'APP-OP-05': OperatorApp, 'APP-OP-06': OperatorApp, 'APP-OP-07': OperatorApp, 'APP-OP-08': OperatorApp, 'APP-OP-09': OperatorApp, 'APP-OP-10': OperatorApp, 'APP-OP-11': OperatorApp, 'APP-OP-12': OperatorApp, 'APP-OP-13': OperatorApp, 'APP-OP-14': OperatorApp, 'APP-OP-15': OperatorApp, 'APP-OP-16': OperatorApp, 'APP-OP-17': OperatorApp, 'APP-OP-18': OperatorApp, 'APP-OP-19': OperatorApp, 'APP-OP-20': OperatorApp,
  // Consumer app (step 8)
  'APP-CN-01': ConsumerApp, 'APP-CN-02': ConsumerApp, 'APP-CN-03': ConsumerApp, 'APP-CN-04': ConsumerApp, 'APP-CN-05': ConsumerApp, 'APP-CN-06': ConsumerApp, 'APP-CN-07': ConsumerApp, 'APP-CN-08': ConsumerApp, 'APP-CN-09': ConsumerApp, 'APP-CN-10': ConsumerApp, 'APP-CN-11': ConsumerApp, 'APP-CN-12': ConsumerApp, 'APP-CN-13': ConsumerApp, 'APP-CN-14': ConsumerApp, 'APP-CN-15': ConsumerApp, 'APP-CN-16': ConsumerApp, 'APP-CN-17': ConsumerApp, 'APP-CN-18': ConsumerApp,
  // Citizen portal (step 8, Expansion)
  'PTL-01': PortalPage, 'PTL-02': PortalPage, 'PTL-03': PortalPage, 'PTL-04': PortalPage, 'PTL-05': PortalPage, 'PTL-06': PortalPage, 'PTL-07': PortalPage, 'PTL-08': PortalPage, 'PTL-09': PortalPage, 'PTL-10': PortalPage, 'PTL-11': PortalPage,
  // Printed sheets (step 8)
  'WEB-M3-15': PrintSheet, 'WEB-M8-13': PrintSheet, 'WEB-M8-14': PrintSheet, 'WEB-M8-15': PrintSheet, 'WEB-M8-16': PrintSheet, 'WEB-M8-17': PrintSheet, 'WEB-M8-18': PrintSheet, 'WEB-M8-19': PrintSheet,
}
