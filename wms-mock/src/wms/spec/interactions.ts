// Generic interaction layer for v1.2 screens rendered from their content HTML. Every button, tab, pill,
// switch, field and table row gets a visible effect (navigate, drawer, toast, download, state change).
// Screen-specific behaviour is added in spec/actions.ts; real React pages replace screens over the increments.
import { SCREENS, Screen, byId, nextId } from './registry'
export interface SpecCtx {
  screen: Screen; navigate: (to: string) => void; toast: (msg: string, kind?: 'success' | 'info' | 'error' | 'warning', desc?: string) => void
  openRow: (title: string, rows: [string, string][], openFull?: string) => void
  governed: (label: string) => Promise<void>; expOn: boolean; readOnly: boolean; back: () => void
}
export type ActionFn = (ctx: SpecCtx, el: HTMLElement) => void | Promise<void>
const norm = (s: string) => s.replace(/\s+/g, ' ').replace(/EXP$/, '').replace(/[·•→›]+\s*$/, '').trim()

function findScreenByLabel(label: string, s: Screen): Screen | undefined {
  const l = label.toLowerCase().replace(/^(open|view|go to|see|show)\s+/, '')
  if (l.length < 4) return
  const cands = SCREENS.filter(x => x.id !== s.id && x.title.toLowerCase().startsWith(l))
  return cands.find(x => x.module === s.module) || cands.find(x => x.channel === s.channel) || cands[0]
}
const GOVERNED = /(rule|threshold|tariff|role|escalation|session|policy|approval|sla|template|lookup|toggle|config)/i

