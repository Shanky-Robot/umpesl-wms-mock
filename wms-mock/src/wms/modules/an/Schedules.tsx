// Report scheduler (M8-10, EXP; BA prompt "Reports and Analytics v1.7" §7, D-164): schedule a report for WMS users only
// (no outside e-mail, no personal data), pause or resume, and the "Sent reports (demo)" log. Sending is simulated.
import { useState } from 'react'
import { Button, Drawer, toast } from '@medusajs/ui'
import { useApi, useUlbQ, Loading, DataTable, Status } from '../shr/kit'
import { api } from '../../lib/api'
import { fmtDate, fmtTime } from '../../lib/format'

const FREQ: Record<string, string> = { daily: 'Daily', weekly: 'Weekly (Monday)', monthly: 'Monthly (5th)' }

export function ScheduleDrawer({ code, onClose, onSaved }: { code: string; onClose: () => void; onSaved?: () => void }) {
  const uq = useUlbQ(); const { data } = useApi<any>(`/admin/wms/report-schedules?${uq}`, [uq])
  const [f, setF] = useState<{ freq: string; time: string; format: string; recipients: string[] }>({ freq: 'weekly', time: '07:00', format: 'PDF', recipients: [] }); const [err, setErr] = useState('')
  const save = async () => { setErr(''); try { const r = await api<any>(`/admin/wms/report-schedules?${uq}`, { body: { code, ...f } }); toast.success(`${r.schedule.id} saved`, { description: `${FREQ[r.schedule.freq]} at ${r.schedule.time} IST to ${r.schedule.recipients.length} WMS users. Written to the audit trail.` }); onSaved?.(); onClose() } catch (e: any) { setErr(e.message) } }
  const tog = (id: string) => setF(v => ({ ...v, recipients: v.recipients.includes(id) ? v.recipients.filter(x => x !== id) : [...v.recipients, id] }))
  return <Drawer open onOpenChange={o => !o && onClose()}><Drawer.Content data-testid="sched-drawer">
    <Drawer.Header><Drawer.Title>Schedule {code}</Drawer.Title></Drawer.Header>
    <Drawer.Body className="v12" style={{ overflow: 'auto' }}>
      {!data ? <Loading /> : !data.expansion ? <div className="ban info">Scheduled reports (M8-10) are Phase 1 Expansion and are off for this ULB.</div> : <div className="frm" style={{ display: 'grid', gap: 12 }}>
        <label>Frequency <select className="inp" value={f.freq} onChange={e => setF({ ...f, freq: e.target.value })} data-testid="sched-freq">{Object.entries(FREQ).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label>Time (IST) <input className="inp" value={f.time} onChange={e => setF({ ...f, time: e.target.value })} placeholder="HH:MM" data-testid="sched-time" /></label>
        <label>Format <select className="inp" value={f.format} onChange={e => setF({ ...f, format: e.target.value })}><option>PDF</option><option>XLSX</option></select></label>
        <fieldset style={{ border: 0, padding: 0 }}><legend style={{ fontWeight: 600, marginBottom: 6 }}>Recipients – WMS users in your scope only</legend>
          <div style={{ display: 'grid', gap: 6, maxHeight: 260, overflow: 'auto' }} data-testid="sched-users">{data.users.map((x: any) => <label key={x.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={f.recipients.includes(x.id)} onChange={() => tog(x.id)} />{x.name} <span className="subtle">({x.role})</span></label>)}</div></fieldset>
        <div className="ban info">Outside e-mail addresses cannot be added. Scheduled reports carry no consumer names, addresses or mobile numbers. Sending is simulated in this demo.</div>
        {err && <div className="ban err" role="alert" data-testid="sched-err">{err}</div>}
      </div>}
    </Drawer.Body>
    <Drawer.Footer><Button size="small" variant="secondary" onClick={onClose}>Cancel</Button>{data?.expansion && <Button size="small" onClick={save} data-testid="sched-save">Save schedule</Button>}</Drawer.Footer>
  </Drawer.Content></Drawer>
}

export function SchedulesPanel() {
  const uq = useUlbQ(); const { data, reload } = useApi<any>(`/admin/wms/report-schedules?${uq}`, [uq])
  if (!data) return <Loading />
  const toggle = async (id: string) => { try { await api(`/admin/wms/report-schedules/${id}/toggle?${uq}`, { body: {} }); reload() } catch (e: any) { toast.error(e.message) } }
  const name = (id: string) => data.users.find((u: any) => u.id === id)?.name || id
  return <div data-testid="sched-panel" style={{ display: 'grid', gap: 16, marginTop: 16 }}>
    <div><h2 style={{ fontSize: 16, fontWeight: 600, margin: '0 0 8px' }}>Schedules <span className="exptag">EXP</span></h2>
      {!data.expansion ? <div className="ban info">Scheduled reports (M8-10) are Phase 1 Expansion and are off for this ULB.</div>
        : <DataTable rows={data.schedules} rowKey={(r: any) => r.id} columns={[{ key: 'id', label: 'Schedule', render: (r: any) => <span className="mono">{r.id}</span> }, { key: 'code', label: 'Report' }, { key: 'freq', label: 'When', text: (r: any) => `${FREQ[r.freq]} ${r.time} IST`, render: (r: any) => `${FREQ[r.freq]} ${r.time} IST` },
          { key: 'format', label: 'Format' }, { key: 'to', label: 'To (WMS users)', text: (r: any) => r.recipients.map(name).join(', '), render: (r: any) => r.recipients.map(name).join(', ') },
          { key: 'active', label: 'Status', text: (r: any) => r.active ? 'Active' : 'Paused', render: (r: any) => <Status v={r.active ? 'ok' : 'draft'} label={r.active ? 'Active' : 'Paused'} /> },
          { key: 'act', label: '', render: (r: any) => data.can_edit ? <Button size="small" variant="secondary" onClick={() => toggle(r.id)}>{r.active ? 'Pause' : 'Resume'}</Button> : null }]} />}</div>
    {data.expansion && <div><h2 style={{ fontSize: 16, fontWeight: 600, margin: '0 0 8px' }}>Sent reports (demo)</h2>
      <DataTable rows={data.sent} rowKey={(r: any) => r.id + r.at} columns={[{ key: 'at', label: 'Sent (IST)', text: (r: any) => `${fmtDate(r.at)} ${fmtTime(r.at)}`, render: (r: any) => `${fmtDate(r.at)} ${fmtTime(r.at)}` }, { key: 'code', label: 'Report', text: (r: any) => `${r.code} ${r.name}`, render: (r: any) => `${r.code} ${r.name}` },
        { key: 'to', label: 'To', text: (r: any) => r.to.join(', '), render: (r: any) => r.to.join(', ') }, { key: 'format', label: 'Format' }, { key: 'status', label: 'Status', render: (r: any) => <Status v="ok" label={r.status} /> }]} /></div>}
  </div>
}
