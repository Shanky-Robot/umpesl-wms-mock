// Gap audit (BA build prompt v1.2 §0.3). Run: node scripts/gap-audit.ts  (Node ≥ 23 strips the types).
// Reads PRD v2.4.1 + SRS v1.3 (text extracted from ./inputs), the v1.2 screen index, the screens added by the
// BA prompts, the React screen registry, the prompt v1.2 feature list and, if present, the Playwright smoke
// results (tests/out/smoke.json). Writes docs/gap.csv, docs/GAP_REPORT.md and src/wms/dev/coverage.json (the
// Coverage page reads the same JSON, so page and CSV always agree). The first run also keeps docs/gap-before.csv.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const ROOT = path.resolve(import.meta.dirname, '..')
const rd = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8')
const ex = (p: string) => fs.existsSync(path.join(ROOT, p))
const wr = (p: string, s: string) => { fs.mkdirSync(path.dirname(path.join(ROOT, p)), { recursive: true }); fs.writeFileSync(path.join(ROOT, p), s) }

// ── 1. Inputs: PRD and SRS text ──────────────────────────────────────────────────────────────
function text(name: string, docx: string) {
  if (!ex('inputs/' + name) && ex('inputs/' + docx)) execFileSync('textutil', ['-convert', 'txt', '-output', path.join(ROOT, 'inputs', name), path.join(ROOT, 'inputs', docx)])
  if (ex('inputs/' + name)) return rd('inputs/' + name).split(/\r?\n/)
  if (ex('docs/inputs/requirements-cache.json')) return null
  throw new Error('inputs/' + name + ' missing: put the PRD/SRS in ./inputs (see docs/STACK_NOTES.md)')
}
type Phase = 'MVP' | 'EXP' | 'Phase 2' | 'MVP (later)' | 'Not stated'
interface Req { id: string; title: string; phase: Phase; source: 'PRD' | 'SRS'; prd?: string; group: string }
const PRD_ID = /^(M[1-8]-\d{2}|CA-\d{2}|EN-\d{2}|TP-\d{2}|SEC-\d{2}|NFR-\d{2}|AR-\d{2}|AV-\d{2})$/
const PHASE_RE = /^(P1 later|P1 \(Expansion\)|P1|P2|Phase 2|Expansion)\b/
const normPhase = (s: string): Phase => s.startsWith('P1 later') ? 'MVP (later)' : /Expansion/.test(s) ? 'EXP' : /^(P2|Phase 2)/.test(s) ? 'Phase 2' : 'MVP'
function parsePrd(L: string[]): Req[] {
  const out = new Map<string, Req>()
  // The requirement tables start at Section 8; earlier mentions (decision lists, change log) are skipped.
  const start = L.findIndex(l => /^8\.1 M1 – /.test(l))
  // Access rules (AR-xx) sit in their own table in Section 7, before Section 8.
  for (let i = 0; i < start; i++) { const l = L[i].trim(); if (/^AR-\d{2}$/.test(l) && !out.has(l) && (L[i + 1] || '').length > 25) out.set(l, { id: l, title: L[i + 1].trim().slice(0, 90), phase: 'MVP', source: 'PRD', group: 'AR' }) }
  for (let i = Math.max(start, 0); i < L.length; i++) {
    const l = L[i].trim()
    const wf = l.match(/^(WF-\d{2}|AC-\d{2}) (.+)/)
    if (wf && !out.has(wf[1])) { out.set(wf[1], { id: wf[1], title: wf[2].slice(0, 90), phase: 'MVP', source: 'PRD', group: wf[1].slice(0, 2) }); continue }
    if (!PRD_ID.test(l) || (out.has(l) && out.get(l)!.phase !== 'Not stated')) continue
    // A bare ID inside another row's cell is followed by a phase or another short cell, not by a title.
    const nx = (L[i + 1] || '').trim(); if (!nx || PHASE_RE.test(nx) || PRD_ID.test(nx) || nx === 'None') continue
    let phase: Phase = 'Not stated'
    for (let j = i + 1; j < Math.min(i + 9, L.length); j++) {
      const n = L[j].trim(), n2 = (L[j + 1] || '').trim()
      if (PRD_ID.test(n) && n2.length > 12 && !PHASE_RE.test(n2)) break
      if (PHASE_RE.test(n) && n.length < 60) { phase = normPhase(n); break }
    }
    const group = l.replace(/-\d+$/, '')
    // Cross-cutting tables (SEC, NFR, AR, AV) carry no phase column: they apply to Phase 1 (MVP).
    if (phase === 'Not stated' && /^(SEC|NFR|AR|AV)$/.test(group)) phase = 'MVP'
    if (out.has(l) && phase === 'Not stated') continue
    out.set(l, { id: l, title: (L[i + 1] || '').trim().slice(0, 90), phase, source: 'PRD', group })
  }
  return [...out.values()]
}
function parseSrs(L: string[]): Req[] {
  const out = new Map<string, Req>()
  for (let i = 0; i < L.length; i++) {
    const m = L[i].match(/^(SRS-[A-Z0-9]+-\d{3}) (.+)/); if (!m || out.has(m[1])) continue
    let prd = '', phase: Phase = 'MVP'
    for (let j = i + 1; j < Math.min(i + 14, L.length); j++) {
      if (L[j].startsWith('PRD and related IDs')) prd = (L[j + 1] || '').split('·')[0].trim()
      if (L[j].startsWith('Phase and milestones')) { const p = L[j + 1] || ''; phase = /Phase 2|not in Phase 1/i.test(p) ? 'Phase 2' : /Expansion/.test(p) ? 'EXP' : 'MVP' }
      if (/^SRS-[A-Z0-9]+-\d{3} /.test(L[j])) break
    }
    out.set(m[1], { id: m[1], title: m[2].slice(0, 90), phase, source: 'SRS', prd, group: m[1].split('-')[1] })
  }
  return [...out.values()]
}
let reqs: Req[]
{ const P = text('PRD.txt', 'PRD_v2.4.1.docx'), S = text('SRS.txt', 'SRS_v1.3_Clean.docx')
  if (P && S) { reqs = [...parsePrd(P), ...parseSrs(S)]; wr('docs/inputs/requirements-cache.json', JSON.stringify(reqs)) }
  else reqs = JSON.parse(rd('docs/inputs/requirements-cache.json')) }

