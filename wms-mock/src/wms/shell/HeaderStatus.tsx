// v1.8 (W-01, SEC-01, M8-12): the always-visible header items next to search.
// - Phase 1 badge: monitoring only, no field control (SEC-01). Always shown, shorter on narrow screens.
// - Data-age badges: SCADA (live feed, green dot while under 5 min old) and smart meters (daily batch, calendar icon).
// - Alarm bell: open, unacknowledged alarms in the user's scope by priority; opens the alarm list.
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Tooltip, toast } from '@medusajs/ui'
import { api } from '../lib/api'
import { useSession } from '../auth/session'
import { NAV_ROUTE } from '../spec/registry'
import { fmtDateTime } from '../lib/format'
import { now as mockNow } from '@mock/db'
import { ago } from '../modules/dap/Fresh'
import { Icon } from '../ui/Icon'

type St = { scada_at: string; meter_at: string; alarms: { p1: number; p2: number; p3: number } }

export function PhaseBadge() {
  return <Tooltip content="Phase 1 is read-only: no write path to any PLC, SCADA or meter, and no command API (SEC-01).">
    <span className="ph1" tabIndex={0} role="note" aria-label="Phase 1 · Monitoring only · No field control" data-testid="phase1-badge"><Icon name="visibility" size={14} /><span className="ph1-l">Phase 1 · Monitoring only · No field control</span><span className="ph1-s">Monitoring only</span></span>
  </Tooltip>
}

export function HeaderStatus() {
  const { perms, epoch, scope } = useSession(); const nav = useNavigate(); const loc = useLocation()
  const [s, setS] = useState<St | null>(null); const [, tick] = useState(0)
  // M6-02 / W-28: a new alarm in scope shows a non-blocking toast (P1 red, P2/P3 amber); the alarm list stays the place to act.
  const prev = useRef<St['alarms'] | null>(null); const prevScope = useRef(''); const okAlarms = (perms?.menus.alarms || '-') !== '-'
  const onNew = (r: St) => { const key = `${epoch}|${scope.ulb || ''}`; const p = prevScope.current === key ? prev.current : null; prev.current = r.alarms; prevScope.current = key; if (!p || !okAlarms) return
    const up = (['p1', 'p2', 'p3'] as const).filter(k => r.alarms[k] > p[k]); if (!up.length) return
    const k = up[0]; const n = r.alarms[k] - p[k]; const f = k === 'p1' ? toast.error : toast.warning
    f(`${n} new ${k.toUpperCase()} alarm${n > 1 ? 's' : ''}`, { description: 'Open the alarm list to acknowledge with a comment.', action: { label: 'Open', altText: 'Open alarms', onClick: () => nav(NAV_ROUTE.alarms || '/alarms') } }) }
  useEffect(() => { let on = true; const load = () => api<St>('/admin/wms/shell-status').then(r => { if (on) { setS(r); onNew(r) } }).catch(() => {})
    // Refreshes on navigation and every minute, not on every DB write (a write-triggered call would use up Demo controls' injected error).
    load(); const t = setInterval(load, 60000); return () => { on = false; clearInterval(t) } }, [epoch, scope.ulb, loc.pathname])
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 30000); return () => clearInterval(t) }, [])
  if (!s) return null
  const live = mockNow() - Date.parse(s.scada_at) < 5 * 60000
  const canAlarms = (perms?.menus.alarms || '-') !== '-'
  const total = s.alarms.p1 + s.alarms.p2 + s.alarms.p3
  return <>
    <span className="dage" data-testid="data-age">
      <Tooltip content={`SCADA data up to ${fmtDateTime(s.scada_at)} (live feed)`}><span className={'dage-i scada' + (live ? '' : ' old')} tabIndex={0}><span className="dot" aria-hidden />SCADA {live ? 'live' : ago(s.scada_at)}</span></Tooltip>
      <Tooltip content={`Smart-meter data up to ${fmtDateTime(s.meter_at)} (daily batch)`}><span className="dage-i meter" tabIndex={0}><Icon name="calendar_today" size={13} />Meters up to {fmtDateTime(s.meter_at).replace(/^(\d\d-\d\d)-\d{4} (\d\d:\d\d).*$/, '$1 $2')}</span></Tooltip>
    </span>
    {canAlarms && <button className="abell" onClick={() => nav(NAV_ROUTE.alarms || '/alarms')} aria-label={`Open alarms: ${s.alarms.p1} P1, ${s.alarms.p2} P2, ${s.alarms.p3} P3 not acknowledged`} title="Open alarms not yet acknowledged, in your scope" data-testid="alarm-bell">
      <Icon name={total ? 'notifications_active' : 'notifications'} size={16} />
      <span className="ab p1">P1 {s.alarms.p1}</span><span className="ab p2">P2 {s.alarms.p2}</span><span className="ab p3">P3 {s.alarms.p3}</span>
    </button>}
  </>
}

/** v1.8 (W-51, M1-16): time left on a Super Admin write-access grant, ticking every second on the demo clock. */
export function Countdown({ until }: { until: string }) {
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t) }, [])
  const ms = Date.parse(until) - mockNow()
  if (ms <= 0) return <span className="cdown" data-testid="grant-countdown">ended</span>
  const d = Math.floor(ms / 86400e3), h = Math.floor(ms / 3600e3) % 24, m = Math.floor(ms / 60e3) % 60, s = Math.floor(ms / 1000) % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return <span className="cdown" data-testid="grant-countdown" aria-live="off"><Icon name="timer" size={14} /> {d > 30 ? 'until revoked' : `${d ? d + ' d ' : ''}${pad(h)}:${pad(m)}:${pad(s)} left`}</span>
}
