// Live value label shared by SCADA pages (status always carries text, never colour alone — TP-33).
import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { useUi } from '../../lib/ui-state'
import { fmtDateTime } from '../../lib/format'
import { now } from '@mock/db'

export type Reading = { id: string; label: string; unit: string; site: string; value: number; dec: number; age_s: number; state: 'ok' | 'stale' | 'alarm'; lo: number; hi: number }
export function useLive(site: string | null, on = true) {
  const [data, setData] = useState<Record<string, Reading>>({}); const [err, setErr] = useState<any>(null)
  useEffect(() => {
    if (!site || !on) return; let live = true
    const load = () => api<any>(`/admin/wms/sites/${site}/live`).then(r => { if (live) { setData(Object.fromEntries(r.data.map((x: Reading) => [x.id, x]))); setErr(null) } }).catch(e => live && setErr(e))
    load(); const t = setInterval(load, 2000); return () => { live = false; clearInterval(t) }
  }, [site, on])
  return { data, err }
}
/** Data age (hand-off v1.1 OQ2-13): seconds under 1 minute, minutes under 1 hour, then the IST date and time of the value. */
const ago = (a: number) => a < 60 ? `${Math.round(a)} s ago` : a < 3600 ? `${Math.round(a / 60)} min ago` : 'at ' + fmtDateTime(now() - a * 1000)
/** Demo data modes from /__demo apply on top of the simulated values. */
export function stateOf(r: Reading | undefined, id: string, mode: string): 'ok' | 'stale' | 'alm' | 'nd' | 'bad' | 'off' {
  if (!r) return 'nd'
  if (mode === 'plcoff' && r.site === 'TW3') return 'off'
  if (mode === 'nodata' && /^(NTU|RCA)/.test(id)) return 'nd'
  if (mode === 'stale' && id.startsWith('PIT')) return 'stale'
  if (mode === 'bad' && id === 'HLT 303') return 'bad'
  if (mode === 'mixed') { if (id === 'PIT 301') return 'alm'; if (id === 'FIT 302') return 'stale'; if (/^(NTU|RCA)/.test(id)) return 'nd'; if (id === 'HLT 303') return 'bad' }
  return r.state === 'alarm' ? 'alm' : r.state === 'stale' ? 'stale' : 'ok'
}
export function LiveValue({ id, r }: { id: string; r?: Reading }) {
  const mode = useUi().dataMode; const s = stateOf(r, id, mode)
  const val = s === 'nd' || !r ? '–' : s === 'bad' ? 'bad quality' : id.endsWith('.RUN') ? (r.value >= 0.5 ? 'Running' : 'Stopped') : r.dec === 0 ? Math.round(r.value).toLocaleString('en-IN') : r.value.toFixed(r.dec)
  const age = s === 'nd' ? 'No data' : s === 'off' ? 'PLC not sending' : s === 'alm' ? 'P1 · alarm' : s === 'stale' ? 'Stale · ' + ago(Math.max(r!.age_s, 7300)) : s === 'bad' ? 'Out of range' : ago(r!.age_s)
  return <span className={'lv ' + (s === 'ok' ? '' : s)} data-tag={id}><code>{id}</code><span className="v">{val}{s === 'bad' || s === 'nd' || !r ? null : <u>{r.unit}</u>}</span><span className="a"><i /><span className="ag">{age}</span></span></span>
}