// ── 2. Screens: v1.2 index + added + overrides; interactive set from the React registry ─────
interface Scr { id: string; title: string; module: string; phase: string; reqs: string; route: string; source: string; m2page?: string; channel: string }
const v12 = JSON.parse(rd('mock/screens.json')).screens as Scr[]
const added = JSON.parse(rd('mock/screens-added.json')) as Scr[]
const over = ex('mock/screens-overrides.json') ? JSON.parse(rd('mock/screens-overrides.json')) as Record<string, Partial<Scr>> : {}
// D-60 (client decision 14-12-2026): mobile apps, citizen portal and their console screens are removed from the mock.
const REMOVED_CHANNELS = new Set(['operator', 'consumer', 'portal']), REMOVED_IDS = new Set(['WEB-M8-07', 'M2-101', 'ADD-08', 'ADD-10'])
const isRemoved = (s: Scr) => REMOVED_CHANNELS.has((s as any).channel) || REMOVED_IDS.has(s.id)
const removedScreens: Scr[] = v12.filter(isRemoved)
const screens: Scr[] = [...v12, ...added].filter(s => !isRemoved(s)).map(s => ({ ...s, ...(over[s.id] || {}) }))
const byId = new Map(screens.map(s => [s.id, s]))
const regSrc = rd('src/wms/modules/registry.ts')
const reactIds = new Set<string>([...regSrc.matchAll(/'((?:WEB|APP|PRT|RPT|ADD|M2|AUTH|SHR)-[A-Z0-9-]+)'/g)].map(m => m[1]))
// Sign-in screens are served by auth/Login.tsx (its screenId map), not by the registry; SHR-01 is that same sign-in flow.
for (const m of rd('src/wms/auth/Login.tsx').matchAll(/'(WEB-M1-\d\d)'/g)) reactIds.add(m[1])
reactIds.add('SHR-01')
const isInteractive = (s: Scr) => reactIds.has(s.id) || !!s.m2page
const state = (s: Scr) => isInteractive(s) ? 'Interactive' : 'Static'

