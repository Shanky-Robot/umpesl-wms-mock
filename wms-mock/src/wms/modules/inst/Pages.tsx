// Trends workspace (M2-06, W-15), tag drawer, site graphs, equipment datasheets (CA-16, M5-10) and parameters (PRD 15.2, F-01..F-50).
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Drawer, toast } from '@medusajs/ui'
import { api } from '../../lib/api'
import { now } from '@mock/db'
import { Page, useApi, Loading, ErrorBanner, Status, DataTable } from '../shr/kit'
import { useSession } from '../../auth/session'
import { TsChart, istFmt, fmtV, type TSeries } from './TsChart'
import { InstrumentGraphs, PRESETS, useUnits, conv, download, toXls } from './Graphs'
import { EquipmentPanel } from './Equipment'
import { Fx, FORMULAS } from './Fx'
import reqs from '../../spec/generated/reqs.json'
import type { Screen } from '../../spec/registry'

const ULBS: [string, string][] = [['ulb_jhs', 'Jhansi'], ['ulb_lkp', 'Lakhimpur'], ['ulb_brl', 'Bareilly'], ['ulb_fkb', 'Farrukhabad'], ['ulb_etw', 'Etawah']]
/** Trends workspace: pick up to 8 tags; one tag shows its three graphs, several show side by side or overlaid (≤ 2 y-axes). */
export function TrendsWorkspace({ screen }: { screen: Screen }) {
  const { scope } = useSession(); const [ulb, setUlb] = useState(scope.ulb || 'ulb_etw'); const r = useApi<any>(`/admin/wms/instruments?ulb=${ulb}`, [ulb])
  const [sel, setSel] = useState<string[]>([]); const [span, setSpan] = useState(86400e3); const [view, setView] = useState<'three' | 'overlay'>('three'); const [series, setSeries] = useState<Record<string, any>>({}); const [units] = useUnits()
  useEffect(() => { if (r.data && !sel.length) setSel(r.data.data.filter((x: any) => /FIT 0|PIT 0|FIT 302|PIT 301/.test(x.tag)).slice(0, 2).map((x: any) => x.id)) }, [r.data])
  useEffect(() => { const t = now(); sel.forEach(id => { if (series[id + span]) return; api(`/admin/wms/instruments/series?id=${encodeURIComponent(id)}&from=${Math.round(t - span)}&to=${Math.round(t)}`).then(d => setSeries(s => ({ ...s, [id + span]: d }))) }) }, [sel, span])
  const toggle = (id: string) => setSel(s => s.includes(id) ? s.filter(x => x !== id) : s.length >= 8 ? (toast.warning('Up to 8 tags on one time axis'), s) : [...s, id])
  const ds = sel.map(id => series[id + span]).filter(Boolean)
  const unitOf = (d: any) => { const ul = d.type.units as string[]; return ul.includes(units[d.inst.type]) ? units[d.inst.type] : d.inst.unit }
  const axes = Array.from(new Set(ds.map(unitOf))); const tooMany = axes.length > 2
  const ov: TSeries[] = ds.filter(d => axes.indexOf(unitOf(d)) < 2).map((d, k) => ({ name: d.inst.tag + (d.inst.ulb !== ulb ? '' : ''), pts: d.live.map((p: any) => ({ ...p, v: conv(p.v, d.inst.unit, unitOf(d), d.inst.lo, d.inst.hi), min: undefined, max: undefined })), slot: (sel.indexOf(d.inst.id) % 8) + 1, axis: axes.indexOf(unitOf(d)) === 1 ? 'r' : 'l', unit: unitOf(d), step: d.inst.type === 'VLV' || d.inst.type === 'PUMP' }))
  const exp = (fmt: 'csv' | 'xls') => { if (!ds.length) return; const base = ds[0].live; const h = ['Time (IST)', ...ds.map(d => `${d.inst.tag} (${unitOf(d)})`)]; const rows = base.map((p: any, k: number) => [istFmt(p.t), ...ds.map(d => d.live[k]?.v == null ? '' : +conv(d.live[k].v, d.inst.unit, unitOf(d))!.toFixed(3))])
    fmt === 'csv' ? download('trend.csv', 'text/csv', [h, ...rows].map((x: any[]) => x.join(',')).join('\n')) : download('trend.xls', 'application/vnd.ms-excel', toXls(h, rows)); api('/admin/wms/instruments/export', { body: { ids: sel, from: ds[0].from, to: ds[0].to, format: fmt, rows: rows.length } }).then(() => toast.success('Export ready', { description: 'Exactly what is plotted · audit entry written.' })) }
  return <Page id={screen.id} title="Trends" sub="Instrument-wise graphs · any tag from 1 hour to 1 year · up to 8 tags on one time axis (M2-06, W-15, SRS-M2-006)">
    <div className="tw" data-testid="trends-ws">
      <aside className="card tw-pick" aria-label="Tags"><label className="fld" style={{ padding: 8 }}>Local body<select className="inp" value={ulb} onChange={e => { setUlb(e.target.value); setSel([]) }} data-testid="tw-ulb">{ULBS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        {!r.data ? <Loading /> : r.data.data.length === 0 ? <div className="subtle" style={{ padding: 8 }}>No tags in your scope.</div> : Object.entries(r.data.data.reduce((m: any, x: any) => ((m[x.site_label] = m[x.site_label] || []).push(x), m), {})).map(([site, list]: any) => <fieldset key={site} className="tw-site"><legend>{site}</legend>
          {list.map((x: any) => <label key={x.id} className="tw-tag"><input type="checkbox" checked={sel.includes(x.id)} onChange={() => toggle(x.id)} data-testid={'tw-' + x.tag.replace(/\W+/g, '-')} />{sel.includes(x.id) && <i className={'tsw s' + ((sel.indexOf(x.id) % 8) + 1)} />}<span><b>{x.tag}</b> <small>{x.type_label}</small></span><small className={x.state !== 'ok' ? 'stale' : ''}>{x.value === null ? 'no data' : `${fmtV(x.value, 1)} ${x.unit === 'state' ? '' : x.unit}`}</small></label>)}</fieldset>)}
      </aside>
      <div style={{ minWidth: 0 }}>
        {sel.length === 1 ? <InstrumentGraphs key={sel[0]} id={sel[0]} /> : sel.length === 0 ? <div className="tsc-na"><b>No tag picked</b><span>Pick one tag to see its Live, Simulated and Datasheet graphs, or several to compare them.</span></div> : <>
          <div className="ig-ctl"><div role="group" aria-label="Time range" className="ig-pills">{PRESETS.map(([l, s]) => <button key={l} className={'fpill ' + (span === s ? 'on' : '')} aria-pressed={span === s} onClick={() => setSpan(s)}>{l}</button>)}</div>
            <div role="group" aria-label="View" className="ig-pills">{([['three', 'Side by side'], ['overlay', 'Overlay']] as const).map(([k, l]) => <button key={k} className={'fpill ' + (view === k ? 'on' : '')} aria-pressed={view === k} onClick={() => setView(k)} data-testid={'tw-view-' + k}>{l}</button>)}</div><span style={{ flex: 1 }} />
            <Button size="small" variant="secondary" onClick={() => exp('csv')}>CSV</Button><Button size="small" variant="secondary" onClick={() => exp('xls')}>Excel</Button></div>
          {ds.length < sel.length ? <div className="ig-skel" aria-busy="true">{sel.map(k => <span key={k} className="skl" style={{ height: 150 }} />)}</div> : view === 'overlay' ? <>
            {tooMany && <div className="ban warn" role="note">At most 2 y-axes: tags in {axes.slice(2).join(', ')} are left out of the overlay. Use “Side by side”.</div>}
            <TsChart testid="tw-overlay" title={`Overlay · ${ov.length} tags`} series={ov} from={ds[0].from} to={ds[0].to} gaps={ds[0].gaps} footer={<>{ds[0].agg_label} · fixed colour per tag · left axis {axes[0]}{axes[1] ? `, right axis ${axes[1]}` : ''}</>} /></>
            : <div className="ig-three">{ds.map(d => <TsChart key={d.inst.id} title={`${d.inst.tag} · ${d.inst.site_label} (${unitOf(d)})`} series={[{ name: d.inst.tag, pts: d.live.map((p: any) => ({ ...p, v: conv(p.v, d.inst.unit, unitOf(d), d.inst.lo, d.inst.hi), min: conv(p.min, d.inst.unit, unitOf(d), d.inst.lo, d.inst.hi) ?? undefined, max: conv(p.max, d.inst.unit, unitOf(d), d.inst.lo, d.inst.hi) ?? undefined })), slot: (sel.indexOf(d.inst.id) % 8) + 1, unit: unitOf(d), step: d.inst.type === 'VLV' || d.inst.type === 'PUMP', states: d.inst.type === 'VLV' ? ['Closed', 'Open', 'Trip'] : d.inst.type === 'PUMP' ? ['Stopped', 'Running'] : undefined }]} from={d.from} to={d.to} gaps={d.gaps} late={d.late} markers={d.alarms} footer={d.agg_label} />)}</div>}
        </>}
      </div>
    </div>
  </Page>
}

/** Global tag drawer: opened from any live value (M2 pages, operator app) with the tag's own graphs. */
export function TagDrawerHost() {
  const [tag, setTag] = useState<{ id: string; kind: 'inst' | 'equip' } | null>(null)
  useEffect(() => { const f = (e: Event) => setTag((e as CustomEvent).detail); window.addEventListener('wms:tag', f); return () => window.removeEventListener('wms:tag', f) }, [])
  return <Drawer open={!!tag} onOpenChange={o => !o && setTag(null)}><Drawer.Content className="tag-drawer" data-testid="tag-drawer"><Drawer.Header><Drawer.Title>{tag?.kind === 'equip' ? 'Equipment' : 'Tag'} {tag?.id.replace(/^ulb_\w+:/, '')}</Drawer.Title></Drawer.Header>
    <Drawer.Body className="overflow-y-auto">{tag && (tag.kind === 'equip' ? <EquipmentPanel id={tag.id} compact /> : <InstrumentGraphs id={tag.id} compact />)}</Drawer.Body></Drawer.Content></Drawer>
}
export const openTag = (id: string, kind: 'inst' | 'equip' = 'inst') => window.dispatchEvent(new CustomEvent('wms:tag', { detail: { id, kind } }))

/** Instruments and equipment of one site, shown under the site and plant pages (M2-05, M2-09, M2-20) and on the asset card. */
export function SiteGraphs({ site, ulb, title = 'Instrument graphs' }: { site?: string; ulb?: string; title?: string }) {
  const r = useApi<any>(`/admin/wms/instruments?${site ? 'site=' + site : ''}${ulb ? '&ulb=' + ulb : ''}`, [site, ulb]); const e = useApi<any>(`/admin/wms/equipment${ulb ? '?ulb=' + ulb : ''}`, [ulb])
  const [open, setOpen] = useState<string | null>(null)
  if (!r.data) return null
  const list = r.data.data; const eq = (e.data?.data || []).filter((x: any) => !site || x.id.includes(site === 'TW3' ? 'JHS-P1' : '-'))
  return <section className="card site-graphs" data-testid="site-graphs"><div className="ch">{title} <small className="subtle">· every tag has Live, Simulated and Datasheet graphs (BA prompt v1.1 §8)</small></div><div className="cb">
    {list.length === 0 && <div className="subtle">No configured instruments here.</div>}
    <div className="sg-grid">{list.map((x: any) => <button key={x.id} className={'sg-it' + (open === x.id ? ' on' : '')} onClick={() => setOpen(open === x.id ? null : x.id)} aria-expanded={open === x.id} data-testid={'sg-' + x.tag.replace(/\W+/g, '-')}>
      <b>{x.tag}</b><small>{x.type_label}</small><span className={'sg-v ' + x.state}>{x.value === null ? 'No data received yet' : x.unit === 'state' ? (x.type === 'PUMP' ? (x.value ? 'Running' : 'Stopped') : ['Closed', 'Open', 'Trip'][x.value]) : `${fmtV(x.value, 2)} ${x.unit}`}</span><small>{x.state === 'stale' ? 'stale · ' : ''}{istFmt(Date.parse(x.received_at))} IST</small></button>)}</div>
    {open && <div style={{ marginTop: 12 }}><InstrumentGraphs key={open} id={open} compact /></div>}
    {eq.length > 0 && <div style={{ marginTop: 12 }}><b style={{ fontWeight: 500 }}>Electrical equipment</b> {eq.map((x: any) => <button key={x.id} className="btn btn-secondary" style={{ margin: 4 }} onClick={() => openTag(x.id, 'equip')}>{x.name}</button>)}</div>}
  </div></section>
}

/** ADD-05 Settings › Energy › Equipment datasheets (CA-16, M5-10). */
export function Datasheets({ screen }: { screen: Screen }) {
  const r = useApi<any>('/admin/wms/datasheets'); const [edit, setEdit] = useState<any>(null)
  if (!r.data) return <Page id={screen.id} title="Equipment datasheets">{r.error ? <ErrorBanner e={r.error} /> : <Loading />}</Page>
  const d = r.data
  const save = async () => { try { await api(`/admin/wms/datasheets/${edit.row}`, { method: 'PUT', body: { shutoff_m: +edit.shutoff_m, duty_lpm: +edit.duty_lpm, head_m: +edit.head_m, max_lpm: +edit.max_lpm } }); toast.success('Pump curve saved', { description: 'Audit entry written (Asset › Pump curve).' }); setEdit(null); r.reload() } catch (e: any) { toast.error(e.message) } }
  const flag = async (ulb: string, on: boolean) => { try { await api('/admin/wms/datasheets/eff-flag', { body: { ulb, on } }); r.reload(); toast.success(`Efficiency flag ${on ? 'on' : 'off'} for ${ulb.slice(4).toUpperCase()}`) } catch (e: any) { toast.error(e.message) } }
  return <Page id={screen.id} title={<>Equipment datasheets</>} sub="Settings › Energy · rated values and pump curves from the electrical data received 12-12-2026 (CA-16, M5-10, F-34, F-35)">
    <div className="ban info" role="note">Pump rows are the 13 rows of <b>Summary_ULB_Pump_Details_NRW_Electrical.xlsx</b>. Curves use F-34 (shut-off and duty point) and F-35 (BEP = duty point). Motor data from the sheets: {d.motor}. <b>Datasheet awaited</b> (no electrical data received): {d.awaited.join(', ')}.</div>
    <DataTable rows={d.pumps} rowKey={(x: any) => String(x.row)} exportName="pump-datasheets" columns={[
      { key: 'row', label: '#' }, { key: 'ulb', label: 'ULB' }, { key: 'type', label: 'Type' }, { key: 'kw', label: 'kW' }, { key: 'duty_lpm', label: 'Duty LPM', render: (x: any) => x.duty_lpm.toLocaleString('en-IN') }, { key: 'head_m', label: 'Head m' },
      { key: 'max_lpm', label: 'Max LPM', render: (x: any) => Math.round(x.max_lpm).toLocaleString('en-IN') }, { key: 'shutoff_m', label: 'Shut-off m' }, { key: 'motor_eff', label: 'Motor η %' }, { key: 'pump_eff', label: 'Pump η %' },
      { key: 'st', label: 'Status', render: (x: any) => <>{x.ulb_code ? <Status v="ok" label="Curve saved" /> : <Status v="info" label="Datasheet received" />}{x.edited && <Status v="pending" label="Edited" />}{x.note && <span title={x.note}> ⚠</span>}</> },
      { key: 'src', label: 'Source file', render: (x: any) => <small>{x.file.split('/').slice(-1)[0]}</small> },
      { key: 'act', label: '', render: (x: any) => d.can_edit ? <button className="lnk" onClick={() => setEdit({ ...x })}>Edit curve points</button> : null }]} />
    {edit && <div className="card" style={{ padding: 16, marginTop: 12 }} data-testid="curve-edit"><h3 className="h">Pump curve · {edit.ulb} {edit.type} <Fx id="F-34" /></h3><div className="g4">
      {(['shutoff_m', 'duty_lpm', 'head_m', 'max_lpm'] as const).map(k => <label key={k} className="fld">{({ shutoff_m: 'Shut-off head (m)', duty_lpm: 'Duty flow (LPM)', head_m: 'Duty head (m)', max_lpm: 'Maximum discharge (LPM)' })[k]}<input className="inp" type="number" value={edit[k]} onChange={e => setEdit({ ...edit, [k]: e.target.value })} /></label>)}</div>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}><Button size="small" onClick={save}>Save curve (audited)</Button><Button size="small" variant="secondary" onClick={() => setEdit(null)}>Cancel</Button></div></div>}
    <h3 className="h" style={{ marginTop: 16 }}>Efficiency flag per ULB (M5-10)</h3>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{ULBS.map(([k, l]) => { const on = !!d.eff_flag[k]; return <button key={k} role="switch" aria-checked={on} className={'btn ' + (on ? 'btn-primary' : 'btn-secondary')} onClick={() => flag(k, !on)} data-testid={'eff-' + k}>{on ? '● ' : '○ '}{l}</button> })}</div>
    <div className="subtle" style={{ fontSize: 12 }}>Goes on only where a pump curve is saved; Jhansi has no datasheet yet, so it stays off.</div>
    <h3 className="h" style={{ marginTop: 16 }}>Other electrical equipment</h3>
    <DataTable rows={d.equipment} rowKey={(x: any) => x.id} columns={[{ key: 'ulb', label: 'ULB', render: (x: any) => x.ulb.slice(4).toUpperCase() }, { key: 'kind', label: 'Equipment' }, { key: 'make', label: 'Make and model' },
      { key: 'rated', label: 'Rated values', render: (x: any) => <small>{x.rated.map((r: string[]) => `${r[0]}: ${r[1]}`).join(' · ')}</small> }, { key: 'src', label: 'Source file and page', render: (x: any) => <small>{x.src.split('/').slice(-1)[0]}</small> },
      { key: 'status', label: 'Status', render: (x: any) => <Status v={x.status === 'Datasheet awaited' ? 'pending' : 'ok'} label={x.status} /> }, { key: 'g', label: '', render: (x: any) => <button className="lnk" onClick={() => openTag(x.id, 'equip')}>Graphs</button> }]} />
    <p className="subtle" style={{ fontSize: 12 }}>18 of the 29 electrical datasheet PDFs and all three instrument datasheets are scanned images; their values were read from the summary workbook, the text-layer sheets and BA prompt v1.1 and must be keyed in by hand. <Link to="/energy/web-en-05">Equipment performance ›</Link></p>
  </Page>
}

