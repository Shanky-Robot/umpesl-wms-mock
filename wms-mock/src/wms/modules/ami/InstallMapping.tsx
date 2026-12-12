// WEB-M3-04 Meter installation mapping upload (M3-20, W-55) in the UMPESL installation format (S86).
// The full Aadhaar number is never stored: only the last 4 digits, masked XXXX-XXXX-1234. Personal data masked as in M1-11.
import { useMemo, useState } from 'react'
import { Button, toast } from '@medusajs/ui'
import { Page, Status } from '../shr/kit'
import { api } from '../../lib/api'
import { useSession } from '../../auth/session'
import { download } from '../../spec/interactions'
import { fmtNum } from '../../lib/format'
import type { Screen } from '../../spec/registry'

export const UMPESL_COLUMNS = ['S.No', 'ULB Name', 'DMA', 'SUB-DMA', 'PIPE No', 'Start Node', 'Stop Node', 'Pipe Dia', 'Flat No', 'Meter No', 'Meter (DevEUI)', 'Latitude', 'Longitude', 'Consumer Name', 'Father Name', 'Aadhaar No', 'Mobile No', 'Property Type', 'Expected No. of Persons in Property']
type Row = { sno: number; flat: string; dev: string; dma: string; sub: string; pipe: string; lat: string; lng: string; name: string; aadhaar: string; mobile: string; kind: 'new' | 'changed' | 'rejected'; reason?: string; old?: string }
const maskA = (a: string) => 'XXXX-XXXX-' + a.replace(/\D/g, '').slice(-4)
const maskN = (n: string) => n.split(' ').map(w => w[0] + '****').join(' ')
const maskM = (m: string) => m.slice(0, 2) + 'xxxxxx' + m.slice(-2)
function sample(): Row[] {
  const out: Row[] = []
  const rej: [number, string, string, string, string, string, string][] = [[112, 'H-14/2', '70B3D5E75E01A3F2', 'DMA-03', 'SDMA-03A', 'P-03-118', 'DevEUI already linked to another flat'], [415, 'G-07', '70B3D5E75E01AA21', 'DMA-04', '', 'P-04-221', 'Sub-DMA blank (required in this DMA)'], [902, 'B-120', '70B3D5E75E01AB77', 'DMA-04', 'SDMA-04B', 'P-04-930', 'Point outside Jhansi boundary'], [1044, 'C-33', '70B3D5E75E01AC02', 'DMA-03', 'SDMA-03B', 'P-03-777', 'Pipe P-03-777 not in active GIS version v7'], [1187, 'A-2', '70B3D5E75E01AD9', 'DMA-03', 'SDMA-03A', 'P-03-201', 'DevEUI format: 16 hex characters needed (15 given)']]
  for (const [sno, flat, dev, dma, sub, pipe, reason] of rej) out.push({ sno, flat, dev, dma, sub, pipe, lat: '25.45' + (sno % 90), lng: '78.56' + (sno % 70), name: 'Suresh Kumar', aadhaar: '5821 4410 ' + String(1000 + sno).slice(-4), mobile: '98390' + String(10000 + sno).slice(-5), kind: 'rejected', reason })
  for (let i = 0; i < 12; i++) out.push({ sno: 20 + i * 7, flat: `D-${10 + i}`, dev: '70B3D5E75E02' + (0xA100 + i * 17).toString(16).toUpperCase(), dma: i % 2 ? 'DMA-04' : 'DMA-03', sub: i % 2 ? 'SDMA-04A' : 'SDMA-03B', pipe: `P-0${3 + (i % 2)}-${300 + i}`, lat: '25.45' + (10 + i), lng: '78.57' + (10 + i), name: ['Rajesh Gupta', 'Meena Devi', 'Anil Verma', 'Sunita Yadav'][i % 4], aadhaar: '7392 1183 ' + String(2200 + i * 13), mobile: '94150' + String(22000 + i * 41).slice(-5), kind: i < 9 ? 'new' : 'changed', old: i < 9 ? undefined : `70B3D5E75E01${(0x9900 + i).toString(16).toUpperCase()}` })
  return out
}
export function InstallMapping({ screen }: { screen: Screen }) {
  const { perms } = useSession(); const clear = !!perms?.personal_data
  const [step, setStep] = useState<0 | 1 | 2>(0); const [tab, setTab] = useState<'new' | 'changed' | 'rejected'>('rejected'); const rows = useMemo(sample, [])
  const counts = { new: 1201, changed: 38, rejected: 47 }
  const shown = rows.filter(r => r.kind === tab)
  const upload = () => { setStep(1); toast.success('Sheet read · 1,286 rows', { description: 'UMPESL installation format detected (19 columns). Aadhaar numbers cut to the last 4 digits before anything is stored.' }) }
  const save = async () => { try { const r = await api<any>(`/admin/wms/governed/meter_mapping/WEB-M3-04`, { body: { title: 'Meter installation mapping: 1,239 links (Jhansi, DMA-03, DMA-04)', diff: [{ field: 'links', before: '0', after: '1,239' }] } }); setStep(2); toast.success('Sent for approval', { description: `${r.approval_request?.id} · links wait in the approval inbox (M1-12).` }) } catch (e: any) { toast.error(e.message) } }
  const rejectedCsv = () => { download('meter_mapping_rejected.csv', ['S.No,Flat No,Meter (DevEUI),DMA,SUB-DMA,PIPE No,Reason', ...rows.filter(r => r.kind === 'rejected').map(r => [r.sno, r.flat, r.dev, r.dma, r.sub, r.pipe, r.reason].join(','))].join('\n')); toast.success('Rejected rows downloaded (47)') }
  const template = () => { download('umpesl_installation_format.csv', UMPESL_COLUMNS.join(',') + '\n'); toast.success('Template downloaded', { description: 'UMPESL installation format (S86), 19 columns.' }) }
  return (<Page id={screen.id} title="Meter installation mapping" sub="UMPESL installation format (S86) · Jhansi · links each smart meter to its consumer, flat, DMA and GIS point"
    actions={<><Button size="small" variant="secondary" onClick={template}>Download template</Button>{step === 0 && <Button size="small" onClick={upload} data-testid="mapping-upload">Upload sheet</Button>}</>}>
    <div className="ban info" role="note" style={{ marginBottom: 10 }}><b>Identity numbers:</b> the sheet has an “Aadhaar No” column. Only the last 4 digits are kept, masked as XXXX-XXXX-1234; the full number is discarded before storage. The WMS does not ask for identity numbers (AR-10).</div>
    {step === 0 && <div className="dempty"><p>Upload the installation sheet (.xlsx or .csv, UMPESL format, 19 columns).</p><p className="txt s">{UMPESL_COLUMNS.join(' · ')}</p><Button size="small" onClick={upload}>Upload sheet</Button></div>}
    {step >= 1 && <>
      <div className="kpis k4" style={{ marginBottom: 10 }}><div className="card kpi"><small>Rows read</small><div className="v">1,286</div><div className="kps">DMA-03, DMA-04</div></div><div className="card kpi"><small>New links</small><div className="v">{fmtNum(counts.new)}</div></div><div className="card kpi"><small>Changed links</small><div className="v">{counts.changed}</div><div className="kps">old link closed, past readings kept (TP-02)</div></div><div className="card kpi"><small>Rejected</small><div className="v">{counts.rejected}</div></div></div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>{(['new', 'changed', 'rejected'] as const).map(k => <button key={k} className={'fpill ' + (tab === k ? 'on' : '')} aria-pressed={tab === k} onClick={() => setTab(k)}>{k[0].toUpperCase() + k.slice(1)} ({fmtNum(counts[k])})</button>)}</div>
      <table className="t sm" data-testid="mapping-table"><thead><tr><th>S.No</th><th>Flat No</th><th>Meter (DevEUI)</th><th>DMA / Sub-DMA</th><th>Pipe No</th><th>Lat, Long</th><th>Consumer</th><th>Aadhaar (kept)</th><th>Mobile</th><th>{tab === 'rejected' ? 'Reason' : tab === 'changed' ? 'Old meter (closed)' : 'Link'}</th></tr></thead>
        <tbody>{shown.map(r => <tr key={r.sno}><td>{fmtNum(r.sno)}</td><td>{r.flat}</td><td className="mono">{r.dev}</td><td>{r.dma} / {r.sub || '—'}</td><td>{r.pipe}</td><td>{r.lat}, {r.lng}</td><td>{clear ? r.name : maskN(r.name)}</td><td className="mono" data-testid="aadhaar">{maskA(r.aadhaar)}</td><td>{clear ? r.mobile : maskM(r.mobile)}</td>
          <td>{r.kind === 'rejected' ? <Status v="failed" label={r.reason!} /> : r.kind === 'changed' ? <span className="mono">{r.old}</span> : <Status v="ok" label="New, from 09-12-2026" />}</td></tr>)}</tbody></table>
      <p className="txt s">{shown.length} of {fmtNum(counts[tab])} rows shown. Checks: DevEUI of 16 hex characters and not used twice; ULB, DMA and sub-DMA known in the project; pipe and nodes in the active GIS version; point inside the ULB boundary; flat number unique within the ULB.</p>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}><Button size="small" variant="secondary" onClick={rejectedCsv}>Download rejected rows</Button><span style={{ flex: 1 }} />{step === 1 ? <><Button size="small" variant="secondary" onClick={() => setStep(0)}>Cancel</Button><Button size="small" onClick={save}>Save 1,239 rows</Button></> : <Status v="pending" label="Waiting for approval" />}</div>
    </>}
  </Page>)
}
