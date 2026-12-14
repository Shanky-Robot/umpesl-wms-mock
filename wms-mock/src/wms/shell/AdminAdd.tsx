// "Add or upload" on main-menu pages for the three admin roles (Super Admin = platform admin, Project Admin, ULB Admin).
// Main pages only show data; adding records and uploading files happens in Settings. Each entry opens the Settings page
// (or its add / upload dialog, via ?ov=) that owns the data shown on the page. An entry is shown only when the role can
// edit that Settings page (perms.menus[key] === 'E'), so a ULB Admin never sees Project or platform entries.
import { useNavigate } from 'react-router-dom'
import { DropdownMenu } from '@medusajs/ui'
import { useSession } from '../auth/session'
import { NAV_ROUTE } from '../spec/registry'
import { KitIcon } from './icons'

export const ADMIN_ROLES = ['SA', 'PA', 'UA']
type Entry = { key: string; label: string; route?: string; sa?: boolean }
const E = (key: string, label: string, route?: string, sa?: boolean): Entry => ({ key, label, route, sa })

const GIS = [E('uploads', 'Upload GIS package', '/settings/gis-uploads?tab=gis'), E('layers', 'GIS layer styles')]
const INP = E('hydmodels', 'Upload hydraulic model (.inp)', '/settings/gis-uploads?tab=inp')
const SITE = E('sites', 'Add site', '/settings/scada/sites?ov=sitewiz')
const TAGS = [E('tags', 'Upload tag sheet', '/settings/scada/tags?ov=upload'), E('tags', 'Add tags from a template', '/settings/scada/tags?ov=fromtpl')]
const DIAG = [E('diagrams', 'Add diagram (P&ID builder)', '/settings/scada/diagrams'), E('diagrams', 'Upload DWG drawing', '/settings/scada/diagrams/import-dwg?step=0')]
const SRC = E('sources', 'Add data source login', '/settings/scada/data-sources?ov=newlogin')
const TYPE = E('types', 'Add instrument type', '/settings/scada/instrument-types?ov=addtype')
const RATES = E('thresholds', 'Thresholds, units and rates')
const ORG = [E('ulbs', 'Add local body'), E('hier', 'Hierarchy and levels')]

/** Main-menu key → what can be added or uploaded for it in Settings. */
export const ADMIN_ADD: Record<string, Entry[]> = {
  dash: [E('users', 'Invite users', '/settings/users/web-m1-09'), ...ORG, E('projects', 'New project (onboarding)', '/settings/projects/web-m1-26', true)],
  exec: [E('users', 'Invite users', '/settings/users/web-m1-09'), E('projects', 'New project (onboarding)', '/settings/projects/web-m1-26', true)],
  consumers: [E('cfields', 'Consumer fields')], consumption: [E('cfields', 'Consumer fields')],
  meters: [E('vendors', 'Add meter vendor adapter'), SRC], meterhealth: [E('vendors', 'Add meter vendor adapter')], install: [E('vendors', 'Add meter vendor adapter')], readings: [E('vendors', 'Add meter vendor adapter'), RATES],
  live: [SITE, ...DIAG, ...TAGS], sitepid: [...DIAG, SITE], trends: [...TAGS, SRC], quality: [...TAGS, SRC, E('ingestion', 'Ingestion settings')],
  wq: [TYPE, ...TAGS, RATES], health: [SITE, SRC, TYPE], alarms: [RATES, E('esc', 'Escalation matrix')], alarmrules: [RATES, E('esc', 'Escalation matrix')],
  billing: [E('notices', 'Bill notice settings'), RATES], tariffs: [RATES, E('notices', 'Bill notice settings')],
  'water-network': [...ORG, ...GIS], map: [...GIS, INP, E('tags', 'Map tags to GIS assets', '/settings/scada/tags?tab.tg=GIS+mapping')],
  hyd: [INP, E('simdefaults', 'Simulation defaults'), E('calset', 'Calibration settings')],
  assets: [...GIS, E('lookups', 'Asset lookup lists')], pm: [E('wotypes', 'Work order types')], wo: [E('wotypes', 'Work order types')],
  iwa: [RATES], nrw: [RATES], mnf: [RATES], loss: [RATES],
  complaints: [E('slas', 'Complaint SLAs'), E('lookups', 'Complaint lookup lists')], service: [E('slas', 'Complaint SLAs')],
  energy: [E('datasheets', 'Upload equipment datasheet'), E('thresholds', 'Energy tariff (₹/kWh)')],
  reports: [E('ntpl', 'Notification templates')],
}
for (const k of ['dtw-overview', 'dtw-state', 'dtw-profile', 'playback', 'dtw-health', 'forecasts', 'dtw-supply', 'dtw-tanks', 'dtw-anom', 'dtw-maint', 'dtw-pumps', 'dtw-wq'])
  ADMIN_ADD[k] = [E('twinset', 'Twin settings'), INP]

export function AdminAdd({ navKey }: { navKey: string }) {
  const { perms, user } = useSession(); const nav = useNavigate()
  const role = perms?.role || user?.role || ''
  if (!ADMIN_ROLES.includes(role)) return null
  const items = (ADMIN_ADD[navKey] || []).filter(e => (!e.sa || role === 'SA') && perms?.menus?.[e.key] === 'E' && (e.route || NAV_ROUTE[e.key]))
  if (!items.length) return null
  return (<DropdownMenu>
    <DropdownMenu.Trigger asChild><button className="btn btn-secondary admin-add" data-testid="admin-add"><KitIcon name="Plus" /> Add or upload</button></DropdownMenu.Trigger>
    <DropdownMenu.Content align="end" className="min-w-[260px]">
      <DropdownMenu.Label>Opens in Settings</DropdownMenu.Label>
      {items.map(e => <DropdownMenu.Item key={e.label} data-testid="admin-add-item" data-to={e.route || NAV_ROUTE[e.key]} onClick={() => nav(e.route || NAV_ROUTE[e.key])}>{e.label}</DropdownMenu.Item>)}
    </DropdownMenu.Content>
  </DropdownMenu>)
}
