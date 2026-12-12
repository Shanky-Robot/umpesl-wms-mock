// M1-18 level labels for the project in view: one label set across top bar, breadcrumbs, filters, tables and reports.
import { useSession } from '../auth/session'
import { levelsOf, projectById, type LevelKey } from '@mock/projects'
import { useUi } from './ui-state'

export function useLevels(langOverride?: 'en' | 'hi') {
  const { project } = useSession(); const u = useUi()
  const lang = langOverride || 'en' // the staff console is English only in Phase 1 (M8-12 is Phase 2)
  const lv = levelsOf(project)
  const get = (k: LevelKey) => lv.find(l => l.key === k)!
  return {
    project, projectName: projectById(project)?.name || project, levels: lv, lang, uiLang: u.lang,
    on: (k: LevelKey) => get(k).on,
    L: (k: LevelKey, plural = false, lg: 'en' | 'hi' = lang) => { const l = get(k); return lg === 'hi' ? (plural ? l.hi_pl : l.hi) : (plural ? l.en_pl : l.en) },
  }
}
/** Default (fixed) names used in the v1.2 content and the data model. */
export const FIXED: Record<LevelKey, [string, string]> = { circle: ['Circle', 'Circles'], ulb: ['ULB', 'ULBs'], dma: ['DMA', 'DMAs'], sub: ['Sub-DMA', 'Sub-DMAs'] }

/** Rewrites the fixed level names in rendered text to the project's labels (M1-18: labels change only what users see). */
export function relabelPairs(pid: string): [RegExp, string][] {
  const lv = levelsOf(pid); const out: [RegExp, string][] = []
  for (const l of lv) { const [one, many] = FIXED[l.key]; if (l.en_pl !== many) out.push([new RegExp('\\b' + many.replace('-', '\\-') + '\\b', 'g'), l.en_pl]); if (l.en !== one) out.push([new RegExp('\\b' + one.replace('-', '\\-') + '(?!s\\b)\\b', 'g'), l.en]) }
  return out
}
export function relabel(root: Node, pairs: [RegExp, string][]) {
  if (!pairs.length) return
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => (n.parentElement?.closest('code,script,style,[data-no-relabel]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) })
  const nodes: Text[] = []; while (w.nextNode()) nodes.push(w.currentNode as Text)
  for (const t of nodes) { let v = t.nodeValue || ''; const o = v; for (const [re, to] of pairs) v = v.replace(re, to); if (v !== o) t.nodeValue = v }
}
