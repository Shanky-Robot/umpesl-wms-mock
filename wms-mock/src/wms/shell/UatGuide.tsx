// Master prompt §1 and §5 (17-12-2026): "Highlight Phase 1 Expansion" toggle and the UAT walkthrough drawer.
// Each PRD acceptance criterion (AC-01..AC-35, PRD 14) opens the screen that shows it, signed in as the role it needs.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from '@medusajs/ui'
import { useSession } from '../auth/session'
import { byId, pathOf } from '../spec/registry'
import { SideDrawer } from '../ui/kit'
import { Icon } from '../ui/Icon'

const EMAIL: Record<string, string> = { SA: 'sa@demo.umpesl.in', PA: 'pa@demo.umpesl.in', MG: 'mg@demo.umpesl.in', DE: 'de@demo.umpesl.in', UA: 'ua.jhansi@demo.umpesl.in', CR: 'cr.jhansi@demo.umpesl.in', FE: 'fe.jhansi@demo.umpesl.in', VW: 'vw@demo.umpesl.in' }
// [id, title, role, screen ID or route, what to look for]
const AC: [string, string, string, string, string][] = [
  ['AC-01', 'ULB isolation', 'UA', 'WEB-M5-01', 'Jhansi ULB Admin: Bareilly is not offered in the scope bar; a Bareilly URL returns nothing.'],
  ['AC-02', 'Temporary cross-ULB access expiry', 'UA', 'WEB-M1-15', 'Grant with an end time; access ends on expiry.'],
  ['AC-03', 'Viewer and NRW', 'VW', '/dashboard', 'NRW tiles read "Not available for your role (AR-05)".'],
  ['AC-04', 'Personal-data masking', 'FE', 'WEB-M3-11', 'Names and mobiles masked; unmasking needs the grant and is audited.'],
  ['AC-05', 'Consumer data freshness', 'UA', 'WEB-M3-11', '"Data up to …" with the batch time; never "live".'],
  ['AC-06', 'Duplicate meter packet', 'SA', 'WEB-M3-02', 'A re-sent packet does not double the volume.'],
  ['AC-07', 'Read-only SCADA', 'CR', '/scada/plants/WTP?tab.area=Overview', 'No start, stop, open, close or set-point anywhere.'],
  ['AC-08', 'File acceptance gate', 'DE', '/settings/gis-uploads?sample=gis', 'G1–G7 run; a failed gate blocks; DXF is rejected.'],
  ['AC-09', 'Model versions', 'DE', '/settings/gis-uploads?tab=inp', 'Latest 5 kept; a locked version is never removed.'],
  ['AC-10', 'Sub-DMA without inlet meter', 'SA', '/water-balance/web-m5-03?dma=dma_lkp_01', '"Not measurable", never 0 % NRW.'],
  ['AC-11', 'Consumer login', '', '', 'Consumer app removed from the mock (D-60).'],
  ['AC-12', 'Soft delete', 'SA', 'WEB-M1-36', 'Deleted items wait in the recycle bin and can be restored.'],
  ['AC-13', 'Configuration without code change', 'SA', 'WEB-CA-07', 'Change a threshold; it applies on the next value.'],
  ['AC-14', 'Maker-checker', 'PA', 'WEB-M1-17', 'A second person approves; the maker cannot approve their own change.'],
  ['AC-15', 'Forecast switch-on', 'SA', 'WEB-CA-05', 'The forecast flag refuses to switch on before 90 days of data.'],
  ['AC-16', 'Configured instrument with no data', 'CR', '/scada/plants/WTP?tab.area=Overview&data=mixed', 'Grey "No data" tile with the alarm icon, never 0.'],
  ['AC-17', 'No command path in Phase 1', 'CR', '/gis/web-m4-13', 'Recommendations are accept or dismiss only; nothing is sent.'],
  ['AC-18', 'Specific energy', 'MG', 'WEB-EN-02', 'kWh/m³ per pump against its baseline (Expansion).'],
  ['AC-19', 'Power factor alert', 'MG', 'WEB-EN-05', 'PF below 0.95 for more than 15 min raises an alert.'],
  ['AC-20', 'Days-to-empty', 'CR', 'WEB-M5-08', 'Days-to-empty per tank from level and net outflow.'],
  ['AC-21', 'Field fault creates a work order', 'CR', 'WEB-M7-09', 'A field fault becomes a work order.'],
  ['AC-22', 'Staff login before an SMS provider', 'SA', 'WEB-M1-18', 'Email + password + TOTP works while SMS is off.'],
  ['AC-23', 'Ingestion allow-list', 'SA', 'M2-087', 'Unknown tags are rejected and logged.'],
  ['AC-24', 'Full data export', 'SA', 'WEB-M8-05', 'Full ULB export with manifest and checksums.'],
  ['AC-25', 'Push for another PLC\u2019s tag', 'SA', 'M2-087', 'Rejected as tag_not_owned_by_source.'],
  ['AC-26', 'Super Admin write access after go-live', 'SA', 'WEB-M1-33', 'Client-owned: read-only until the PA grants time-bound access.'],
  ['AC-27', 'GIS layer in UTM Zone 45N', 'DE', '/settings/gis-uploads?sample=gis', 'Converted to WGS 84; export returns the original zone.'],
  ['AC-28', 'Estimated bill', 'UA', 'WEB-M3-13', 'No reading → 3-month moving average, marked estimated.'],
  ['AC-29', 'Zones-only project', 'SA', '/dashboard', 'Switch to Purnia (Project in the scope bar): "Zone", no Circle, DMA or Sub-DMA.'],
  ['AC-30', 'Source stamping', 'SA', '/settings/scada/data-sources?ov=testpush', 'Each push is stamped with its source; a mismatch is flagged.'],
  ['AC-31', 'Meter batch with missing hours', 'UA', 'WEB-M3-08', '"Readings missing": accepted with the day total intact.'],
  ['AC-32', 'Received value cannot be edited', 'SA', 'WEB-M3-08', 'Decisions and manual readings sit beside the received value.'],
  ['AC-33', 'PLC login shown once', 'PA', '/settings/scada/data-sources?ov=newlogin', 'The password is shown once only.'],
  ['AC-34', 'Meter installation row rejected', 'UA', 'WEB-M3-04', '15-character DevEUI and duplicates go to the rejected rows.'],
  ['AC-35', 'PLC not sending', 'CR', '/scada/plc-health', '"PLC not sending" after 5 min; its instruments greyed.'],
]
const KEY = 'wms-hl-exp'
export function applyHighlight(on: boolean) { document.documentElement.classList.toggle('hl-exp', on) }

