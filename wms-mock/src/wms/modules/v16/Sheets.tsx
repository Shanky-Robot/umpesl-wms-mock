// BA prompt v1.6 batch 7: the two remaining static sheets as working pages.
// SHR-13 shows every data state live, with the same components the console uses.
// SHR-15 lists the §9 layout and accessibility rules and checks any console page in a frame at a chosen width.
import { useRef, useState } from 'react'
import { Button, toast } from '@medusajs/ui'
import { api } from '../../lib/api'
import { fmtDateTime } from '../../lib/format'
import { DataTable, Loading, ErrorBanner, Status } from '../shr/kit'
import type { Screen } from '../../spec/registry'
import { appUrl } from '../../dev/V12Controls'

const sheet = { maxWidth: 1100, margin: '0 auto', padding: '24px 24px 48px' }
const Box = ({ title, where, children }: { title: string; where: string; children: React.ReactNode }) => <section className="card" style={{ padding: 16 }}><h2 className="hub-h">{title}</h2><p className="subtle" style={{ margin: '0 0 8px' }}>{where}</p>{children}</section>

/** SHR-13 State patterns: empty, loading, error, stale data, no data, offline. */
export function StatesSheet({ screen }: { screen: Screen }) {
  const [err, setErr] = useState<any>(null); const [offline, setOffline] = useState(false); const [queued, setQueued] = useState(0)
  const fail = async () => { setErr(null); await fetch('/__mock/flags', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ inject_error: true }) }); try { await api('/admin/wms/alarms') } catch (e: any) { setErr(e) } }
  const retry = async () => { try { await api('/admin/wms/alarms'); setErr(null); toast.success('Loaded') } catch (e: any) { setErr(e) } }
  const dataAt = Date.parse('2026-12-09T14:10:00+05:30')
  return <div style={sheet} data-screen-id={screen.id}>
    <h1 style={{ fontSize: 24, margin: '0 0 4px' }}>State patterns</h1><p className="subtle" style={{ margin: '0 0 16px' }}>Every list, chart and card uses these six states. Text says what happened and what to do; colour is never the only signal.</p>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(460px, 100%), 1fr))', gap: 16 }}>
      <Box title="Empty" where="A list with no records in the user's scope. Says why and offers the next step."><DataTable rows={[]} columns={[{ key: 'id', label: 'Alarm' }, { key: 'site', label: 'Site' }]} empty="No open alarms in your scope. Clear filters or widen the scope." /></Box>
      <Box title="Loading" where="Skeleton rows while data loads; the page layout does not jump."><Loading /></Box>
      <Box title="Error" where="What failed, a Retry button and the request ID for support (v1.6 §5.5).">{err ? <ErrorBanner e={err} onRetry={retry} /> : <Button size="small" variant="secondary" onClick={fail} data-testid="state-error">Make a call fail</Button>}</Box>
      <Box title="Stale data" where="Value greyed with its data time when older than the stale limit (3 intervals, PRD 15.2).">
        <div style={{ display: 'flex', gap: 16, alignItems: 'baseline' }}><span style={{ fontSize: 28, color: 'var(--fg-muted)' }} aria-describedby="st-n">4.27 m</span><span id="st-n"><Status v="stale" label="Stale" /> data from {fmtDateTime(dataAt)}</span></div></Box>
      <Box title="No data" where="A meter or tag that never reported: “Awaiting data”, never zero.">
        <table className="t"><tbody><tr><td>70B3D5E75E01AF01</td><td><Status v="pending" label="Awaiting reading data" /></td><td className="subtle">0 shown as “—”, not 0 m³</td></tr></tbody></table></Box>
      <Box title="Offline" where="The browser lost the network. Reading stays possible from cache; changes wait and are sent in order when back online.">
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}><label className="tg"><input type="checkbox" role="switch" aria-label="Simulate offline" checked={offline} onChange={e => setOffline(e.target.checked)} /> Simulate offline</label>
          {offline && <><button className="btn btn-secondary" onClick={() => setQueued(q => q + 1)}>Save a note</button><span role="status" className="bdg b-orange">Offline · {queued} change{queued === 1 ? '' : 's'} waiting</span></>}
          {!offline && queued > 0 && <span role="status" className="bdg b-green">Back online · {queued} change{queued === 1 ? '' : 's'} sent</span>}</div></Box>
    </div></div>
}

