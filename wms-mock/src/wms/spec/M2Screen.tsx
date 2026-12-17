// Module 2 Final UI page states, rendered by the ported prototype engine inside the React shell.
import { injectReqChips } from '../ui/ReqChips'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { createM2Engine } from './generated/m2engine.js'
import { M2DATA, Screen, m2PageForPath, m2Route, byId, SCREENS } from './registry'
import { showToast } from './SpecScreen'
import { useUi } from '../lib/ui-state'
import { now } from '@mock/db'
import { tagById, valueAt, ageAt } from '@mock/telemetry'
import { download } from './interactions'
import { openTag } from '../modules/graphs/InstrumentGraphs'
import { liveSample, tagDef } from '../modules/graphs/instruments'
import { TagSheetUpload } from '../modules/stlm/TagSheet'
import { enhanceM2 } from './m2extras'
import { twinLive } from '../modules/dtw/twin'
import { tagRec, pumpRec, masterState, remapText } from '@mock/master'

// Buttons in the ported Module 2 pages that the engine gives no handler (no data-go / data-act / …): give each a
// visible, honest effect so nothing is a dead click (prompt v1.2 §0.5). Nothing here sends a command (SEC-01).
const ENGINE_ATTR = '[data-go],[data-tab],[data-open],[data-close],[data-act],[data-toast],[data-node],[data-tagdrawer],[data-tagtrends]'

