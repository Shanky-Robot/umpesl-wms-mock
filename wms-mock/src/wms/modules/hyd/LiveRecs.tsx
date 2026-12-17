// W-36 Recommendations panel, rules R1–R8 (PRD 8.4.1) on live and computed data. Advisory only: each card shows the
// inputs and the threshold that fired it; accept or dismiss needs a reason and is audited; nothing is sent to the field (SEC-01).
// SA (P1) and DE (P4) enable or disable a rule and edit its threshold. Demo values are fixed sample readings for Jhansi and Etawah.
import { useState } from 'react'
import { Button, toast } from '@medusajs/ui'
import { getDB, persist, audit } from '@mock/db'
import { useSession } from '../../auth/session'
import { Status } from '../shr/kit'

type Rule = { id: string; when: string; unit: string; thr: number; cmp: '<' | '>'; action: string; src: string; fire?: { where: string; value: number; inputs: string } }
const RULES: Rule[] = [
  { id: 'R1', when: 'OHT level below % of top level 2 h before the morning peak', unit: '%', thr: 90, cmp: '<', action: 'Start the feeding tubewell or pump earlier', src: 'S57, S60', fire: { where: 'Jhansi OHT-7', value: 82, inputs: 'LIT 701 at 03:00 IST: 82 % of top level; morning peak 05:00' } },
  { id: 'R2', when: 'Days-to-empty below hours (F-29)', unit: 'h', thr: 24, cmp: '<', action: 'Check inflow and plan refilling', src: 'S60', fire: { where: 'Jhansi OHT-12', value: 18, inputs: 'Level 41 %, net outflow 46 m³/h → 18 h to empty' } },
  { id: 'R3', when: 'Pump efficiency more than points below rated (F-38)', unit: 'pts', thr: 10, cmp: '>', action: 'Inspect the pump; schedule a field test', src: 'S24, S62', fire: { where: 'Etawah booster P-1', value: 12, inputs: 'Wire-to-water 54 % against rated 66 % (saved curve)' } },
  { id: 'R4', when: 'Specific energy more than % above its 30-day baseline (F-39)', unit: '%', thr: 20, cmp: '>', action: 'Check operating point, valves and pump condition', src: 'S24, S57', fire: { where: 'Jhansi BPS-02 P-2', value: 24, inputs: '0.41 kWh/m³ today against 0.33 kWh/m³ 30-day baseline' } },
  { id: 'R5', when: 'CPP/AZP pressure below terminal pressure (m) for more than 15 min', unit: 'm', thr: 21, cmp: '<', action: 'Check upstream valves, supply hours and leaks in the DMA', src: 'S23, S24', fire: { where: 'Jhansi DMA-03 CPP-03', value: 17.2, inputs: 'PIT 331 at 17.2 m for 42 min (07:10–07:52 IST)' } },
  { id: 'R6', when: 'Residual chlorine below mg/L at a CPP', unit: 'mg/L', thr: 0.2, cmp: '<', action: 'Check dosing at the source and flush if needed', src: 'S23, S24', fire: { where: 'Jhansi DMA-02 CPP-02', value: 0.15, inputs: 'RCA 221 at 0.15 mg/L (last 3 readings 0.17, 0.16, 0.15)' } },
  { id: 'R7', when: 'Simulated and live tank level differ by more than m for more than 1 h', unit: 'm', thr: 0.5, cmp: '>', action: 'Check the instrument and model inputs', src: 'S45', fire: { where: 'Jhansi OHT-7', value: 0.7, inputs: 'Live 3.9 m, model 4.6 m for 1 h 30 min' } },
  { id: 'R8', when: 'Tubewell drawdown beyond the M2-07 limit (m)', unit: 'm', thr: 12, cmp: '>', action: 'Reduce run hours or rest the tubewell', src: 'S24, S59' },
]
type St = { on: Record<string, boolean>; thr: Record<string, number>; done: Record<string, { what: string; reason: string }> }
function st(): St { const r = getDB().records as any; return (r.live_recs ||= { on: {}, thr: {}, done: {} }) }

