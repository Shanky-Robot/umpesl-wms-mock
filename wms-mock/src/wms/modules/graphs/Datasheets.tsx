// ADD-05 Settings › Energy › Equipment datasheets (BA prompt v1.2 §8.5). Seeded with the 13 pump sets from the ULB pump
// summary (inputs/electrical). Curve = 3-point fit (shut-off, duty, maximum discharge) per F-34; efficiency per F-35.
// Editing a curve point is audited and changes only the Datasheet graph, never a received value (SEC-19).
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button, Switch, toast } from '@medusajs/ui'
import { audit } from '@mock/db'
import { useV12, setV12 } from '@mock/v12'
import { useSession } from '../../auth/session'
import { Page, DataTable, Status } from '../shr/kit'
import { PumpCurveChart, FormulaTip } from './Electrical'
import { PUMPS, AWAITED, MOTOR_NOTE, fitCurve, EQUIPMENT, EQ_LABEL } from './equipment'
import type { Screen } from '../../spec/registry'
import { pumps } from '@mock/master'

const ULB_ID: Record<string, string> = { Farrukhabad: 'ulb_fkb', Etawah: 'ulb_etw', Bareilly: 'ulb_brl', Lakhimpur: 'ulb_lkp', Jhansi: 'ulb_jhs' }
export function Datasheets({ screen }: { screen: Screen }) {
  const v = useV12(); const { user, perms } = useSession(); const [sp, setSp] = useSearchParams(); const id = sp.get('id') || PUMPS[0].id
  const tab = sp.get('tab') || 'pumps'; const p = PUMPS.find(x => x.id === id) || PUMPS[0]
  const can = perms?.menus.datasheets === 'E'
  const base = fitCurve(p).points; const cur = v.curves[p.id] || [...base, { q: p.max_lpm, h: +fitCurve(p).H(p.max_lpm).toFixed(1) }]
  const [edit, setEdit] = useState<{ q: number; h: number }[] | null>(null)
  const save = () => { if (!edit) return; setV12({ curves: { ...v.curves, [p.id]: edit } }); audit(user || undefined, 'datasheet.curve', p.id, JSON.stringify(edit)); setEdit(null); toast.success('Curve saved', { description: 'Audited. The Datasheet graph and expected-power calculations now use the edited points.' }) }
  const fit = fitCurve(p, v.curves[p.id])
  const T = (k: string, l: string) => <button key={k} role="tab" aria-selected={tab === k} className={'fpill ' + (tab === k ? 'on' : '')} onClick={() => setSp({ tab: k })}>{l}</button>
  return (<Page id={screen.id} title="Equipment datasheets" sub="Rated values and pump curves used by the Datasheet graph (§8.3), expected power and the efficiency rules (EN-04, R3). Source: ULB pump summary and the supplier datasheets.">
    <div role="tablist" className="flex gap-1 mb-2">{T('pumps', 'Pump sets (13)')}{T('other', 'Other equipment')}{T('flags', 'Efficiency flag per ULB')}</div>
    {tab === 'pumps' && <>
      <div className="ban info">Datasheet awaited: {AWAITED.join(', ')}. Their pump graphs show “Datasheet awaited” until UMPESL sends the datasheet. {MOTOR_NOTE}</div>
      <DataTable rows={PUMPS} onRow={r => setSp({ tab: 'pumps', id: r.id })} exportName="pump_datasheets" columns={[{ key: 'id', label: 'Pump' }, { key: 'ulb', label: 'ULB' }, { key: 'type', label: 'Type' }, { key: 'kw', label: 'kW' }, { key: 'duty_lpm', label: 'Duty LPM' }, { key: 'head_m', label: 'Head m' }, { key: 'max_lpm', label: 'Max LPM' }, { key: 'shutoff_m', label: 'Shut-off m' }, { key: 'pump_eff', label: 'Pump η %' }, { key: 'motor_eff', label: 'Motor η %' }, { key: 'ed', label: 'Curve', render: r => v.curves[r.id] ? <Status v="pending" label="Edited" /> : <Status v="approved" label="3-point fit" /> }]} />
      <h3 className="mt-3">Other pumps in the master register (Jhansi)</h3>
      <DataTable rows={pumps().filter(x => x.ulb_id === 'ulb_jhs').slice(0, 7)} rowKey={r => r.id} exportName="pump_master_jhansi" columns={[{ key: 'id', label: 'Master pump ID' }, { key: 'name', label: 'Local name · site' }, { key: 'asset_id', label: 'Asset record', render: r => r.asset_id ? <Link to={`/assets/web-m7-02?id=${r.asset_id}`}>{r.asset_id}</Link> : '—', text: r => r.asset_id || '' }, { key: 'equipment_id', label: 'Equipment ID', render: r => r.equipment_id || '—' }, { key: 'ds', label: 'Datasheet', render: () => <span className="txt s">Datasheet awaited</span> }]} />
      <div className="txt s">PMP-01 … PMP-13 are the datasheet rows; every other pump takes the next free number (BA decision 13-12-2026, DECISIONS D-43). PMP-21 … PMP-54 are the remaining pumps of the Jhansi asset registry.</div>
      <div className="grid2 mt-3">
        <div className="card p-3"><b>{p.id} · {p.ulb} · {p.type} {p.kw} kW</b> <FormulaTip id="F-34" text={`H(Q) = H0 − b·Q², least-squares fit through the datasheet points. Now H0 = ${fit.H0.toFixed(1)} m, b = ${fit.b.toExponential(3)}.`} /> <FormulaTip id="F-35" text="η(Q) = η_BEP × (2Q/Q_BEP − (Q/Q_BEP)²), BEP = duty point." />
          <PumpCurveChart pumpId={p.id} /><div className="txt s">Source: {p.source}. The summary gives no head at maximum discharge, so the curve ends at {p.max_lpm} LPM (DECISIONS D-20).</div></div>
        <div className="card p-3"><b>Curve points (3-point fit)</b>
          <table className="mini"><thead><tr><th>Point</th><th>Q (LPM)</th><th>H (m)</th></tr></thead><tbody>{(edit || cur).map((x, i) => <tr key={i}><td>{['Shut-off', 'Duty', 'Max discharge'][i] || 'Point ' + (i + 1)}</td>
            <td>{edit ? <input className="inp inp-s" type="number" value={x.q} aria-label={`Q point ${i + 1}`} onChange={e => setEdit(edit.map((y, j) => j === i ? { ...y, q: +e.target.value } : y))} /> : x.q}</td>
            <td>{edit ? <input className="inp inp-s" type="number" step="0.1" value={x.h} aria-label={`H point ${i + 1}`} onChange={e => setEdit(edit.map((y, j) => j === i ? { ...y, h: +e.target.value } : y))} /> : x.h}</td></tr>)}</tbody></table>
          {can ? (edit ? <div className="flex gap-2 mt-2"><Button size="small" onClick={save}>Save curve</Button><Button size="small" variant="secondary" onClick={() => setEdit(null)}>Cancel</Button></div>
            : <div className="flex gap-2 mt-2"><Button size="small" variant="secondary" onClick={() => setEdit(cur.map(x => ({ ...x })))}>Edit points</Button>{v.curves[p.id] && <Button size="small" variant="transparent" onClick={() => { const c = { ...v.curves }; delete c[p.id]; setV12({ curves: c }); audit(user || undefined, 'datasheet.curve.reset', p.id, 'back to datasheet'); toast.success('Back to the datasheet curve') }}>Reset to datasheet</Button>}</div>)
            : <div className="txt s mt-2">View only. DE and SA edit datasheets.</div>}
        </div>
      </div>
      <h3 className="mt-3">Awaiting datasheet</h3>
      <DataTable rows={AWAITED.map(u => ({ id: u, ulb: u }))} columns={[{ key: 'ulb', label: 'ULB' }, { key: 'st', label: 'State', render: () => <Status v="pending" label="Datasheet awaited" /> }, { key: 'eff', label: 'Efficiency rules', render: () => 'Off until a curve is saved (M5-10)' }]} />
    </>}
    {tab === 'other' && <DataTable rows={EQUIPMENT.filter(e => e.type !== 'pump')} exportName="equipment_datasheets" columns={[{ key: 'id', label: 'ID' }, { key: 'type', label: 'Type', render: e => EQ_LABEL[e.type] }, { key: 'name', label: 'Name' }, { key: 'ulb', label: 'ULB' }, { key: 'rated', label: 'Rated values', render: e => e.rated.map(([k, x]) => `${k} ${x}`).join(' · ') }, { key: 'source', label: 'Source' }, { key: 'sim', label: 'Simulated graph', render: e => e.sim === 'proposed' ? <span className="proposed-badge">Calculated (Proposed)</span> : e.sim === 'model' ? 'Model' : 'Not available' }]} />}
    {tab === 'flags' && <DataTable rows={Object.entries(ULB_ID).map(([n, k]) => ({ id: k, name: n, has: !AWAITED.includes(n), on: !!v.efficiency[k] }))} columns={[{ key: 'name', label: 'ULB' }, { key: 'has', label: 'Curve', render: r => r.has ? 'Saved' : <Status v="pending" label="Datasheet awaited" /> },
      { key: 'on', label: 'Efficiency vs curve (M5-10)', render: r => r.has ? <Switch disabled={!can} checked={r.on} aria-label={'Efficiency flag ' + r.name} onCheckedChange={c => { setV12({ efficiency: { ...v.efficiency, [r.id]: c } }); audit(user || undefined, 'efficiency.flag', r.id, String(c)) }} /> : <span className="txt s">Needs a saved curve</span> }]} />}
  </Page>)
}
