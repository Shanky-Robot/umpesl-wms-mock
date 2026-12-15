// Edit dashboard mode — PROPOSED (not in PRD v2.4.1 or SRS v1.3; needs a change request). BA prompt v1.0 §5.
// Cards on a 12-column grid: drag to reorder (keyboard: ← →), size S/M/L/full, settings gear, remove ×; card catalogue;
// custom data card from WMS data only; "Save as my layout", "Reset to role default", SA/PA "Save as default for role"
// (maker-checker), share link (TP-52) carrying layout + filters. Layouts persist in browser storage (mock only).
import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, Drawer, toast } from '@medusajs/ui'
import { api } from '../../lib/api'
import { useSession } from '../../auth/session'
import { safeStorage } from '@mock/storage'
import { expFeaturesOn } from '@mock/projects'
import { fmtDateTime, fmtNum } from '../../lib/format'
import { useLevels } from '../../lib/levels'
import { Sparkline } from './Spark'
import { ACTIONABLE, isActionable } from './cards'

export type Size = 'S' | 'M' | 'L' | 'F'
export interface Card { id: string; type: string; size: Size; title?: string; cfg?: Record<string, any> }
export interface CardDef { type: string; group: string; title: string; size: Size; exp?: boolean; nrw?: boolean; level?: 'dma' | 'sub'; bare?: boolean; tall?: boolean; render: (c: Card, ctx: Ctx) => React.ReactNode; help?: string }
export interface Ctx { data: any; nav: (to: string) => void; role: string; L: (k: any, pl?: boolean) => string; showDate: boolean }
const SPAN: Record<Size, number> = { S: 3, M: 4, L: 6, F: 12 }
const SIZE_LABEL: Record<Size, string> = { S: 'Small', M: 'Medium', L: 'Large', F: 'Full width' }
const uid = () => 'c' + Math.random().toString(36).slice(2, 8)
const LKEY = (dash: string, user: string, project: string) => `wms-dash:${project}:${user}:${dash}`
export const resetAllLayouts = () => { for (const k of safeStorage.keys().filter(k => k.startsWith('wms-dash:'))) safeStorage.del(k) }

