// WEB-M3-08 Reading exceptions · WEB-M3-12 Tariffs · WEB-M3-13 Billing cycle and bill run · WEB-M3-14 Bills · WEB-M3-16 Manual payment.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Drawer, toast } from '@medusajs/ui'
import { Page, DataTable, Status, Kpi, useApi, Loading, ErrorBanner, useScopeQ } from '../shr/kit'
import { api } from '../../lib/api'
import { fmtDate, fmtDateTime, fmtINR, fmtNum } from '../../lib/format'
import type { Screen } from '../../spec/registry'

/** Bill amounts keep paise (₹ 1,234.50); dashboards round to rupees. */
const rs = (n: number) => '₹ ' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function Exceptions({ screen }: { screen: Screen }) {
  const [state, setState] = useState('open'); const { data, error, loading, reload } = useApi<any>(`/admin/wms/reading-exceptions?state=${state}`, [state]); const [sel, setSel] = useState<any>(null)
  useEffect(() => { if (data && !sel && state === 'open') setSel(data.data[0] || null) }, [data])
  const [dec, setDec] = useState('Accept reading'); const [note, setNote] = useState(''); const [err, setErr] = useState(''); const [manual, setManual] = useState(''); const [photo, setPhoto] = useState('')
  const save = async () => { setErr(''); try { await api(`/admin/wms/reading-exceptions/${sel.id}/decide`, { method: 'POST', body: { decision: dec, note, ...(dec === 'Add manual reading' ? { manual: manual === '' ? undefined : Number(manual), photo } : {}) } }); toast.success('Decision saved', { description: `${sel.id}: ${dec}. The received value stays stored as sent (SEC-19).` }); setSel(null); setNote(''); setManual(''); setPhoto(''); reload() } catch (e: any) { setErr(e.message) } }
  const [showMissing, setShowMissing] = useState(false)
  return <Page id={screen.id} title="Reading exceptions" sub={data ? `${data.open} open in your scope · ${data.manual} manual readings kept separate from received values (TP-06, TP-24)` : '…'}
    actions={data && <Button size="small" variant="secondary" onClick={() => setShowMissing(!showMissing)}>{showMissing ? 'Hide' : 'Show'} readings missing ({data.missing.length})</Button>}>
    {data && showMissing && <div className="card" style={{ padding: 12, marginBottom: 12 }} data-testid="readings-missing"><h3 className="h">Readings missing this cycle</h3><table className="t sm"><thead><tr><th>Meter</th><th>Connection</th><th>Last reading</th><th>Flag</th></tr></thead><tbody>{data.missing.map((m: any) => <tr key={m.dev_eui}><td className="mono">{m.dev_eui}</td><td>{m.connection}</td><td>{m.last_read}</td><td><Status v="pending" label={m.flag} /></td></tr>)}</tbody></table><p className="txt s">A manual reading with a photo is entered by a field engineer (how, now that the operator app is removed, is open: OP-73). It is stored as a manual entry, never over the received value.</p></div>}
    {loading && !data && <Loading />}{error && <ErrorBanner e={error} />}
    {data && <DataTable exportName="reading-exceptions" search="Search meter or connection" onRow={setSel} pills={['open', 'decided', 'all'].map(s => ({ label: 'State: ' + s, active: state === s, onClick: () => setState(s) }))}
      columns={[{ key: 'dev_eui', label: 'Meter', render: (x: any) => <span className="mono">{x.dev_eui}</span> }, { key: 'connection', label: 'Connection' }, { key: 'reading_time', label: 'Reading time' }, { key: 'rule', label: 'Rule', render: (x: any) => <Status v={x.rule === 'Manual reading' ? 'invited' : 'pending'} label={x.rule} /> },
        { key: 'received', label: 'Received' }, { key: 'previous', label: 'Previous' }, { key: 'age', label: 'Age' }, { key: 'decision', label: 'Decision', text: (x: any) => x.decision?.decision || 'Open', render: (x: any) => x.decision ? <Status v="closed" label={x.decision.decision} /> : <Status v="open" label="Open" /> }]} rows={data.data} />}
    <Drawer open={!!sel} onOpenChange={o => !o && setSel(null)}><Drawer.Content>
      <Drawer.Header><Drawer.Title>{sel?.rule} – {sel?.dev_eui}</Drawer.Title></Drawer.Header>
      <Drawer.Body className="flex flex-col gap-3 overflow-y-auto">{sel && <>
        <dl className="kv"><dt>Received</dt><dd>{sel.received} at {sel.reading_time} (device time)</dd><dt>Previous</dt><dd>{sel.previous}</dd><dt>Connection</dt><dd>{sel.connection}</dd><dt>Adapter</dt><dd>Ripple v3</dd></dl>
        {sel.decision ? <><div className="ban info">Decided: {sel.decision.decision} by {sel.decision.by} · {fmtDateTime(sel.decision.at)} · “{sel.decision.note}”</div>
          {sel.decision.manual !== undefined && <table className="t" data-testid="manual-beside"><thead><tr><th></th><th>Value</th><th>Source</th></tr></thead><tbody><tr><td>Received</td><td>{sel.received}</td><td>Meter push · kept as sent (SEC-19)</td></tr><tr><td>Manual</td><td>{Number(sel.decision.manual).toFixed(3)} m³</td><td>Photo {sel.decision.photo} · used once accepted</td></tr></tbody></table>}</> : <>
          <fieldset style={{ border: 0, padding: 0 }}><legend style={{ fontWeight: 500, marginBottom: 6 }}>Decision</legend>{['Accept reading', 'Exclude from calculations', 'Add labelled estimate', 'Add manual reading'].map(d => <label key={d} style={{ display: 'block', margin: '4px 0' }}><input type="radio" name="dec" checked={dec === d} onChange={() => setDec(d)} /> {d}</label>)}</fieldset>
          {dec === 'Add manual reading' && <div className="frm2" data-testid="manual-form"><label className="fld"><span>Register reading (m³)</span><input className="inp" inputMode="decimal" value={manual} onChange={e => setManual(e.target.value)} /></label>
            <label className="fld"><span>Photo of the register (required)</span><input className="inp" type="file" accept="image/*" aria-label="Photo of the register" onChange={e => setPhoto(e.target.files?.[0]?.name || '')} /></label>
            <div className="subtle" style={{ fontSize: 12, gridColumn: '1 / -1' }}>Stored as a separate manual reading next to the received value {sel.received}; the received value is never replaced.</div></div>}
          <label className="fld"><span>Note (required)</span><textarea className="inp" style={{ height: 70 }} value={note} placeholder="Meter replaced on site? Check with FE before accepting." onChange={e => setNote(e.target.value)} /></label>
          {err && <div className="ban err" role="alert">{err}</div>}
          <div className="subtle" style={{ fontSize: 12 }}>The received value stays stored as sent (SEC-19). Your decision only sets how calculations use it.</div></>}</>}
      </Drawer.Body>
      {sel && !sel.decision && <Drawer.Footer><Drawer.Close asChild><Button size="small" variant="secondary">Cancel</Button></Drawer.Close><Button size="small" onClick={save}>Save decision</Button></Drawer.Footer>}
    </Drawer.Content></Drawer>
  </Page>
}