export function DemoTools() {
  const [hl, setHl] = useState(() => localStorage.getItem(KEY) === '1'); const [open, setOpen] = useState(false)
  useEffect(() => { applyHighlight(hl); localStorage.setItem(KEY, hl ? '1' : '0') }, [hl])
  return <>
    <button className={'tb2-btn' + (hl ? ' on' : '')} aria-pressed={hl} onClick={() => { setHl(!hl); toast.info(hl ? 'Expansion highlight off' : 'Highlighting Phase 1 Expansion (M6)', { description: hl ? undefined : 'EXP screens and menu items are outlined; everything else is MVP (pilot, 5 ULBs).' }) }} data-testid="hl-exp" title="Highlight Phase 1 Expansion (milestone 6) screens"><Icon name="visibility" size={14} /><span className="tb2-l">Highlight EXP</span></button>
    <button className="tb2-btn" onClick={() => setOpen(true)} data-testid="uat-open" title="UAT walkthrough: AC-01 to AC-35"><Icon name="checklist" size={14} /><span className="tb2-l">UAT guide</span></button>
    {open && <UatDrawer onClose={() => setOpen(false)} />}
  </>
}

function UatDrawer({ onClose }: { onClose: () => void }) {
  const { user, switchRole } = useSession(); const nav = useNavigate(); const [q, setQ] = useState('')
  const go = async (role: string, to: string) => {
    const path = to.startsWith('/') ? to : pathOf(byId.get(to)!); if (!path) return toast.error('Screen not found')
    if (role && user?.role !== role) { await switchRole(EMAIL[role]); toast.success(`Signed in as ${role} (demo)`) }
    onClose(); nav(path)
  }
  const t = q.trim().toLowerCase(); const rows = AC.filter(r => !t || (r[0] + r[1] + r[4]).toLowerCase().includes(t))
  return <SideDrawer title="UAT walkthrough · AC-01 to AC-35" onClose={onClose} footer={<span className="subtle" style={{ fontSize: 12 }}>From PRD 14 acceptance criteria. Opening a row signs in as its role.</span>}>
    <input className="inp" aria-label="Filter acceptance criteria" placeholder="Filter, e.g. NRW or PLC" value={q} onChange={e => setQ(e.target.value)} style={{ width: '100%', marginBottom: 8 }} />
    <ol style={{ listStyle: 'none', padding: 0, margin: 0 }} data-testid="uat-list">{rows.map(([id, title, role, to, look]) => <li key={id} style={{ borderBottom: '1px solid var(--border-base)', padding: '8px 0' }} data-ac={id}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}><code>{id}</code><b style={{ fontWeight: 500, flex: 1 }}>{title}</b>{to ? <button className="lnk" onClick={() => go(role, to)} aria-label={`Open ${id} as ${role}`}>Open as {role}</button> : <span className="subtle" style={{ fontSize: 12 }}>Not in mock</span>}</div>
      <div className="subtle" style={{ fontSize: 12, marginTop: 2 }}>{look}</div></li>)}</ol>
  </SideDrawer>
}