// ── 3. Module codes for requirements (M4 split per prompt §9.2) ─────────────────────────────
const M4_GIS = '01 03 04 05 06 07 08 09 12 14 16 18 19 20 21 22 23 25 29 30 32 33 34 36'.split(' ')
const M4_HYD = '02 10 11 15 17 24 26 27 28 31 35'.split(' ')
const PREFIX_MOD: Record<string, string> = { M1: 'UAM', M2: 'STLM', M3: 'AMI', M5: 'WBN', M6: 'ALN', M7: 'ACW', M8: 'DAP', CA: 'CFG', EN: 'ENA', SEC: 'SEC', NFR: 'NFR', AR: 'UAM', AV: 'NFR', WF: 'WF', AC: 'AC' }
function moduleOf(r: Req, covering: Scr[]): string {
  const id = r.source === 'SRS' ? (r.prd.split(/[ ,;]/)[0] || '') : r.id
  const m4 = id.match(/^M4-(\d{2})$/)
  if (m4) return m4[1] === '13' ? 'DTW' : M4_HYD.includes(m4[1]) ? 'HYD' : m4[1] === '01' ? 'GIS + HYD' : 'GIS'
  const p = id.split('-')[0]
  if (p === 'TP') return covering[0]?.module || 'TP'
  return PREFIX_MOD[p] || covering[0]?.module || p
}

// ── 4. Coverage rows ────────────────────────────────────────────────────────────────────────
const tok = (s: string) => new Set((s || '').split(/[\s,;·/]+/).map(x => x.trim()).filter(Boolean))
const reqIndex = new Map<string, Scr[]>()
const REQMAP: { screens: Record<string, string[]>; backend: string[] } = JSON.parse(fs.readFileSync(path.join(ROOT, 'mock/req-screen-map.json'), 'utf8'))
const screenById = new Map(screens.map(s => [s.id, s]))
for (const s of screens) for (const t of tok(s.reqs)) { if (!reqIndex.has(t)) reqIndex.set(t, []); reqIndex.get(t)!.push(s) }
const removedReqs = new Set(removedScreens.flatMap(s => [...tok(s.reqs)]))
const REMOVED_STATUS = 'Removed by client decision (D-60)'
interface Row { id: string; title: string; source: string; module: string; phase: Phase; screens: string[]; status: string; prd?: string }
const rows: Row[] = reqs.map(r => {
  let cov = reqIndex.get(r.id) || []
  if (r.source === 'SRS' && !cov.length && r.prd) for (const p of tok(r.prd)) cov = cov.concat(reqIndex.get(p) || [])
  cov = [...new Map(cov.map(s => [s.id, s])).values()]
  // Cross-cutting rows (prompt §12): demonstrated by linked screens, or back-end only (mock/req-screen-map.json).
  let linked = false
  if (!cov.length && REQMAP.screens[r.id]) { cov = REQMAP.screens[r.id].map(id => screenById.get(id)).filter(Boolean) as Scr[]; linked = cov.length > 0 }
  const gone = !cov.length && ((REQMAP.screens[r.id] || []).some(id => removedScreens.some(x => x.id === id)) || removedReqs.has(r.id) || (r.source === 'SRS' && [...tok(r.prd || '')].some(p => removedReqs.has(p))))
  const status = gone ? REMOVED_STATUS : r.phase === 'Phase 2' ? (cov.length ? 'Phase 2 placeholder' : 'Phase 2 placeholder (none)') : !cov.length ? (REQMAP.backend.includes(r.id) ? 'Back-end only' : 'Not in mock') : linked ? (cov.some(isInteractive) ? 'Linked (interactive)' : 'Linked (static)') : cov.some(isInteractive) ? 'Interactive' : 'Static'
  return { id: r.id, title: r.title, source: r.source, module: moduleOf(r, cov), phase: r.phase, screens: cov.map(s => s.id), status, prd: r.prd }
})