export function csvFromTable(t: HTMLTableElement): string {
  return [...t.querySelectorAll('tr')].map(tr => [...tr.querySelectorAll('th,td:not(.dt-more)')].map(td => '"' + (td.textContent || '').trim().replace(/"/g, '""') + '"').join(',')).join('\n')
}
export function download(name: string, text: string, type = 'text/csv') {
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 500); return true } catch { return false }
}

export function wireSpec(root: HTMLElement, ctx: SpecCtx, actions: Record<string, ActionFn>) {
  const s = ctx.screen
  // fake inputs become editable, keyboard-reachable
  root.querySelectorAll<HTMLElement>('span.inp:not(.ro):not(.srch)').forEach(el => { el.contentEditable = 'true'; el.setAttribute('role', 'textbox'); el.spellcheck = false })
  root.querySelectorAll<HTMLElement>('.tab,.fpill,.sw,.cbx,.rdo,tbody tr,.lk b,.sb-it,.ptl-nav span,.ptl-nav a,.phn-tb > *').forEach(el => { if (!el.hasAttribute('tabindex')) el.tabIndex = 0 })
  root.querySelectorAll<HTMLElement>('span.inp.srch').forEach(el => { el.contentEditable = 'true'; el.setAttribute('role', 'searchbox'); el.addEventListener('focus', () => { const p = el.querySelector('.ph'); if (p) p.remove() }, { once: true }) })

  async function onClick(e: Event) {
    const t = e.target as HTMLElement
    if (t.closest('[contenteditable="true"]') && !t.closest('button')) return
    const overlay = root.querySelector<HTMLElement>('.ov')
    if (t.classList.contains('dim') && overlay) { overlay.remove(); return }
    if (t.closest('.x') && t.closest('.ov')) { t.closest('.ov')!.remove(); return }
    const el = t.closest<HTMLElement>('button,.btn,.tab,.fpill,.sw,.cbx,.rdo,tbody tr,.lk b,.lk a,a,.ptl-nav span,.phn-tb > *,.sb-it,.chip,[data-act]')
    if (!el || !root.contains(el)) return
    e.preventDefault()
    const label = norm(el.textContent || '')
    const key = s.id + '|' + label
    if (actions[key]) { await actions[key](ctx, el); return }
    if (actions[s.id + '|*'] && el.matches('button,.btn') && (await (actions[s.id + '|*'] as any)(ctx, el, label)) !== false) return
    // tabs / pills / switches
    if (el.classList.contains('tab')) { el.parentElement?.querySelectorAll('.tab').forEach(x => x.classList.remove('on')); el.classList.add('on'); ctx.toast(`Showing “${label}”`, 'info', 'Mock data: the list is the same sample for every tab.'); return }
    if (el.classList.contains('fpill')) { el.classList.toggle('on'); ctx.toast(el.classList.contains('on') ? `Filter on: ${label}` : `Filter off: ${label}`, 'info'); return }
    if (el.classList.contains('sw')) { el.classList.toggle('on'); el.setAttribute('aria-checked', String(el.classList.contains('on'))); return }
    if (el.classList.contains('cbx') || el.classList.contains('rdo')) { if (el.classList.contains('rdo')) el.parentElement?.querySelectorAll('.rdo').forEach(x => x.classList.remove('on')); el.classList.toggle('on'); return }
    if (el.matches('tbody tr')) {
      const table = el.closest('table')!; const heads = [...table.querySelectorAll('thead th, tr:first-child th')].map(h => (h.textContent || '').trim())
      const cells = [...el.querySelectorAll('td')].map(td => (td.textContent || '').trim())
      const nx = nextId(s); const full = nx && byId.get(nx)!.nav === s.nav ? byId.get(nx)!.route : undefined
      ctx.openRow(cells[0] || 'Record', cells.map((c, i) => [heads[i] || `Field ${i + 1}`, c]), full); return
    }
    const inOverlay = !!el.closest('.ov')
    if (el.classList.contains('dis') || el.hasAttribute('disabled')) { ctx.toast('Not in Phase 1', 'info'); return }
    if (el.querySelector('.exptag') || /\bEXP\b/.test(el.textContent || '')) { if (!ctx.expOn) { ctx.toast('Phase 1 Expansion is off for this ULB', 'info', 'Turn it on in Demo controls › Feature flags.'); return } }
    if (/^(cancel|close|stay signed in|dismiss|not now|keep|no,? |×)/i.test(label)) { if (inOverlay) el.closest('.ov')!.remove(); else ctx.back(); return }
    if (/^back\b|^← /i.test(label)) { ctx.back(); return }
    const target = findScreenByLabel(label, s)
    if (target && !inOverlay) { ctx.navigate(target.route); return }
    if (/export|download|csv|excel/i.test(label)) {
      const tb = root.querySelector('table'); const ok = tb ? download(`${s.id}_${new Date().toISOString().slice(0, 10)}.csv`, csvFromTable(tb as HTMLTableElement)) : false
      ctx.toast(ok ? 'Export ready · CSV downloaded' : 'Export queued', 'success', 'Personal data masked for your role · this export is written to the audit trail.'); if (inOverlay) el.closest('.ov')!.remove(); return
    }
    if (/print|pdf|preview/i.test(label)) { const p = SCREENS.find(x => x.channel === 'print' && x.module === s.module); if (p) ctx.navigate(p.route); else ctx.toast('Opening print view', 'info'); return }
    if (ctx.readOnly && /save|submit|create|add|invite|approve|reject|publish|delete|remove|edit|apply|issue|record|assign|resolve|acknowledge|upload|import/i.test(label)) { ctx.toast('Your role is view-only here', 'warning', 'The button is shown so reviewers can compare roles; the action is refused (403).'); return }
    if (/upload|import|run|compute|simulate|validate|check|sync|test/i.test(label)) {
      ctx.toast(`${label} · working…`, 'info'); setTimeout(() => ctx.toast(`${label} · done`, 'success', 'Canned mock result.'), 1400)
      if (inOverlay) el.closest('.ov')!.remove(); return
    }
    if (/save|submit|update|apply|publish|change/i.test(label) && (GOVERNED.test(s.title) || GOVERNED.test(label))) { await ctx.governed(label); if (inOverlay) el.closest('.ov')!.remove(); return }
    if (/next|continue|proceed|go-live|go live|start|sign in|verify|confirm|finish|done|open|view|details|more/i.test(label)) {
      const nx = nextId(s)
      if (inOverlay) { el.closest('.ov')!.remove(); ctx.toast(`${label} · done`, 'success'); return }
      if (nx) { ctx.navigate(byId.get(nx)!.route); return }
    }
    ctx.toast(`${label || 'Action'} · done`, 'success', 'Mock: no real system is changed.')
    if (inOverlay) el.closest('.ov')!.remove()
  }
  const onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement
    if ((e.key === 'Enter' || e.key === ' ') && t.matches('.tab,.fpill,.sw,.cbx,.rdo,tbody tr,.lk b,.sb-it,.phn-tb > *')) { e.preventDefault(); t.click() }
    if (e.key === 'Escape') root.querySelector('.ov')?.remove()
  }
  root.addEventListener('click', onClick); root.addEventListener('keydown', onKey)
  return () => { root.removeEventListener('click', onClick); root.removeEventListener('keydown', onKey) }
}