export function LiveRecs() {
  const { user } = useSession(); const [, bump] = useState(0); const s = st(); const refresh = () => { persist(); bump(x => x + 1) }
  const canEdit = ['SA', 'DE'].includes(user?.role || ''); const canAct = ['SA', 'DE', 'PA', 'UA', 'CR', 'MG'].includes(user?.role || '')
  const [reason, setReason] = useState<Record<string, string>>({}); const [edit, setEdit] = useState<string | null>(null); const [val, setVal] = useState('')
  const thr = (r: Rule) => s.thr[r.id] ?? r.thr; const on = (r: Rule) => s.on[r.id] !== false
  const fires = (r: Rule) => on(r) && !!r.fire && (r.cmp === '<' ? r.fire.value < thr(r) : r.fire.value > thr(r))
  const act = (r: Rule, what: 'Accepted' | 'Dismissed') => { const why = (reason[r.id] || '').trim(); if (!why) return toast.error('Give a reason first'); s.done[r.id] = { what, reason: why }; audit(user!, 'recommendation.' + what.toLowerCase(), r.id, `${r.fire?.where}: ${why} (advice only, no command sent)`); refresh(); toast.success(`${r.id} ${what.toLowerCase()}`, { description: 'Recorded in the audit trail. Nothing is sent to the field (SEC-01).' }) }
  const toggle = (r: Rule) => { s.on[r.id] = !on(r); audit(user!, 'recommendation.rule', r.id, on(r) ? 'enabled' : 'disabled'); refresh() }
  const saveThr = (r: Rule) => { const v = Number(val); if (!(v > 0)) return toast.error('Enter a positive number'); audit(user!, 'recommendation.threshold', r.id, `${thr(r)} → ${v} ${r.unit}`); s.thr[r.id] = v; setEdit(null); refresh(); toast.success(`${r.id} threshold saved`, { description: `${v} ${r.unit} · audit logged` }) }
  const firing = RULES.filter(fires)
  return (<section data-testid="live-recs" style={{ marginBottom: 16 }}>
    <h2 className="hub-h">Live rules R1–R8 <span className="subtle" style={{ fontSize: 12, fontWeight: 400 }}>· {firing.length} recommendation{firing.length === 1 ? '' : 's'} now · advisory, zero commands</span></h2>
    {firing.map(r => { const d = s.done[r.id]; return <div key={r.id} className="card p-3 mt-2" data-live-rec={r.id}>
      <div className="flex gap-2 items-center"><code>{r.id}</code><b style={{ fontWeight: 500 }}>{r.fire!.where}</b><span className="sp" />{d ? <Status v={d.what === 'Accepted' ? 'approved' : 'closed'} label={`${d.what}: ${d.reason}`} /> : <span className="bdg b-grey">Advice only · no command</span>}</div>
      <div className="mt-1"><b style={{ fontWeight: 500 }}>Trigger:</b> {r.fire!.inputs} · fires when {r.cmp} {thr(r)} {r.unit}</div>
      <div className="mt-1"><b style={{ fontWeight: 500 }}>Suggested action:</b> {r.action}</div>
      {!d && canAct && <div className="flex gap-2 mt-2 items-center"><input className="inp sm" style={{ flex: 1, minWidth: 0 }} aria-label={`Reason for ${r.id}`} placeholder="Reason (required, logged)" value={reason[r.id] || ''} onChange={e => setReason({ ...reason, [r.id]: e.target.value })} />
        <Button size="small" variant="secondary" onClick={() => act(r, 'Accepted')}>Accept (field team acts)</Button><Button size="small" variant="transparent" onClick={() => act(r, 'Dismissed')}>Dismiss</Button></div>}
    </div> })}
    <details style={{ marginTop: 10 }} data-testid="live-rules-table"><summary className="lnk">Rules and thresholds{canEdit ? ' (editable)' : ''}</summary>
      <table className="t" style={{ marginTop: 6 }}><thead><tr><th>Rule</th><th>When</th><th>Threshold</th><th>Action</th><th>Source</th><th>On</th></tr></thead><tbody>
        {RULES.map(r => <tr key={r.id}><td>{r.id}</td><td>{r.when}</td>
          <td>{edit === r.id ? <span className="flex gap-1"><input className="inp sm" style={{ width: 70 }} aria-label={`Threshold ${r.id}`} value={val} onChange={e => setVal(e.target.value)} /><Button size="small" onClick={() => saveThr(r)}>Save</Button></span> : <>{r.cmp} {thr(r)} {r.unit}{canEdit && <> <button className="lnk" onClick={() => { setEdit(r.id); setVal(String(thr(r))) }} aria-label={`Edit threshold ${r.id}`}>Edit</button></>}</>}</td>
          <td>{r.action}</td><td>{r.src}</td><td>{canEdit ? <input type="checkbox" role="switch" aria-label={`Enable ${r.id}`} checked={on(r)} onChange={() => toggle(r)} /> : on(r) ? 'On' : 'Off'}{!r.fire && <div className="subtle" style={{ fontSize: 11 }}>no drawdown tag yet</div>}</td></tr>)}</tbody></table></details>
  </section>)
}