// ── 5. Prompt v1.2 features ─────────────────────────────────────────────────────────────────
const items = JSON.parse(rd('scripts/prompt-v12-items.json')).items as any[]
const corpus = (() => { const out: string[] = []; const walk = (d: string) => { for (const f of fs.readdirSync(path.join(ROOT, d))) { const p = d + '/' + f; const st = fs.statSync(path.join(ROOT, p)); if (st.isDirectory()) { if (!/generated|ghm\/data|node_modules/.test(p)) walk(p) } else if (!/coverage\.json|checks\.json/.test(f) && /\.(tsx?|json|css|mjs)$/.test(f) && st.size < 900_000) out.push(rd(p)) } }; walk('src'); walk('mock'); out.push(rd('vite.config.ts'), rd('package.json')); return out.join('\n') })()
const featureRows = items.map(it => {
  const miss: string[] = []
  if ((it.screens || []).length && (it.screens || []).every((id: string) => removedScreens.some(r => r.id === id) || id === 'ADD-08' || id === 'ADD-10')) return { ...it, ok: true, miss: [], removed: true }
  for (const id of it.screens || []) { if (removedScreens.some(r => r.id === id) || REMOVED_IDS.has(id)) continue; const s = byId.get(id); if (!s) miss.push('screen ' + id + ' missing'); else if (it.interactive && !isInteractive(s)) miss.push(id + ' static') }
  for (const g of it.grep || []) if (!new RegExp(g).test(corpus)) miss.push('no "' + g + '"')
  if (it.check === 'modules') { const mods = new Set(screens.map(s => s.module)); if (mods.has('GHM')) miss.push('GHM still used'); for (const m of ['GIS', 'HYD', 'DTW']) if (!mods.has(m)) miss.push(m + ' not used') }
  return { ...it, ok: miss.length === 0, miss }
})

// ── 6. Phase badges vs PRD Section 8 ────────────────────────────────────────────────────────
const prdPhase = new Map(reqs.filter(r => r.source === 'PRD').map(r => [r.id, r.phase]))
const phaseIssues = screens.filter(s => s.channel === 'console' || s.channel === 'portal').flatMap(s => {
  const ph = [...tok(s.reqs)].map(t => prdPhase.get(t)).filter(Boolean) as Phase[]; if (!ph.length) return []
  const allExp = ph.every(p => p === 'EXP'), anyMvp = ph.some(p => p === 'MVP' || p === 'MVP (later)'), allP2 = ph.every(p => p === 'Phase 2')
  if (s.phase === 'MVP' && allExp) return [{ id: s.id, title: s.title, screen: s.phase, prd: 'EXP (all requirements)' }]
  if (s.phase === 'EXP' && anyMvp && !ph.some(p => p === 'EXP')) return [{ id: s.id, title: s.title, screen: s.phase, prd: 'MVP (no EXP requirement)' }]
  if (s.phase !== 'Proposed' && s.phase !== 'Phase 2' && allP2) return [{ id: s.id, title: s.title, screen: s.phase, prd: 'Phase 2' }]
  return []
})

// ── 7. Smoke results (dead clicks, broken links, console errors) ────────────────────────────
const smoke = ex('tests/out/smoke.json') ? JSON.parse(rd('tests/out/smoke.json')) : null