export function Tariffs({ screen }: { screen: Screen }) {
  const { data, error, reload } = useApi<any>('/admin/wms/tariffs'); const [id, setId] = useState('TRF-JHS-DOM-v2'); const [t, setT] = useState<any>(null); const [test, setTest] = useState(24); const [err, setErr] = useState(''); const [inSeason, setInSeason] = useState(false)
  useEffect(() => { const x = data?.data.find((y: any) => y.id === id); if (x) setT(structuredClone(x)) }, [data, id])
  if (!data || !t) return <Page id={screen.id} title="Tariffs">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const edit = data.can_edit && t.state === 'draft'
  const lines: { l: string; a: number }[] = [{ l: 'Fixed charge', a: t.fixed }]; for (const s of t.slabs) { if (test <= s.from) break; const top = s.to === null ? test : Math.min(test, s.to); lines.push({ l: `${s.from}–${top} kL @ ${Number(s.rate).toFixed(2)}`, a: +((top - s.from) * s.rate).toFixed(2) }) }
  const sea = t.seasonal || { on: false, from: 4, to: 6, factor: 1.1 }; const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  if (sea.on && inSeason) { const vol = lines.slice(1).reduce((a, l) => a + Number(l.a), 0); lines.push({ l: `Seasonal adjustment ${MON[sea.from - 1]}–${MON[sea.to - 1]} × ${sea.factor} on volume`, a: +(vol * (Number(sea.factor) - 1)).toFixed(2) }) }
  const setSlab = (i: number, k: string, v: string) => { const sl = t.slabs.map((s: any, j: number) => j === i ? { ...s, [k]: v === '' ? null : Number(v) } : s); if (k === 'to' && sl[i + 1]) sl[i + 1].from = v === '' ? null : Number(v); setT({ ...t, slabs: sl }) }
  const save = async (submit = false) => { setErr(''); try { await api(`/admin/wms/tariffs/${t.id}`, { method: 'PUT', body: { fixed: Number(t.fixed), slabs: t.slabs, effective_from: t.effective_from, scope_dma: t.scope_dma || '', seasonal: t.seasonal || undefined } }); if (submit) { const r = await api<any>(`/admin/wms/tariffs/${t.id}/submit`, { method: 'POST' }); toast.success('Submitted for approval', { description: r.approval_request.id }) } else toast.success('Draft saved'); reload() } catch (e: any) { setErr(e.message) } }
  return <Page id={screen.id} title={`Tariff – ${t.name} (${t.state === 'published' ? 'v' + t.version : t.state + ' v' + t.version})`} sub={`Effective from ${fmtDate(t.effective_from)} · applies to ${t.scope_dma ? t.scope_dma.replace('dma_jhs_', 'DMA-') + ' of Jhansi' : 'all DMAs of Jhansi'}`}
    actions={<select className="inp" aria-label="Tariff" value={id} onChange={e => setId(e.target.value)}>{data.data.map((x: any) => <option key={x.id} value={x.id}>{x.name} · v{x.version} · {x.state}</option>)}</select>}>
    <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 16 }}>
      <div className="card" style={{ padding: 16 }}><fieldset disabled={!edit} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="frm2"><label className="fld"><span>Category</span><input className="inp" readOnly value={t.category} /></label><label className="fld"><span>Fixed charge (₹ / connection / month)</span><input className="inp" value={t.fixed} onChange={e => setT({ ...t, fixed: e.target.value })} /></label>
          <label className="fld"><span>Applies to</span><select className="inp" aria-label="Tariff scope" value={t.scope_dma || ''} onChange={e => setT({ ...t, scope_dma: e.target.value })}><option value="">Whole ULB (all DMAs)</option>{['dma_jhs_01', 'dma_jhs_02', 'dma_jhs_03'].map(d => <option key={d} value={d}>{d.replace('dma_jhs_', 'DMA-')} only</option>)}</select><small className="subtle">A DMA tariff overrides the ULB tariff for that DMA (M3-14)</small></label>
          <label className="fld"><span>Effective from</span><input className="inp" type="date" value={t.effective_from} onChange={e => setT({ ...t, effective_from: e.target.value })} /><small className="subtle">Past date → backdated re-billing (M3-18)</small></label></div>
        <h3 className="h">Volumetric slabs (₹ per kL)</h3>
        <table className="t"><thead><tr><th>From (kL)</th><th>To (kL)</th><th>Rate ₹/kL</th><th>Note</th></tr></thead><tbody>{t.slabs.map((s: any, i: number) => <tr key={i}><td>{s.from}</td><td><input className="inp" aria-label={`Slab ${i + 1} to`} value={s.to ?? ''} placeholder="—" onChange={e => setSlab(i, 'to', e.target.value)} /></td><td><input className="inp" aria-label={`Slab ${i + 1} rate`} value={s.rate} onChange={e => setSlab(i, 'rate', e.target.value)} /></td><td>{s.note || ''}</td></tr>)}</tbody></table>
        {edit && <button className="lnk" onClick={() => { const last = t.slabs[t.slabs.length - 1]; const to = (last.from || 0) + 10; setT({ ...t, slabs: [...t.slabs.slice(0, -1), { ...last, to }, { from: to, to: null, rate: last.rate + 5 }] }) }}>Add slab</button>}
        <div className="subtle" style={{ fontSize: 12, marginTop: 6 }}>Slabs must be continuous with no gaps or overlaps; last slab open-ended. A first slab at ₹ 0 is the lifeline slab.</div>
        <h3 className="h" style={{ marginTop: 12 }}>Seasonal adjustment</h3>
        <div className="frm2" data-testid="tariff-seasonal"><label className="fld"><span><input type="checkbox" checked={!!sea.on} onChange={e => setT({ ...t, seasonal: { ...sea, on: e.target.checked } })} /> Apply a seasonal factor</span></label>
          <label className="fld"><span>Months</span><span style={{ display: 'flex', gap: 4 }}><select className="inp" aria-label="Season from" value={sea.from} onChange={e => setT({ ...t, seasonal: { ...sea, from: +e.target.value } })}>{MON.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select><select className="inp" aria-label="Season to" value={sea.to} onChange={e => setT({ ...t, seasonal: { ...sea, to: +e.target.value } })}>{MON.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></span></label>
          <label className="fld"><span>Factor on volumetric charge</span><input className="inp" aria-label="Seasonal factor" value={sea.factor} onChange={e => setT({ ...t, seasonal: { ...sea, factor: e.target.value } })} /></label></div>
        <div className="subtle" style={{ fontSize: 12 }}>Categories: Domestic, Commercial, Institutional, Stand Post, Industrial, Government (M3-14, D-33). One tariff per category and scope.</div></fieldset>
        {err && <div className="ban err" role="alert" style={{ marginTop: 8 }}>{err}</div>}
        {!edit && <div className="ban info" style={{ marginTop: 8 }}>{t.state === 'pending' ? 'Waiting for approval. A second person approves it in the Approval inbox.' : t.state === 'published' ? 'Published tariffs are read-only. Pick the draft to change it.' : 'View only for your role.'}</div>}
        {edit && <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}><Button size="small" variant="secondary" onClick={() => save()}>Save draft</Button><Button size="small" onClick={() => save(true)}>Submit for approval</Button></div>}
      </div>
      <div className="card" style={{ padding: 16 }}><h3 className="h">Preview bill</h3><label className="fld"><span>Test consumption (kL / month)</span><input className="inp" type="number" value={test} onChange={e => setTest(Number(e.target.value) || 0)} /></label>
        {sea.on && <label style={{ fontSize: 12, display: 'block', margin: '4px 0' }}><input type="checkbox" checked={inSeason} onChange={e => setInSeason(e.target.checked)} data-testid="preview-in-season" /> Bill month is in the season</label>}
        <table className="t"><thead><tr><th>Line</th><th style={{ textAlign: 'right' }}>Amount ₹</th></tr></thead><tbody>{lines.map(l => <tr key={l.l}><td>{l.l}</td><td style={{ textAlign: 'right' }}>{Number(l.a).toFixed(2)}</td></tr>)}<tr><td><b>Total</b></td><td style={{ textAlign: 'right' }}><b>{lines.reduce((a, l) => a + Number(l.a), 0).toFixed(2)}</b></td></tr></tbody></table></div>
    </div></Page>
}

