// BA prompt v1.6 §10.1: requirement registry. Builds src/requirements/registry.json from
//   - src/wms/dev/coverage.json (every PRD v2.4.1 and SRS v1.3 ID with phase, module, screens and status; run gap-audit first)
//   - docs/v16/UMPESL_WMS_Mock_v1.6_Build_Prompt.md Appendix C (W-01..W-55, SRS v1.3 Table 37)
//   - mock/req-screen-map.json (Back-end only rows) and docs/DECISIONS.md D-60 (removed rows)
//   - docs/inputs/PRD_v2.4.1_15.2_defaults.txt (Appendix B / PRD 15.2 defaults)
//   - PRD v2.4.1 section 16.4 (F-01..F-50). Pass the PRD text export as the first argument to refresh the formulas;
//     without it the formulas already in registry.json are kept (the PRD text is not in the repo).
// Usage: node scripts/build-requirements.mjs [path/to/UMPESL_WMS_PRD_v2.4.1.txt]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const rd = p => fs.readFileSync(path.join(ROOT, p), 'utf8')
const OUT = path.join(ROOT, 'src/requirements/registry.json')
const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {}
const cov = JSON.parse(rd('src/wms/dev/coverage.json'))
const reqMap = JSON.parse(rd('mock/req-screen-map.json'))
const screensAll = [...JSON.parse(rd('mock/screens.json')).screens, ...JSON.parse(rd('mock/screens-added.json'))]
const screenReqs = new Map(screensAll.map(s => [s.id, s.reqs || '']))

// ---- Appendix C: wireframes ----
const prompt = rd('docs/v16/UMPESL_WMS_Mock_v1.6_Build_Prompt.md')
const appC = prompt.slice(prompt.indexOf('## Appendix C'), prompt.indexOf('## Appendix D'))
const wireframes = []
for (const m of appC.matchAll(/^\| (W-\d{2}) \| ([^|]+) \| ([^|]+) \|$/gm)) wireframes.push({ id: m[1], title: m[2].trim(), reqs: m[3].split(',').map(s => s.trim()).filter(Boolean) })
const wOfReq = new Map()
for (const w of wireframes) for (const r of w.reqs) wOfReq.set(r, [...(wOfReq.get(r) || []), w.id])

// screens per requirement, from the audit
const rows = cov.rows
const screensOf = new Map(rows.map(r => [r.id, r.screens]))
// W → screens: screens whose own requirement list names the W, else the screens that cover most of the W's requirements
for (const w of wireframes) {
  const named = screensAll.filter(s => new RegExp(`\\b${w.id}\\b`).test(s.reqs || '')).map(s => s.id)
  const score = new Map()
  for (const r of w.reqs) for (const s of screensOf.get(r) || []) score.set(s, (score.get(s) || 0) + 1)
  const ranked = [...score].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([s]) => s)
  w.screens = [...new Set([...named, ...ranked])]
  w.screens_from = named.length ? 'screen list' : ranked.length ? 'derived from requirement overlap' : 'none'
}
// proposed W for a PRD ID with no wireframe: the W whose screens overlap the ID's screens most
const proposeW = id => {
  const sc = new Set(screensOf.get(id) || []); if (!sc.size) return null
  let best = null, n = 0
  for (const w of wireframes) { const k = w.screens.filter(s => sc.has(s)).length; if (k > n) { n = k; best = w.id } }
  return best
}

// ---- Appendix B / PRD 15.2 defaults ----
const defaults = []
{
  const t = rd('docs/inputs/PRD_v2.4.1_15.2_defaults.txt').split('\n')
  for (const line of t) {
    const m = line.match(/^ {2}(\S.{2,}?) {2,}(\S.*?) {2,}(\S.*?)\s*$/)
    if (!m || /^-+$/.test(m[1]) || m[1] === 'Setting') continue
    defaults.push({ id: 'DEF-' + String(defaults.length + 1).padStart(2, '0'), setting: m[1].trim(), default: m[2].trim(), basis: m[3].trim() })
  }
}