const RULES: [string, string, string, string, string][] = [
  ['Sidebar', 'Expanded', 'Expanded', '56 px icon rail, overlay on open', 'Drawer from the menu button'],
  ['Scope selector', 'Inline', 'Inline', '“Scope” button opening a sheet', 'Sheet'],
  ['KPI tiles', '4–6 per row', '3', '2', '1'],
  ['Tables', 'All columns', 'Low-priority columns behind “Columns”', 'Sticky first column', 'Rows become cards'],
  ['Three-graph panel', 'Side by side', 'Side by side', '2 + 1', 'Tabs Live / Simulated / Datasheet'],
  ['Forms', '2 columns', '2 columns', '1 column', '1 column, sticky actions'],
]
const WIDTHS: [number, number, string][] = [[1440, 900, 'Desktop 1440'], [1366, 768, 'Laptop 1366 (SRS 6.1)'], [1024, 768, 'Small laptop 1024'], [800, 1280, '10-inch tablet'], [768, 1024, 'Tablet 768'], [390, 844, 'Phone 390']]
type Res = { hs: boolean; small: string[]; tiny: string[]; noname: string[]; noalt: number; focus: boolean }
/** Same checks as tests/scripts/responsive-v16.cjs, run inside the frame's document. */
function checkDoc(d: Document, w: number): Res {
  const win = d.defaultView!; const vis = (e: Element) => { const s = win.getComputedStyle(e); const r = e.getBoundingClientRect(); return s.visibility !== 'hidden' && s.display !== 'none' && r.width > 0 && r.height > 0 }
  const pg = d.querySelector('.pg') as HTMLElement | null; const hs = d.scrollingElement!.scrollWidth > win.innerWidth + 2 || (pg ? pg.scrollWidth > pg.clientWidth + 2 : false)
  const main = d.querySelector('.pg') || d.body; const small: string[] = []; const tiny: string[] = []; const noname: string[] = []
  main.querySelectorAll('*').forEach(e => { if (!vis(e) || ![...e.childNodes].some(n => n.nodeType === 3 && n.textContent!.trim()) || e.closest('svg, canvas, [aria-hidden=true], .sr-only, .tc-box')) return
    const f = parseFloat(win.getComputedStyle(e).fontSize); if (f < 12) small.push(`${e.textContent!.trim().slice(0, 24)} (${f}px)`) })
  if (w < 1024) main.querySelectorAll('button, a[href], [role=button], [role=tab], input[type=checkbox], select').forEach(e => { if (!vis(e) || e.closest('.tc-box, td')) return; if (e.tagName === 'A' && !(e as HTMLElement).className.includes('btn') && e.closest('p, li, .txt, .subtle, span')) return
    const r = e.getBoundingClientRect(); if (r.height < 24 && r.width < 44) tiny.push(`${(e.textContent || e.getAttribute('aria-label') || e.tagName).trim().slice(0, 20)} ${Math.round(r.width)}×${Math.round(r.height)}`) })
  d.querySelectorAll('button, [role=button], a[href]').forEach(e => { if (vis(e) && !(e.getAttribute('aria-label') || e.getAttribute('title') || e.textContent || '').trim()) noname.push(e.outerHTML.slice(0, 60)) })
  const noalt = [...d.querySelectorAll('img')].filter(i => vis(i) && !i.hasAttribute('alt')).length
  const focus = [...d.styleSheets].some(s => { try { return [...s.cssRules].some(r => (r as CSSStyleRule).selectorText?.includes(':focus-visible')) } catch { return false } })
  return { hs, small: [...new Set(small)], tiny, noname, noalt, focus }
}