export function DashEditor({ dash, defs, defaults, data, title, sub, actions, narrow }: { dash: string; defs: CardDef[]; defaults: (role: string, has: (k: 'dma' | 'sub') => boolean) => Card[]; data: any; title: React.ReactNode; sub?: React.ReactNode; actions?: React.ReactNode; narrow?: boolean }) {
  const { user, project } = useSession(); const nav = useNavigate(); const lv = useLevels(); const [sp, setSp] = useSearchParams()
  const role = user?.role || 'VW'
  const [server, setServer] = useState<{ default: Card[] | null; can_set_default: boolean } | null>(null)
  useEffect(() => { api<any>(`/admin/wms/dashboard-layouts/${dash}`).then(setServer).catch(() => setServer({ default: null, can_set_default: false })) }, [dash, project, user?.id])
  const allowed = (d: CardDef | undefined) => !!d && !(d.nrw && role === 'VW') && !(d.level === 'dma' && !lv.on('dma')) && !(d.level === 'sub' && !(lv.on('dma') && lv.on('sub')))
  const roleDefault = useMemo(() => (server?.default || defaults(role, k => lv.on(k))).filter(c => c.type === 'custom' ? !(c.cfg?.source === 'balance' && role === 'VW') : allowed(defs.find(d => d.type === c.type))), [server, role, project])
  const shared = sp.get('layout')
  const [cards, setCards] = useState<Card[] | null>(null); const [edit, setEdit] = useState(false); const [dirty, setDirty] = useState(false)
  const [cat, setCat] = useState(false); const [gear, setGear] = useState<Card | null>(null); const [custom, setCustom] = useState<Card | null>(null); const [dragId, setDragId] = useState<string | null>(null); const [over, setOver] = useState<string | null>(null)
  const [forRole, setForRole] = useState<string>(role === 'SA' || role === 'PA' ? 'UA' : role)
  useEffect(() => {
    if (!user || !server) return
    if (shared) { try { const s = JSON.parse(decodeURIComponent(escape(atob(shared)))); setCards((s.cards as Card[]).filter(c => c.type === 'custom' || allowed(defs.find(d => d.type === c.type)))); return } catch { toast.error('The share link is damaged; showing your own layout.') } }
    const raw = safeStorage.get(LKEY(dash, user.id, project)); let mine: Card[] | null = null; try { mine = raw ? JSON.parse(raw) : null } catch { mine = null }
    setCards(mine || roleDefault)
  }, [user?.id, project, server, shared])
  if (!cards) return null
  const ctx: Ctx = { data, nav, role, L: lv.L, showDate: true }
  const upd = (next: Card[]) => { setCards(next); setDirty(true) }
  const move = (id: string, dir: -1 | 1) => { const i = cards.findIndex(c => c.id === id); const j = i + dir; if (j < 0 || j >= cards.length) return; const n = [...cards]; [n[i], n[j]] = [n[j], n[i]]; upd(n) }
  const drop = (target: string) => { if (!dragId || dragId === target) return; const n = cards.filter(c => c.id !== dragId); const i = n.findIndex(c => c.id === target); n.splice(i, 0, cards.find(c => c.id === dragId)!); upd(n); setDragId(null); setOver(null) }
  const saveMine = () => { safeStorage.set(LKEY(dash, user!.id, project), JSON.stringify(cards)); setDirty(false); setEdit(false); if (shared) { sp.delete('layout'); setSp(sp, { replace: true }) } toast.success('Saved as my layout', { description: 'Kept in this browser (mock only). It stays after a reload.' }) }
  const resetRole = () => { safeStorage.del(LKEY(dash, user!.id, project)); setCards(roleDefault); setDirty(false); toast.success('Reset to role default') }
  const saveDefault = async () => { try { const r = await api<any>(`/admin/wms/dashboard-layouts/${dash}/default`, { method: 'PUT', body: { role: forRole, cards } }); toast.success('Submitted for approval', { description: `${r.approval_request?.id} · role default for ${forRole} changes once a second admin approves (CA-11).` }) } catch (e: any) { toast.error(e.message) } }
  const shareLink = () => { const enc = btoa(unescape(encodeURIComponent(JSON.stringify({ cards })))); const url = location.origin + location.pathname + '?' + new URLSearchParams({ ...Object.fromEntries(sp), layout: enc }).toString(); navigator.clipboard?.writeText(url).catch(() => {}); toast.success('Share link copied (TP-52)', { description: 'It carries this layout and the filters. The receiver sees only data inside their own scope.' }) }
  const add = (d: CardDef) => { if (d.exp && !expFeaturesOn(project)) { toast.info('EXP card', { description: 'EXP features are off for this project. Turn them on in Demo controls.' }); return } upd([...cards, { id: uid(), type: d.type, size: narrow ? 'F' : d.size }]); setCat(false); toast.success(`Added “${d.title}”`) }
  const groups = [...new Set(defs.map(d => d.group))]
  return (<div className="pg" data-screen-id={undefined}>
    {shared && <div className="ban info" role="status" style={{ marginBottom: 8 }}>Shared view (TP-52): this layout came from a share link. Data is limited to your own scope. <button className="lnk" onClick={saveMine}>Save as my layout</button> · <button className="lnk" onClick={() => { sp.delete('layout'); setSp(sp, { replace: true }) }}>Back to my layout</button></div>}
    <div className="ctr"><div className="p">
      <div className="ph"><div><h1 style={{ fontSize: 18, fontWeight: 500 }}>{title}</h1>{sub && <div className="sub">{sub}</div>}</div>
        <div className="act flex gap-2 flex-wrap" style={{ alignItems: 'center' }}>
          {!edit && actions}
          {!edit && <Button size="small" variant="secondary" onClick={shareLink}>Share link</Button>}
          {!edit ? <Button size="small" variant="secondary" onClick={() => setEdit(true)} data-testid="edit-dashboard">Edit dashboard <span className="proposed-badge">Proposed</span></Button> : <>
            <Button size="small" variant="secondary" onClick={() => setCat(true)} data-testid="add-card">Add card</Button>
            <Button size="small" variant="secondary" onClick={() => setCustom({ id: uid(), type: 'custom', size: narrow ? 'F' : 'M', cfg: { source: 'scada', tag: 'PIT 301', measure: 'latest', period: 'today', scope: 'mine', visual: 'number', showDate: true } })} data-testid="custom-card">Custom data card</Button>
            <Button size="small" variant="secondary" onClick={resetRole}>Reset to role default</Button>
            {server?.can_set_default && <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><select className="inp" aria-label="Role for the default" value={forRole} onChange={e => setForRole(e.target.value)}>{['PA', 'MG', 'DE', 'UA', 'CR', 'FE', 'VW'].map(r => <option key={r}>{r}</option>)}</select><Button size="small" variant="secondary" onClick={saveDefault}>Save as default for role</Button></span>}
            <Button size="small" onClick={saveMine} data-testid="save-layout">Save as my layout</Button>
            <Button size="small" variant="transparent" onClick={() => { setEdit(false); if (dirty) { const raw = safeStorage.get(LKEY(dash, user!.id, project)); setCards(raw ? JSON.parse(raw) : roleDefault); setDirty(false) } }}>Cancel</Button></>}
        </div></div>
      {edit && <div className="ban warn" role="note" style={{ marginBottom: 10 }}><span className="proposed-badge">Proposed</span> Dashboard customisation is not in PRD v2.4.1 or SRS v1.3 and needs a change request. Drag a card by its handle (or use ← → on the handle), change its size, open its settings, or remove it.</div>}
      {cards.length === 0 ? <div className="dempty" data-testid="dash-empty"><p>This dashboard has no cards.</p><Button size="small" onClick={() => { setEdit(true); setCat(true) }}>Add card</Button></div> :
        <div className="dgrid" data-testid="dash-grid" style={narrow ? { gridTemplateColumns: '1fr' } : undefined}>
          {cards.map(c => { const d = defs.find(x => x.type === c.type); const isCustom = c.type === 'custom'
            const blocked = !isCustom && (!d || !allowed(d)); const expOff = d?.exp && !expFeaturesOn(project)
            return <div key={c.id} className={'dcard' + (edit ? ' editing' : '') + (d?.bare && !edit ? ' is-bare' : '') + (over === c.id ? ' drag-over' : '')} style={{ gridColumn: narrow ? 'auto' : `span ${SPAN[c.size]}`, gridRow: d?.tall && !narrow && c.size !== 'F' ? 'span 2' : undefined }} data-card={c.type} data-size={c.size}
              draggable={edit} onDragStart={() => setDragId(c.id)} onDragOver={e => { if (edit) { e.preventDefault(); setOver(c.id) } }} onDragLeave={() => setOver(null)} onDrop={() => drop(c.id)}>
              {!(d?.bare && !edit) && <div className="dc-h">
                {edit && <button className="handle" aria-label={`Move ${c.title || d?.title || 'card'} (use arrow keys)`} title="Drag to reorder" onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); move(c.id, -1) } if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); move(c.id, 1) } }}>⠿</button>}
                <b>{c.title || (isCustom ? c.cfg?.title || 'Custom data card' : d?.title)}</b>{d?.exp && <span className="exptag">EXP</span>}{isCustom && <span className="proposed-badge">Custom</span>}{!isCustom && data?.scope?.dma_id && data.ulb_level?.includes(c.type) && <span className="bdg b-grey" data-ulb-level title={`This card does not split by ${lv.L('dma')}; it shows the whole ${lv.L('ulb')}.`}>ULB-level figure</span>}
                {edit && <span className="dc-tools">
                  {!narrow && <select aria-label="Card size" value={c.size} onChange={e => upd(cards.map(x => x.id === c.id ? { ...x, size: e.target.value as Size } : x))}>{(Object.keys(SPAN) as Size[]).map(s => <option key={s} value={s}>{s === 'F' ? 'Full' : s}</option>)}</select>}
                  <button aria-label="Card settings" title="Settings" onClick={() => isCustom ? setCustom(c) : setGear(c)}>⚙</button>
                  <button aria-label="Remove card" title="Remove" onClick={() => upd(cards.filter(x => x.id !== c.id))}>×</button></span>}
              </div>}
              {blocked ? <div className="txt s" role="note">Not available for your role.</div> : expOff ? <div className="txt s" role="note">EXP feature: off for this project.</div> : isCustom ? <CustomCard c={c} /> : d!.render(c, { ...ctx, showDate: c.cfg?.showDate !== false })}
            </div> })}
        </div>}
    </div></div>
    <Drawer open={cat} onOpenChange={setCat}><Drawer.Content><Drawer.Header><Drawer.Title>Add a card</Drawer.Title></Drawer.Header>
      <Drawer.Body className="overflow-y-auto">{groups.map(g => <div key={g} style={{ marginBottom: 14 }}><div className="np-sub" style={{ fontWeight: 500, marginBottom: 6 }}>{g}</div><div className="cat-grid">
        {defs.filter(d => d.group === g).map(d => { const no = !allowed(d); return <button key={d.type} className="cat-item" aria-disabled={no} onClick={() => no ? toast.info('Not available for your role', { description: d.nrw ? 'The Viewer never sees NRW or leak figures.' : `This project has no ${lv.L('dma')} level.` }) : add(d)} data-cat={d.type}>
          <b style={{ fontWeight: 500 }}>{d.title}</b> {d.exp && <span className="exptag">EXP</span>}{!no && isActionable(d.type, role) && <span className="st-chip st-ok" title={ACTIONABLE[d.type].why} style={{ marginLeft: 6 }}>Actionable for you</span>}<div className="txt s">{no ? 'Not available for your role' : d.help || SIZE_LABEL[d.size]}</div></button> })}</div></div>)}</Drawer.Body>
      <Drawer.Footer><Button variant="secondary" onClick={() => setCat(false)}>Close</Button></Drawer.Footer></Drawer.Content></Drawer>
    <Drawer open={!!gear} onOpenChange={o => !o && setGear(null)}><Drawer.Content><Drawer.Header><Drawer.Title>Card settings</Drawer.Title></Drawer.Header>
      {gear && <Drawer.Body className="flex flex-col gap-3">
        <label className="fld">Title<input className="inp" value={gear.title || ''} placeholder={defs.find(d => d.type === gear.type)?.title} onChange={e => setGear({ ...gear, title: e.target.value })} /></label>
        <label className="fld">Scope (inside your scope)<select className="inp" value={gear.cfg?.scope || 'view'} onChange={e => setGear({ ...gear, cfg: { ...gear.cfg, scope: e.target.value } })}><option value="view">Follow the scope bar</option><option value="mine">My home {lv.L('ulb')}</option></select></label>
        <label className="fld">Period<select className="inp" value={gear.cfg?.period || '7d'} onChange={e => setGear({ ...gear, cfg: { ...gear.cfg, period: e.target.value } })}><option value="today">Today</option><option value="7d">7 days</option><option value="30d">30 days</option></select></label>
        {gear.type === 'note' && <label className="fld">Text<textarea className="inp" rows={3} value={gear.cfg?.text || ''} onChange={e => setGear({ ...gear, cfg: { ...gear.cfg, text: e.target.value } })} /></label>}
        {gear.type === 'scada_value' && <label className="fld">Tag<select className="inp" value={gear.cfg?.tag || 'PIT 301'} onChange={e => setGear({ ...gear, cfg: { ...gear.cfg, tag: e.target.value } })}>{['PIT 301', 'FIT 302', 'HLT 303', 'RCA 305', 'LIT 701', 'PIT 331', 'LIT 901'].map(t => <option key={t}>{t}</option>)}</select></label>}
        <label className="fld">Unit<input className="inp" value={gear.cfg?.unit || ''} placeholder="Default" onChange={e => setGear({ ...gear, cfg: { ...gear.cfg, unit: e.target.value } })} /></label>
        <label className="fld">Warning threshold<input className="inp" type="number" value={gear.cfg?.warn ?? ''} onChange={e => setGear({ ...gear, cfg: { ...gear.cfg, warn: e.target.value === '' ? undefined : +e.target.value } })} /></label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={gear.cfg?.showDate !== false} onChange={e => setGear({ ...gear, cfg: { ...gear.cfg, showDate: e.target.checked } })} /> Show data date</label>
      </Drawer.Body>}
      <Drawer.Footer><Button variant="secondary" onClick={() => setGear(null)}>Cancel</Button><Button onClick={() => { upd(cards.map(x => x.id === gear!.id ? gear! : x)); setGear(null) }}>Apply</Button></Drawer.Footer></Drawer.Content></Drawer>
    {custom && <CustomBuilder card={custom} onClose={() => setCustom(null)} onSave={c => { upd(cards.some(x => x.id === c.id) ? cards.map(x => x.id === c.id ? c : x) : [...cards, c]); setCustom(null); toast.success('Custom data card ready') }} />}
  </div>)
}