// ── 8. Write CSV, JSON, report ──────────────────────────────────────────────────────────────
const csvq = (v: any) => '"' + String(v ?? '').replace(/"/g, '""') + '"'
const csv = ['id,title,source,module,phase,screens,status', ...rows.map(r => [r.id, r.title, r.source, r.module, r.phase, r.screens.join(' '), r.status].map(csvq).join(','))].join('\n') + '\n'
if (!ex('docs/gap-before.csv')) wr('docs/gap-before.csv', csv)
wr('docs/gap.csv', csv)
const count = (rs: Row[]) => rs.reduce((a, r) => (a[r.status] = (a[r.status] || 0) + 1, a), {} as Record<string, number>)
const before = (() => { const t = rd('docs/gap-before.csv').trim().split('\n').slice(1); const c: Record<string, number> = {}; for (const l of t) { const st = l.split('","').pop()!.replace(/"$/, ''); c[st] = (c[st] || 0) + 1 } return c })()
const now = count(rows)
const staticScreens = screens.filter(s => s.channel === 'console' && !isInteractive(s))
const missingMvp = rows.filter(r => r.status === 'Not in mock' && r.phase !== 'Phase 2')
const runAt = new Date().toISOString()
wr('src/wms/dev/coverage.json', JSON.stringify({ run_at: runAt, totals: now, before, rows, features: featureRows.map(f => ({ id: f.id, title: f.title, batch: f.batch, ok: f.ok, miss: f.miss })), phaseIssues, staticCount: staticScreens.length, screens: screens.length, interactive: screens.filter(isInteractive).length, smoke: smoke && { run_at: smoke.run_at, screens: smoke.screens, errors: smoke.errors?.length ?? 0, deadClicks: smoke.deadClicks?.length ?? 0, brokenLinks: smoke.brokenLinks?.length ?? 0, hscroll: smoke.hscroll?.length ?? 0 } }))
const ist = (iso: string) => { const d = new Date(Date.parse(iso) + 330 * 60e3); const p = (n: number) => String(n).padStart(2, '0'); return `${p(d.getUTCDate())}-${p(d.getUTCMonth() + 1)}-${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} IST` }
const tbl = (o: Record<string, number>) => ['Interactive', 'Linked (interactive)', 'Linked (static)', 'Static', 'Back-end only', 'Not in mock', 'Removed by client decision (D-60)', 'Phase 2 placeholder', 'Phase 2 placeholder (none)'].map(k => `| ${k} | ${o[k] || 0} |`).join('\n')
const md = `# Gap report – BA build prompt v1.2

Generated by \`node scripts/gap-audit.ts\` on ${ist(runAt)}. Source data: PRD v2.4.1 (${reqs.filter(r => r.source === 'PRD').length} requirement IDs incl. WF/AC), SRS v1.3 (${reqs.filter(r => r.source === 'SRS').length} IDs), ${screens.length} screens (${v12.length} v1.2 + ${added.length} added), ${screens.filter(isInteractive).length} interactive. Full rows: \`docs/gap.csv\` (the Coverage page reads the same data).

## Summary

| Coverage status | Before (first run) | Now |
|---|---|---|
${['Interactive', 'Linked (interactive)', 'Linked (static)', 'Static', 'Back-end only', 'Not in mock', 'Removed by client decision (D-60)', 'Phase 2 placeholder', 'Phase 2 placeholder (none)'].map(k => `| ${k} | ${before[k] || 0} | ${now[k] || 0} |`).join('\n')}

- Prompt v1.2 features present: **${featureRows.filter(f => f.ok).length} of ${featureRows.length}**
- MVP/EXP requirement IDs with no screen: **${missingMvp.length}**
- Console screens still static (v1.2 content render): **${staticScreens.length}**
- Phase badge mismatches against PRD Section 8: **${phaseIssues.length}**
- Smoke test: ${smoke ? `${smoke.screens} screens opened on ${ist(smoke.run_at)}; console errors ${smoke.errors.length}; dead clicks ${smoke.deadClicks.length}; broken links ${smoke.brokenLinks.length}; sideways scroll ${smoke.hscroll?.length ?? 0}` : 'not run yet (run tests/scripts/smoke.cjs)'}

## Missing or incomplete prompt v1.2 features

| # | Batch | Feature | What is missing |
|---|---|---|---|
${featureRows.filter(f => !f.ok).map(f => `| ${f.id} | ${f.batch} | ${f.title} | ${f.miss.join('; ')} |`).join('\n') || '| – | – | none | – |'}

## Requirement IDs (MVP / EXP) with no screen

${missingMvp.map(r => `- **${r.id}** (${r.source}${r.prd ? ' → ' + r.prd : ''}, ${r.phase}, ${r.module}) ${r.title}`).join('\n') || 'None.'}

## Phase badge mismatches (screen badge vs PRD Section 8 Phase column)

${phaseIssues.map(p => `- ${p.id} ${p.title}: screen ${p.screen}, PRD ${p.prd}`).join('\n') || 'None.'}

## Static console screens still to make interactive

${staticScreens.map(s => `${s.id}`).join(', ') || 'None.'}

## Dead clicks, broken links and console errors

${smoke ? [...(smoke.errors || []).slice(0, 40).map((e: any) => `- error · ${e.id}: ${e.msg}`), ...(smoke.brokenLinks || []).slice(0, 40).map((e: any) => `- broken link · ${e.id}: ${e.target}`), ...(smoke.deadClicks || []).slice(0, 80).map((e: any) => `- dead click · ${e.id}: "${e.label}"`)].join('\n') || 'None found.' : 'Smoke test not run yet.'}
`
wr('docs/GAP_REPORT.md', md)
console.log(`gap-audit: ${reqs.length} IDs · ${JSON.stringify(now)} · features ${featureRows.filter(f => f.ok).length}/${featureRows.length} · MVP/EXP not in mock ${missingMvp.length} · static ${staticScreens.length} · phase issues ${phaseIssues.length}${smoke ? ` · dead clicks ${smoke.deadClicks.length}` : ''}`)