export function BillRun({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const { data, error, reload } = useApi<any>('/admin/wms/billing-cycles/2612'); const [busy, setBusy] = useState('')
  const act = async (a: string) => { setBusy(a); try { const r = await api<any>(`/admin/wms/billing-cycles/2612/${a}`, { method: 'POST' }); toast.success('Cycle: ' + r.step_label); reload() } catch (e: any) { toast.error(e.message) } finally { setBusy('') } }
  if (!data) return <Page id={screen.id} title="Billing cycle">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const c = data.cycle
  return <Page id={screen.id} title={`Billing cycle – ${c.label} · Jhansi Zone 1`} sub={`Billing date 05-01-2027 · period ${c.period}`}>
    <ol className="card" aria-label="Cycle steps" style={{ display: 'flex', gap: 0, listStyle: 'none', padding: 0, margin: '0 0 12px' }}>{c.steps.map((s: string, i: number) => <li key={s} aria-current={c.step === i + 1 ? 'step' : undefined} style={{ flex: 1, padding: 10, borderRight: '1px solid var(--border-base)', fontWeight: c.step === i + 1 ? 500 : 400, color: i + 1 > c.step ? 'var(--fg-muted)' : undefined }}>{i + 1 < c.step || c.step === 5 ? '✓' : i + 1} {s}</li>)}</ol>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5,1fr)', gap: 12 }}><Kpi label="Connections" value={fmtNum(data.connections)} /><Kpi label="Bills computed" value={fmtNum(data.computed)} /><Kpi label="Estimated bills" value={fmtNum(data.estimated)} sub="3-month average" /><Kpi label="Held for review" value={data.held.length} /><Kpi label="Billed amount" value={fmtINR(Math.round(data.amount))} /></div>
    {data.held.length > 0 && <><h3 className="h" style={{ marginTop: 12 }}>Held for review</h3><table className="t"><thead><tr><th>Connection</th><th>Reason</th><th>Consumption</th><th>Action</th></tr></thead><tbody>{data.held.map((h: any, i: number) => <tr key={i}><td>{h.connection}</td><td>{h.reason}</td><td>{h.kl}</td><td><button className="lnk" onClick={() => nav(h.action === 'Open tariff' ? '/billing/web-m3-12' : '/meters/web-m3-08')}>{h.action}</button></td></tr>)}</tbody></table></>}
    {c.step >= 5 && <div className="ban ok" role="status" style={{ marginTop: 12 }}>Bills issued. They are in Bills (cycle {c.label}); consumers see them in the app and portal.</div>}
    {data.can_run && c.step < 5 && <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
      {c.step === 1 && <Button size="small" isLoading={busy === 'close'} onClick={() => act('close')}>Close consumption</Button>}
      {c.step === 2 && <Button size="small" isLoading={busy === 'compute'} onClick={() => act('compute')}>Compute bills</Button>}
      {c.step === 3 && <><Button size="small" variant="secondary" onClick={() => act('reopen')}>Back to Consumption closed</Button><Button size="small" variant="secondary" onClick={() => toast.success('Recomputed', { description: 'Same result: no input changed.' })}>Recompute</Button><Button size="small" isLoading={busy === 'review'} onClick={() => act('review')}>Mark exceptions reviewed</Button></>}
      {c.step === 4 && <Button size="small" isLoading={busy === 'issue'} onClick={() => act('issue')}>Issue bills</Button>}</div>}
    {c.step >= 5 && <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}><Button size="small" onClick={() => nav('/billing?cycle=2612')}>Open bills</Button></div>}
  </Page>
}