/** ADD-06 Settings › Parameters: every PRD 15.2 default and the Settings column of F-01..F-50 (BA prompt v1.1 §10). */
export function Parameters({ screen }: { screen: Screen }) {
  const R = reqs as any; const [q, setQ] = useState('')
  const rows = useMemo(() => [...R.defaults.map((x: any, k: number) => ({ id: 'D-' + (k + 1), source: 'PRD 15.2', name: x.setting, value: x.default, editor: /Super Admin/.test(x.default) ? 'Super Admin' : 'Super Admin, Project Admin (audited)', feeds: x.basis })),
    ...R.formulas.filter((f: any) => f.settings).flatMap((f: any) => f.settings.split(/;\s(?=[A-Z])/).map((s: string, k: number) => { const m = s.match(/^(.*?) = (.*?)(?: \((.*)\))?$/); return { id: `${f.id}.${k + 1}`, source: f.id, name: m ? m[1] : s, value: m ? m[2] : '', editor: m && /editable in the WMS/.test(m[3] || '') ? 'Super Admin, Project Admin (audited)' : 'Fixed', feeds: `${f.id} ${f.title} · ${f.reqs.split('·')[0]}` } }))]
    .filter((x: any) => !q || JSON.stringify(x).toLowerCase().includes(q.toLowerCase())), [q])
  return <Page id={screen.id} title="Parameters and defaults" sub="Every configurable default in PRD 15.2 and the Settings column of formulas F-01 to F-50, with its default, who may edit it and what it feeds">
    <input className="inp" placeholder="Search parameters" value={q} onChange={e => setQ(e.target.value)} style={{ maxWidth: 320, marginBottom: 8 }} aria-label="Search parameters" />
    <DataTable rows={rows} rowKey={(x: any) => x.id} pageSize={50} exportName="parameters" columns={[{ key: 'source', label: 'Source', render: (x: any) => x.source.startsWith('F-') ? <>{x.source} <Fx id={x.source} /></> : x.source }, { key: 'name', label: 'Parameter' }, { key: 'value', label: 'Default and unit' }, { key: 'editor', label: 'Who may edit' }, { key: 'feeds', label: 'Feeds / basis' }]} />
  </Page>
}
export { FORMULAS }