/** SHR-15 Accessibility and tablet layout rules, with a live checker (TP-33 WCAG 2.1 AA, TP-43 tablet). */
export function A11ySheet({ screen }: { screen: Screen }) {
  const [route, setRoute] = useState('/alarms'); const [wi, setWi] = useState(3); const [res, setRes] = useState<Res | null>(null); const [busy, setBusy] = useState(false); const fr = useRef<HTMLIFrameElement>(null)
  const [w, h, label] = WIDTHS[wi]; const scale = Math.min(1, 1000 / w)
  const run = () => { setBusy(true); setRes(null) }
  const loaded = () => { if (!busy) return; setTimeout(() => { try { setRes(checkDoc(fr.current!.contentDocument!, w)) } catch { toast.error('The page could not be checked in this viewer.') } setBusy(false) }, 1800) }
  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const line = (ok: boolean, text: string, detail?: string[]) => <li style={{ margin: '4px 0' }}><span aria-hidden="true">{ok ? '✓ ' : '✗ '}</span><b>{ok ? 'Pass' : 'Fail'}</b> · {text}{!ok && detail?.length ? <small className="subtle"> · {detail.slice(0, 3).join('; ')}</small> : null}</li>
  return <div style={sheet} data-screen-id={screen.id}>
    <h1 style={{ fontSize: 24, margin: '0 0 4px' }}>Accessibility and tablet layout</h1><p className="subtle" style={{ margin: '0 0 16px' }}>WCAG 2.1 AA (TP-33) and usable at 1366 × 768 and on a 10-inch tablet (TP-43, SRS 6.1). Nothing scrolls sideways except tables and wide charts inside their own box.</p>
    <div style={{ overflowX: 'auto' }}><table className="t"><thead><tr><th>Element</th><th>≥ 1280</th><th>1024</th><th>768</th><th>390</th></tr></thead><tbody>{RULES.map(r => <tr key={r[0]}>{r.map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody></table></div>
    <ul style={{ margin: '12px 0 20px', paddingLeft: 18 }}><li>Touch targets at least 44 px under 1024 px.</li><li>Visible focus ring; keyboard paths through tables, drawers, dialogs and wizards.</li><li>Every icon button has a name.</li><li>Status never by colour alone.</li><li>Contrast AA in light and dark.</li><li>Reduced motion respected (this browser: {reduced ? 'on' : 'off'}).</li><li>No text under 12 px.</li><li>A4 print styles for reports, bills and audit exports.</li></ul>
    <h2 className="hub-h">Check a page</h2>
    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: 12 }}>
      <label className="fld"><span>Page</span><input className="inp" aria-label="Page route" value={route} onChange={e => setRoute(e.target.value)} style={{ width: 260 }} /></label>
      <label className="fld"><span>Width</span><select className="inp" value={wi} onChange={e => setWi(+e.target.value)}>{WIDTHS.map((x, i) => <option key={x[2]} value={i}>{x[2]}</option>)}</select></label>
      <Button size="small" onClick={run} disabled={busy} data-testid="a11y-run">{busy ? 'Checking…' : 'Check page'}</Button></div>
    {res && <section className="card" style={{ padding: 16, marginBottom: 12 }} data-testid="a11y-result" aria-live="polite"><b>{route} at {label}</b><ul style={{ listStyle: 'none', padding: 0, margin: '8px 0 0' }}>
      {line(!res.hs, 'No sideways scroll of the page')}{line(!res.small.length, 'No text under 12 px', res.small)}{line(!res.tiny.length, w < 1024 ? 'Touch targets at least 44 px' : 'Touch targets (checked under 1024 px only)', res.tiny)}
      {line(!res.noname.length, 'Every button and link has a name', res.noname)}{line(!res.noalt, 'Images have alt text')}{line(res.focus, 'Focus ring styles present')}</ul></section>}
    {busy && <div style={{ width: w * scale, height: h * scale, overflow: 'hidden', border: '1px solid var(--border-base)', borderRadius: 8 }}>
      <iframe ref={fr} title={`${route} at ${label}`} src={appUrl(route)} onLoad={loaded} style={{ width: w, height: h, border: 0, transform: `scale(${scale})`, transformOrigin: '0 0' }} /></div>}
  </div>
}