export function Bills({ screen }: { screen: Screen }) {
  const qs = new URLSearchParams(location.search); const [cycle, setCycle] = useState(qs.get('cycle') || '2611'); const [state, setState] = useState(''); const [est, setEst] = useState(false)
  const sq = useScopeQ(); const { data, error, loading, reload } = useApi<any>(`/admin/wms/bills?limit=200&cycle=${cycle}${state ? '&state=' + state : ''}${est ? '&estimated=1' : ''}${sq ? '&' + sq : ''}`, [cycle, state, est, sq])
  const [sel, setSel] = useState<string | null>(null)
  useEffect(() => { if (screen.id === 'WEB-M3-16' && data?.data && !sel) setSel((data.data.find((b: any) => b.state === 'part-paid') || data.data.find((b: any) => b.balance > 0))?.id || null) }, [data]); const [pay, setPay] = useState(screen.id === 'WEB-M3-16')
  return <Page id={screen.id === 'WEB-M3-16' ? 'WEB-M3-14' : screen.id} title="Billing – bills" sub={`Jhansi · cycle ${cycle === '2611' ? 'Nov 2026' : 'Dec 2026'}`}
    actions={<select className="inp" aria-label="Cycle" value={cycle} onChange={e => setCycle(e.target.value)}><option value="2611">Cycle: Nov 2026</option><option value="2612">Cycle: Dec 2026</option></select>}>
    {loading && !data && <Loading />}{error && <ErrorBanner e={error} />}
    {data && !data.issued && <div className="ban info" role="status">Bills for this cycle are not issued yet. Run the cycle in Billing cycles; issued bills appear here.</div>}
    {data?.issued && <><div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12, marginBottom: 8 }}><Kpi label="Bills" value={fmtNum(data.count)} /><Kpi label="Billed" value={fmtINR(Math.round(data.totals.amount))} /><Kpi label="Collected" value={fmtINR(Math.round(data.totals.paid))} sub={(data.totals.paid / Math.max(1, data.totals.amount) * 100).toFixed(1) + ' %'} /></div>
      <DataTable exportName="bills" search="Bill no., connection or consumer" onRow={(b: any) => setSel(b.id)}
        pills={[...['paid', 'part-paid', 'unpaid'].map(s => ({ label: 'Payment: ' + s, active: state === s, onClick: () => setState(state === s ? '' : s) })), { label: 'Estimated', active: est, onClick: () => setEst(!est) }]}
        columns={[{ key: 'id', label: 'Bill no.' }, { key: 'connection', label: 'Connection' }, { key: 'name', label: 'Consumer' }, { key: 'kl', label: 'kL', render: (b: any) => <>{b.kl.toFixed(1)}{b.estimated && <> <Status v="estimated" label="Estimated" /></>}</> },
          { key: 'amount', label: 'Amount', render: (b: any) => rs(b.amount) }, { key: 'paid', label: 'Paid', render: (b: any) => rs(b.paid) }, { key: 'balance', label: 'Balance', render: (b: any) => rs(b.balance) }, { key: 'state', label: 'State', render: (b: any) => <Status v={b.state} /> }]} rows={data.data} /></>}
    <BillDrawer id={sel} onClose={() => { setSel(null); setPay(false) }} pay={pay} setPay={setPay} onPaid={reload} />
  </Page>
}
function BillDrawer({ id, onClose, pay, setPay, onPaid }: { id: string | null; onClose: () => void; pay: boolean; setPay: (b: boolean) => void; onPaid: () => void }) {
  const { data, error, reload } = useApi<any>(id ? `/admin/wms/bills/${id}` : null, [id]); const b = data?.bill
  const [f, setF] = useState({ amount: '', date: '2026-12-09', mode: 'Cash', ref: '', note: '', advance: false }); const [err, setErr] = useState<Record<string, string>>({})
  useEffect(() => { if (b) setF(x => ({ ...x, amount: b.balance.toFixed(2) })) }, [b?.id, b?.balance])
  const save = async () => { setErr({}); try { const r = await api<any>(`/admin/wms/bills/${id}/payments`, { method: 'POST', body: { ...f, amount: Number(f.amount) } }); toast.success(r.message); setPay(false); setF(x => ({ ...x, ref: '' })); reload(); onPaid() } catch (e: any) { setErr({ [e.details?.field || 'form']: e.message }) } }
  return <Drawer open={!!id} onOpenChange={o => !o && onClose()}><Drawer.Content data-screen-id={pay ? 'WEB-M3-16' : 'WEB-M3-14'}>
    <Drawer.Header><Drawer.Title>{pay ? 'Record payment' : 'Bill'} {id}</Drawer.Title></Drawer.Header>
    <Drawer.Body className="flex flex-col gap-3 overflow-y-auto">{error && <ErrorBanner e={error} />}{!b && !error && <Loading />}
      {b && !pay && <><dl className="kv"><dt>Consumer</dt><dd>{b.name} · {b.connection}</dd><dt>Period</dt><dd>{b.period}</dd><dt>Reading</dt><dd>{b.estimated ? `Estimated · 3-month average ${b.kl.toFixed(1)} kL (no valid read in cycle)` : `Actual · ${b.kl.toFixed(1)} kL`}</dd><dt>Due date</dt><dd>{fmtDate(b.due)}</dd><dt>Revision</dt><dd>v1</dd></dl>
        <table className="t"><thead><tr><th>Line</th><th style={{ textAlign: 'right' }}>₹</th></tr></thead><tbody>{b.lines.map((l: any) => <tr key={l.label}><td>{l.label}</td><td style={{ textAlign: 'right' }}>{l.amount.toFixed(2)}</td></tr>)}<tr><td><b>Total</b></td><td style={{ textAlign: 'right' }}><b>{b.amount.toFixed(2)}</b></td></tr>
          {data.payments.map((p: any) => <tr key={p.id}><td>Paid {fmtDate(p.date)} ({p.mode.toLowerCase()}, receipt {p.ref})</td><td style={{ textAlign: 'right' }}>−{p.amount.toFixed(2)}</td></tr>)}
          <tr><td>Balance</td><td style={{ textAlign: 'right' }}>{b.balance.toFixed(2)}</td></tr></tbody></table>
        <div><Status v={b.state} /></div>{b.estimated && <div className="ban info">Estimated bill – the next actual reading corrects the difference.</div>}</>}
      {b && pay && <><div className="subtle">{b.name} · {rs(b.amount)} · balance {rs(b.balance)}</div>
        <label className="fld"><span>Amount (₹)</span><input className="inp" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} /><small className="subtle">&gt; 0 and ≤ balance unless “advance” is ticked</small>{err.amount && <small role="alert" className="text-ui-fg-error">{err.amount}</small>}</label>
        <label style={{ display: 'flex', gap: 6 }}><input type="checkbox" checked={f.advance} onChange={e => setF({ ...f, advance: e.target.checked })} /> Advance (keep extra as credit)</label>
        <label className="fld"><span>Payment date</span><input className="inp" type="date" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} />{err.date && <small role="alert" className="text-ui-fg-error">{err.date}</small>}</label>
        <label className="fld"><span>Mode</span><select className="inp" value={f.mode} onChange={e => setF({ ...f, mode: e.target.value })}>{['Cash', 'Cheque', 'Demand draft', 'Bank transfer (NEFT)', 'UPI at counter'].map(m => <option key={m}>{m}</option>)}</select></label>
        <label className="fld"><span>Reference / receipt no.</span><input className="inp" value={f.ref} placeholder="R-55187" onChange={e => setF({ ...f, ref: e.target.value })} /><small className="subtle">Required; unique per ULB</small>{err.ref && <small role="alert" className="text-ui-fg-error">{err.ref}</small>}</label>
        {err.form && <div className="ban err" role="alert">{err.form}</div>}
        <div className="subtle" style={{ fontSize: 12 }}>Entries cannot be edited; use “Correct” with a reason.</div></>}
    </Drawer.Body>
    <Drawer.Footer>{!pay ? <>
      <Button size="small" variant="secondary" onClick={() => toast.info('Bill PDF', { description: 'Opens the print preview WEB-M3-15.' })}>Bill PDF</Button>{data?.can_pay && b?.balance > 0 && <Button size="small" onClick={() => setPay(true)}>Record payment</Button>}</>
      : <><Button size="small" variant="secondary" onClick={() => setPay(false)}>Cancel</Button><Button size="small" onClick={save}>Save payment</Button></>}</Drawer.Footer>
  </Drawer.Content></Drawer>
}