export function M2Screen({ screen }: { screen: Screen }) {
  const ref = useRef<HTMLDivElement>(null); const eng = useRef<any>(null); const lastOv = useRef<string | null>(null)
  const loc = useLocation(); const nav = useNavigate(); const u = useUi()
  const [sheet, setSheet] = useState<null | 'file' | 'sample'>(null)
  useEffect(() => {
    if (!ref.current) return
    eng.current = createM2Engine(ref.current, M2DATA, {
      toast: (m: string) => showToast(m, 'success'),
      go: (page: string, p?: string, mode?: string) => { if (byId.has(page)) nav(byId.get(page)!.route); else nav(m2Route(page, p, mode)) },
      dataMode: () => u.dataMode,
      // Instrument card and pump card read the master register (UI review Q7 / Q8, D-41): range, site, PLC, GIS asset.
      tagMeta: (id: string) => { const r = tagRec(id); return r ? { range: r.range, gis: r.gis, plc: r.plc, site: r.site, id: r.id } : null },
      pumpTitle: (local: string) => { const p = pumpRec(local); return p ? `${p.id} · ${p.name}` : local },
      // Mock clock + deterministic telemetry (same values the SCADA API serves)
      now,
      // Engine overlays (instrument card, pump card, wizards): make the close control a real button and move focus into
      // the panel when it opens (UI-16).
      afterRender: (S: any) => { const r = ref.current; if (!r) return; injectReqChips(r, screen, to => nav(to)); r.querySelectorAll<HTMLElement>('.ov .x[data-close]').forEach(x => { x.setAttribute('role', 'button'); x.setAttribute('tabindex', '0'); x.setAttribute('aria-label', 'Close') })
        if (S.ov && S.ov !== lastOv.current) { const d = r.querySelector<HTMLElement>('.ov .drw, .ov .fm, .ov [role=dialog]'); if (d) { d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); (r.querySelector<HTMLElement>('.ov .x[data-close]') || d).focus() } }
        lastOv.current = S.ov || null
        enhanceM2(r, S, to => nav(to))
        // After an approved tag sheet (D-44) the prototype's literal tag IDs are shown under their new IDs (display only).
        if (Object.keys(masterState().tag_map).length) { const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT); let n: Node | null; while ((n = w.nextNode())) { const t = n.nodeValue || ''; const m = remapText(t); if (m !== t) n.nodeValue = m } } },
      // Last 24 h, hourly, from the same deterministic series as the tag-graph drawer, so the card's mini chart and
      // the full graphs agree (UI-03).
      series: (id: string) => { if (!tagDef(id)) return null; const end = Math.floor(now() / 3600e3) * 3600e3; const labels: string[] = [], values: (number | null)[] = []
        for (let i = 23; i >= 0; i--) { const t = end - i * 3600e3; labels.push(new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false })); values.push(liveSample(id, t).v) }
        return { labels, values } },
      reading: (id: string) => { const ms = now(); const tw = twinLive(id, ms); if (tw && tw.v != null) return { value: tw.v, age_s: 3 }; const t = tagById.get(id); if (!t) return null; return { value: valueAt(t, ms), age_s: ageAt(t, ms) } },
    })
    const root = ref.current
    const fallback = (e: MouseEvent) => {
      // Instrument card → full graphs or Trends: the card closes first, so two right-hand panels never stack (UI-01).
      const tg = (e.target as HTMLElement).closest<HTMLElement>('[data-tagdrawer],[data-tagtrends]')
      if (tg && root.contains(tg)) {
        const S0 = eng.current?.getState?.() || {}; eng.current?.setState({ page: S0.page, p: S0.p })
        const id = tg.dataset.tagdrawer || tg.dataset.tagtrends || ''
        if (tg.dataset.tagdrawer) openTag(id); else nav(`/scada/trends?tags=${encodeURIComponent(id)}`)
        return
      }
      const b = (e.target as HTMLElement).closest<HTMLElement>('button,.btn'); if (!b || !root.contains(b) || b.closest(ENGINE_ATTR) || b.hasAttribute('disabled')) return
      const label = (b.textContent || '').replace(/\s+/g, ' ').trim(); const S = eng.current?.getState?.() || {}
      if (/openapi/i.test(label)) { download('wms-scada-ingest-openapi.json', JSON.stringify({ openapi: '3.0.3', info: { title: 'UMPESL WMS SCADA ingest (mock)', version: '1.0.0' }, paths: { '/v1/telemetry': { post: { summary: 'Push readings (read-only ingest; no control commands)' } } } }, null, 2), 'application/json'); showToast('openapi.json downloaded', 'success'); return }
      if (/simulation file/i.test(label)) { download('scada-push-simulation.json', JSON.stringify({ site: S.p || 'TW3', readings: [{ tag: 'PIT 301', value: 2.4, unit: 'kg/cm²', ts: new Date(now()).toISOString() }] }, null, 2), 'application/json'); showToast('Simulation file downloaded', 'success'); return }
      if (/sandbox/i.test(label)) { showToast('Sandbox: test pushes go to a sandbox ingest that never touches live data (mock)', 'success'); return }
      if (/^view alarms/i.test(label)) { nav('/alarms'); return }
      if (/upload tag sheet/i.test(label)) { setSheet('file'); return }
      if (/try again|retry/i.test(label)) { eng.current?.setState({ ...S, pst: 'live' }); showToast('Reloaded', 'success'); return }
      if (/^filter/i.test(label)) { showToast('Filters: site, instrument type, quality and alarm state (mock: the sample list is fixed)', 'success'); return }
      if (/^edit/i.test(label)) { showToast(`${S.page === 'ingestion' ? 'Ingestion settings' : 'This page'} · edit is a governed change: it opens a draft that a second person approves (mock)`, 'success'); return }
      showToast(`${label || 'Action'} · done (mock: no real system is changed)`, 'success')
    }
    // Tags › Upload tag sheet opens the real upload, preview and maker-checker flow (D-44) instead of the static v1.2 picture.
    const upload = (e: MouseEvent) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-open="upload"]'); if (b && root.contains(b)) { e.stopPropagation(); e.preventDefault(); setSheet('file') } }
    root.addEventListener('click', upload, true)
    root.addEventListener('click', fallback)
    // Escape closes an open engine overlay, like every Medusa drawer and modal (UI-16); Enter or Space on the close icon.
    const onKey = (e: KeyboardEvent) => { const S = eng.current?.getState?.(); if (!S?.ov) return
      if (e.key === 'Escape') { e.preventDefault(); eng.current.setState({ page: S.page, p: S.p }); return }
      const t = e.target as HTMLElement; if ((e.key === 'Enter' || e.key === ' ') && t?.matches?.('.x[data-close]')) { e.preventDefault(); t.click() } }
    document.addEventListener('keydown', onKey)
    return () => { root.removeEventListener('click', upload, true); root.removeEventListener('click', fallback); document.removeEventListener('keydown', onKey); eng.current?.destroy() }
  }, [])
  useEffect(() => {
    const m = m2PageForPath(loc.pathname); const q = new URLSearchParams(loc.search)
    const st: any = { page: m?.page || screen.m2page, p: m?.param || null, tabs: {} }
    q.forEach((v, k) => { if (k.startsWith('tab.')) st.tabs[k.slice(4)] = v; else if (k === 'step') st.step = +v; else if (k === 'llg' || k === 'ghost') st[k] = 1; else st[k] = v })
    if (u.pageState !== 'live' && !q.get('pst')) st.pst = u.pageState
    if (!q.get('data')) st.data = u.dataMode
    if (st.ov === 'upload' || q.get('sheet')) { delete st.ov; delete st.sheet; setSheet(q.get('sheet') === 'sample' ? 'sample' : 'file') }
    eng.current?.setState(st)
  }, [loc.pathname, loc.search, u.pageState, u.dataMode])
  return <><div ref={ref} className="m2-root" data-screen-id={screen.id} style={{ display: 'contents' }} />
    {sheet && <TagSheetUpload open sample={sheet === 'sample'} onClose={() => setSheet(null)} />}</>
}