// ---- F-01..F-50 from PRD 16.4 ----
let formulas = prev.formulas || []
const prdPath = process.argv[2]
if (prdPath) {
  const lines = fs.readFileSync(prdPath, 'utf8').split('\n')
  const start = lines.findIndex(l => /^16\.4\.1 /.test(l))
  let group = '', cur = null; formulas = []
  const flush = () => { if (cur) formulas.push(cur); cur = null }
  for (let i = start; i < lines.length; i++) {
    const l = lines[i]
    const g = l.match(/^16\.4\.\d+ (.+)$/); if (g) { group = g[1].trim(); continue }
    const f = l.match(/^(F-\d{2}) (.+)$/); if (f) { flush(); cur = { id: f[1], title: f[2].trim(), group, purpose: '', formula: [], symbols: [], settings: '', data: '', edge: '', example: '', reqs: [], sources: '' }; continue }
    if (!cur || !l.trim()) continue
    if (/^\$\$/.test(l.trim())) { cur.formula.push(l.trim().replace(/^\$\$|\$\$$/g, '')); continue }
    const sym = l.match(/^ {2}(\S+(?:, \S+)?) {2,}(\S.*?) {2,}(\S+(?: \S+)*)\s*$/)
    if (sym && !/^-+$/.test(sym[1]) && sym[1] !== 'Symbol' && !cur.settings) { cur.symbols.push({ s: sym[1], meaning: sym[2].trim(), unit: sym[3].trim() }); continue }
    const kv = l.match(/^(Settings|Data|Edge cases|Worked example|Requirements): (.*)$/)
    if (kv) {
      const v = kv[2].trim()
      if (kv[1] === 'Settings') cur.settings = v; else if (kv[1] === 'Data') cur.data = v; else if (kv[1] === 'Edge cases') cur.edge = v; else if (kv[1] === 'Worked example') cur.example = v
      else { const [r, s] = v.split(' · Sources: '); cur.reqs = (r.match(/\b(?:M[1-8]|CA|EN|TP|SEC|NFR|AR|AV)-\d{2}\b/g) || []); cur.sources = (s || '').trim() }
      continue
    }
    if (!cur.purpose && !/^ /.test(l)) { cur.purpose = l.trim(); continue }
    if (!/^ /.test(l) && !cur.symbols.length && !cur.settings && /=/.test(l)) cur.formula.push(l.trim())
  }
  flush()
}
// screens that use each formula: screens of its requirements, plus code files that name it
const srcFiles = []
const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(tsx?|json)$/.test(e.name) && !/registry\.json|coverage\.json|checks/.test(e.name)) srcFiles.push(p) } }
walk(path.join(ROOT, 'src/wms/modules')); walk(path.join(ROOT, 'mock'))
const codeText = new Map(srcFiles.map(f => [path.relative(ROOT, f), fs.readFileSync(f, 'utf8')]))
for (const f of formulas) {
  const sc = new Map()
  for (const r of f.reqs) for (const s of screensOf.get(r) || []) sc.set(s, (sc.get(s) || 0) + 1)
  for (const [s, reqs] of screenReqs) if (new RegExp(`\\b${f.id}\\b`).test(reqs)) sc.set(s, 99)
  f.screens = [...sc].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([s]) => s)
  f.code = [...codeText].filter(([, t]) => new RegExp(`\\b${f.id}\\b`).test(t)).map(([p]) => p)
}

// ---- requirement entries ----
const reasonOf = r => r.status === 'Back-end only' ? 'A front-end mock cannot show it; tested on the real system (mock/req-screen-map.json).'
  : /D-60/.test(r.status) ? 'Mobile apps and citizen portal removed by client decision D-60 (14-12-2026).'
  : /Phase 2/.test(r.status) ? 'Phase 2: greyed placeholder only.' : ''
const reqs = rows.map(r => {
  const w = wOfReq.get(r.id) || []
  const prop = !w.length && r.source === 'PRD' ? proposeW(r.id) : null
  return { id: r.id, title: r.title, source: r.source, module: r.module, phase: r.phase, wireframes: w, proposed_w: prop, screens: r.screens, status: r.status, notes: reasonOf(r) }
})
const reg = {
  _note: 'Generated by scripts/build-requirements.mjs. Do not edit by hand. BA prompt v1.6 §10.',
  built_at: new Date().toISOString(),
  counts: { requirements: reqs.length, wireframes: wireframes.length, formulas: formulas.length, defaults: defaults.length, backend: reqMap.backend.length },
  requirements: reqs, wireframes, formulas, defaults,
}
fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, JSON.stringify(reg, null, 1) + '\n')
const noW = reqs.filter(r => r.source === 'PRD' && !r.wireframes.length)
console.log(`registry: ${reqs.length} IDs · ${wireframes.length} W · ${formulas.length} F · ${defaults.length} defaults · PRD IDs without a W: ${noW.length} (${noW.filter(r => r.proposed_w).length} with a proposed W)`)