// ------------------------------------------------------------------ custom data card
function useQuery(cfg: any) {
  const [r, setR] = useState<any>(null); const [e, setE] = useState<any>(null); const { scope } = useSession()
  // Custom cards respect the scope bar DMA / Sub-DMA when they use the user's own scope (UI review §5).
  const dma = !cfg.scope || cfg.scope === 'mine' || cfg.scope === scope.ulb ? (scope.sub || scope.dma) : null; const key = JSON.stringify(cfg) + (dma || '')
  useEffect(() => { let on = true; setR(null); setE(null)
    const body: any = { source: cfg.source, measure: cfg.measure, period: cfg.period, scope: cfg.scope, tag: cfg.tag, dma: dma || undefined }
    if (cfg.formula?.op && cfg.formula?.b?.source) body.formula = cfg.formula
    api<any>('/admin/wms/dashboard/query', { body }).then(x => on && setR(x)).catch(x => on && setE(x)); return () => { on = false } }, [key])
  return { r, e }
}
const band = (v: number | null, cfg: any) => v == null || cfg.warn == null ? '' : cfg.bad != null && (cfg.dir === 'below' ? v <= cfg.bad : v >= cfg.bad) ? 'band-bad' : (cfg.dir === 'below' ? v <= cfg.warn : v >= cfg.warn) ? 'band-warn' : 'band-ok'
function CustomCard({ c }: { c: Card }) {
  const cfg = c.cfg || {}; const { r, e } = useQuery(cfg)
  if (e) return <div className="txt s" role="note">{e.details?.reason === 'role' ? 'Not available for your role.' : e.message}</div>
  if (!r) return <div className="txt s" aria-busy="true">Loading…</div>
  if (r.value == null || r.no_data) return <div className="txt s" role="note">No data received yet.</div>
  const ulbNote = r.ulb_level ? <span className="bdg b-grey" data-ulb-level>ULB-level figure</span> : null
  const v = +r.value; const b = band(v, cfg); const dec = Math.abs(v) < 10 ? 2 : Math.abs(v) < 100 ? 1 : 0
  const def = `${r.label} · ${cfg.measure} · ${({ today: 'today', '7d': '7 days', '30d': '30 days', custom: 'custom period' } as any)[cfg.period]}${cfg.formula?.op ? ` ${cfg.formula.op} ${cfg.formula.b.source}` : ''}`
  return (<div title={'Definition: ' + def} style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}>
    {cfg.visual === 'line' || cfg.visual === 'bar' ? <Sparkline values={r.series} kind={cfg.visual} label={def} /> : cfg.visual === 'gauge' ? <Gauge v={v} max={cfg.max || Math.max(v * 1.5, 1)} cls={b} unit={cfg.unit || r.unit} />
      : cfg.visual === 'table' ? <table className="t sm"><tbody>{r.series.slice(-5).map((x: number, i: number) => <tr key={i}><td>{i === 4 ? 'Latest' : `−${4 - i}`}</td><td>{fmtNum(x, 1)} {r.unit}</td></tr>)}</tbody></table>
      : <div className={'dc-v ' + b}>{fmtNum(v, dec)} <small style={{ fontSize: 12 }}>{cfg.unit || r.unit}</small>{b && <span className="sr-only">{b === 'band-bad' ? 'above the alarm band' : b === 'band-warn' ? 'in the warning band' : 'within band'}</span>}{b === 'band-bad' ? ' ▲' : b === 'band-warn' ? ' △' : ''}</div>}
    {cfg.showDate !== false && <div className="dc-f">{r.batch && <span className="bdg b-grey" tabIndex={0} title="Smart-meter data arrives once a day as a batch file, so this figure is not live.">Batch</span>}{r.stale && <span className="bdg b-grey" tabIndex={0} title="No new value within 3 push intervals; the last value is shown greyed.">Stale</span>}{r.estimated && <span className="bdg b-purple" tabIndex={0} title="Some inputs are missing, so part of this figure is estimated.">Estimated</span>}{ulbNote}<span className="dc-at">Data up to {fmtDateTime(r.data_to)}</span></div>}
  </div>)
}
function Gauge({ v, max, cls, unit }: { v: number; max: number; cls: string; unit: string }) {
  const p = Math.max(0, Math.min(1, v / max)); const a = Math.PI * (1 - p); const x = 50 + 40 * Math.cos(a), y = 50 - 40 * Math.sin(a)
  return <svg viewBox="0 0 100 58" width="100%" height="70" role="img" aria-label={`${fmtNum(v, 1)} ${unit} of ${fmtNum(max, 0)}`}><path d="M10 50 A40 40 0 0 1 90 50" stroke="var(--border-base)" strokeWidth="8" fill="none" /><path d={`M10 50 A40 40 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}`} stroke="currentColor" className={cls} strokeWidth="8" fill="none" /><text x="50" y="48" textAnchor="middle" fontSize="12" fill="currentColor">{fmtNum(v, 1)} {unit}</text></svg>
}
function CustomBuilder({ card, onClose, onSave }: { card: Card; onClose: () => void; onSave: (c: Card) => void }) {
  const [cfg, setCfg] = useState<any>({ ...card.cfg }); const [meta, setMeta] = useState<any>(null); const { user } = useSession(); const { L, on: lvOn } = useLevels()
  useEffect(() => { api<any>('/admin/wms/dashboard/sources').then(setMeta).catch(() => {}) }, [])
  const ulbs = useScopeUlbs(); const src = meta?.sources.find((s: any) => s.key === cfg.source)
  const set = (k: string, v: any) => setCfg({ ...cfg, [k]: v })
  return (<Drawer open onOpenChange={o => !o && onClose()}><Drawer.Content><Drawer.Header><Drawer.Title>Custom data card <span className="proposed-badge">Proposed</span></Drawer.Title></Drawer.Header>
    <Drawer.Body className="flex flex-col gap-3 overflow-y-auto">
      <p className="txt s">Built from data the WMS already holds, inside your own scope. Outside or external data cannot be added.</p>
      <label className="fld">Title<input className="inp" value={cfg.title || ''} placeholder="Custom data card" onChange={e => set('title', e.target.value)} /></label>
      <label className="fld">Source<select className="inp" value={cfg.source} onChange={e => { const s = meta.sources.find((x: any) => x.key === e.target.value); setCfg({ ...cfg, source: e.target.value, measure: s.measures[0] }) }}>{meta?.sources.map((s: any) => <option key={s.key} value={s.key} disabled={!s.allowed || !s.exp_on}>{s.label}{!s.allowed ? ' — not available for your role' : !s.exp_on ? ' — EXP, off' : s.exp ? ' (EXP)' : ''}</option>)}</select></label>
      {cfg.source === 'scada' && <label className="fld">Tag<select className="inp" value={cfg.tag} onChange={e => set('tag', e.target.value)}>{meta?.tags.map((t: any) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>}
      <label className="fld">Measure<select className="inp" value={cfg.measure} onChange={e => set('measure', e.target.value)}>{(src?.measures || ['latest']).map((m: string) => <option key={m}>{m}</option>)}</select></label>
      <label className="fld">Period<select className="inp" value={cfg.period} onChange={e => set('period', e.target.value)}><option value="today">Today</option><option value="7d">7 days</option><option value="30d">30 days</option><option value="custom">Custom (last 14 days)</option></select></label>
      <label className="fld">Scope<select className="inp" value={cfg.scope} onChange={e => set('scope', e.target.value)}><option value="mine">My home {L('ulb')}</option>{ulbs.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}{lvOn('dma') && ulbs.slice(0, 1).flatMap(u => getDB().org.filter(n => n.kind === 'dma' && n.parent_id === u.id).slice(0, 6).flatMap(d => [<option key={d.id} value={d.id}>{u.name} · {d.code}</option>, ...(lvOn('sub') ? getDB().org.filter(x => x.parent_id === d.id).map(x => <option key={x.id} value={x.id}>{u.name} · {d.code} · {L('sub')} {x.code.replace('SDMA-', '')}</option>) : [])]))}</select></label>
      <label className="fld">Visual<select className="inp" value={cfg.visual} onChange={e => set('visual', e.target.value)}>{['number', 'line', 'bar', 'gauge', 'table'].map(v => <option key={v}>{v}</option>)}</select></label>
      <fieldset style={{ border: '1px solid var(--border-base)', borderRadius: 8, padding: 8 }}><legend className="txt s">Colour bands (optional)</legend>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><label className="fld">Warn at<input className="inp" type="number" value={cfg.warn ?? ''} onChange={e => set('warn', e.target.value === '' ? undefined : +e.target.value)} style={{ width: 90 }} /></label>
          <label className="fld">Alarm at<input className="inp" type="number" value={cfg.bad ?? ''} onChange={e => set('bad', e.target.value === '' ? undefined : +e.target.value)} style={{ width: 90 }} /></label>
          <label className="fld">Direction<select className="inp" value={cfg.dir || 'above'} onChange={e => set('dir', e.target.value)}><option value="above">Above is worse</option><option value="below">Below is worse</option></select></label></div></fieldset>
      <fieldset style={{ border: '1px solid var(--border-base)', borderRadius: 8, padding: 8 }}><legend className="txt s">Formula across two measures (optional)</legend>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end' }}><label className="fld">Operator<select className="inp" value={cfg.formula?.op || ''} onChange={e => set('formula', e.target.value ? { op: e.target.value, b: cfg.formula?.b || { source: 'meters', measure: 'sum', period: cfg.period } } : undefined)}><option value="">None</option><option value="-">A − B</option><option value="+">A + B</option><option value="/">A ÷ B</option></select></label>
          {cfg.formula?.op && <><label className="fld">B: source<select className="inp" value={cfg.formula.b.source} onChange={e => { const s = meta.sources.find((x: any) => x.key === e.target.value); set('formula', { ...cfg.formula, b: { ...cfg.formula.b, source: e.target.value, measure: s.measures[0] } }) }}>{meta?.sources.filter((s: any) => s.allowed && s.exp_on).map((s: any) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></label>
            <label className="fld">B: measure<select className="inp" value={cfg.formula.b.measure} onChange={e => set('formula', { ...cfg.formula, b: { ...cfg.formula.b, measure: e.target.value } })}>{(meta?.sources.find((s: any) => s.key === cfg.formula.b.source)?.measures || []).map((m: string) => <option key={m}>{m}</option>)}</select></label></>}</div>
        <p className="txt s">Example: inlet (SCADA flow, sum) minus billed (meter group, sum).</p></fieldset>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={cfg.showDate !== false} onChange={e => set('showDate', e.target.checked)} /> Show data date</label>
      <div className="np-sub">Preview</div><div className="dcard" style={{ minHeight: 90 }}><CustomCard c={{ ...card, cfg }} /></div>
      <p className="txt s">Signed in as {user?.role}: role and scope rules apply; masked personal data stays masked.</p>
    </Drawer.Body>
    <Drawer.Footer><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => onSave({ ...card, cfg })} data-testid="custom-save">Add to dashboard</Button></Drawer.Footer></Drawer.Content></Drawer>)
}
import { getDB } from '@mock/db'
import { projectOfNode } from '@mock/projects'
function useScopeUlbs() { const { user, project } = useSession(); return getDB().org.filter(n => n.kind === 'ulb' && n.status === 'live' && projectOfNode(n.id) === project && (user?.role === 'SA' || user?.scope.some(s => s === n.id || s === project || getDB().org.find(c => c.id === n.parent_id)?.id === s))) }
